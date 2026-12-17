import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { DataSource, In, IsNull, Not, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import {
  AccountStatus,
  AuditAction,
  Gender,
  ProfileScope,
  ResidencyStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { User } from '../users/entities/user.entity';
import {
  BulkImportStudentRowDto,
  BulkImportStudentsDto,
} from './dto/bulk-import-students.dto';
import { CreateStudentDto } from './dto/create-student.dto';
import { QueryStudentsDto } from './dto/query-students.dto';
import {
  StudentProfileResponseDto,
  toStudentProfileResponseDto,
} from './dto/student-profile.response.dto';
import {
  HostelManagerContactDto,
  StudentAllocationHistoryItemDto,
  StudentCurrentAllocationDto,
  StudentRoomResponseDto,
} from './dto/student-room.response.dto';
import { UpdateStudentStatusDto } from './dto/update-student-status.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import { Student } from './entities/student.entity';

export interface StudentListItemDto extends StudentProfileResponseDto {
  accountStatus: AccountStatus;
}

export interface CreatedStudentResponseDto extends StudentListItemDto {
  temporaryPassword: string;
}

export interface PaginatedStudentsResult {
  data: StudentListItemDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface BulkImportValidationError {
  rowNumber: number;
  cmsId?: string;
  field: string;
  message: string;
}

interface NormalizedBulkRow {
  rowNumber: number;
  cmsId: string;
  fullName: string;
  gender: Gender;
  degree: string;
  school: string;
  department: string;
  semester: number;
  hostelId: string | null;
  email: string;
  phone: string;
}

@Injectable()
export class StudentsService {
  constructor(
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    @InjectRepository(RoomAllocation)
    private readonly allocationRepo: Repository<RoomAllocation>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async listStudents(
    query: QueryStudentsDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedStudentsResult> {
    let effectiveHostelId = query.hostelId;
    let scope = ProfileScope.FULL;

    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (query.hostelId && query.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'You can only list students in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      effectiveHostelId = currentUser.assignedHostelId;
      scope = ProfileScope.OPERATIONAL;
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.studentRepo
      .createQueryBuilder('s')
      .leftJoinAndSelect('s.user', 'user')
      .leftJoinAndSelect('s.hostel', 'hostel')
      .orderBy('s.createdAt', 'DESC');

    if (effectiveHostelId) {
      qb.andWhere('s.hostelId = :hostelId', { hostelId: effectiveHostelId });
    }
    if (query.residencyStatus) {
      qb.andWhere('s.residencyStatus = :residencyStatus', {
        residencyStatus: query.residencyStatus,
      });
    }
    if (query.gender) {
      qb.andWhere('s.gender = :gender', { gender: query.gender });
    }
    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        '(s.cmsId ILIKE :term OR user.fullName ILIKE :term OR s.email ILIKE :term OR s.degree ILIKE :term)',
        { term },
      );
    }

    const totalItems = await qb.getCount();
    const students = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    const allocationMap = new Map<string, RoomAllocation>();
    if (students.length > 0) {
      const activeAllocations = await this.allocationRepo.find({
        where: {
          studentId: In(students.map((s) => s.id)),
          isActive: true,
        },
        relations: { floor: true, room: true, bed: true },
      });
      for (const alloc of activeAllocations) {
        allocationMap.set(alloc.studentId, alloc);
      }
    }

    return {
      data: students.map((student) => ({
        ...toStudentProfileResponseDto(
          student,
          student.residencyStatus !== ResidencyStatus.PENDING_ALLOCATION
            ? (allocationMap.get(student.id) ?? null)
            : null,
          scope,
        ),
        accountStatus: student.user?.status ?? AccountStatus.ACTIVE,
      })),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async createStudent(
    dto: CreateStudentDto,
    currentUser: AuthenticatedUser,
  ): Promise<CreatedStudentResponseDto> {
    const temporaryPassword =
      dto.temporaryPassword ?? `Nust#${randomBytes(5).toString('hex')}`;
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);

    const savedId = await this.dataSource.transaction(async (manager) => {
      const existingStudent = await manager.findOne(Student, {
        where: { cmsId: dto.cmsId },
        withDeleted: true,
      });
      const existingUser = await manager.findOne(User, {
        where: { identifier: dto.cmsId },
        withDeleted: true,
      });
      if (existingStudent || existingUser) {
        throw new ConflictException({
          message: `A student/user with CMS ID "${dto.cmsId}" already exists`,
          code: 'STUDENT_CMS_CONFLICT',
        });
      }

      if (dto.hostelId) {
        const hostel = await manager.findOne(Hostel, {
          where: { id: dto.hostelId },
        });
        if (!hostel) {
          throw new NotFoundException({
            message: 'Hostel not found',
            code: 'NOT_FOUND',
          });
        }
        if (!hostel.isActive) {
          throw new ConflictException({
            message: 'Cannot assign student to an inactive hostel',
            code: 'HOSTEL_INACTIVE',
          });
        }
        if (hostel.genderType !== dto.gender) {
          throw new ConflictException({
            message:
              'Student gender does not match target hostel gender policy',
            code: 'HOSTEL_GENDER_MISMATCH',
          });
        }
      }

      const userEntity = manager.create(User, {
        identifier: dto.cmsId,
        fullName: dto.fullName,
        phone: dto.phone ?? null,
        email: dto.email ?? `${dto.cmsId}@student.nust.edu.pk`,
        passwordHash,
        role: UserRole.STUDENT,
        staffTitle: null,
        assignedHostelId: dto.hostelId ?? null,
        status: AccountStatus.ACTIVE,
        confidentialComplaintsAuthorized: false,
      });
      const savedUser = await manager.save(User, userEntity);

      const studentEntity = manager.create(Student, {
        userId: savedUser.id,
        hostelId: dto.hostelId ?? null,
        cmsId: dto.cmsId,
        photoUrl: null,
        dateOfBirth: dto.dateOfBirth ?? null,
        gender: dto.gender,
        school: dto.school ?? 'NUST',
        department: dto.department ?? dto.degree,
        degree: dto.degree,
        semester: dto.semester,
        phone: dto.phone ?? '+92-000-0000000',
        email: dto.email ?? `${dto.cmsId}@student.nust.edu.pk`,
        permanentAddress: dto.permanentAddress ?? 'Pending Student Update',
        presentAddress: dto.presentAddress ?? 'Pending Student Update',
        guardianName: dto.guardianName ?? 'Pending Student Update',
        guardianContact: dto.guardianContact ?? '+92-000-0000000',
        guardianRelationship: dto.guardianRelationship ?? 'Guardian',
        residencyStatus: ResidencyStatus.PENDING_ALLOCATION,
        joiningDate: dto.joiningDate ?? null,
      });
      const savedStudent = await manager.save(Student, studentEntity);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.STUDENT_CREATED,
          entityType: 'students',
          entityId: savedStudent.id,
          hostelId: savedStudent.hostelId,
          newValues: {
            cmsId: savedStudent.cmsId,
            fullName: savedUser.fullName,
            gender: savedStudent.gender,
            degree: savedStudent.degree,
            semester: savedStudent.semester,
            hostelId: savedStudent.hostelId,
          },
        },
        manager,
      );

      return savedStudent.id;
    });

    const student = await this.findStudentByIdOrThrow(savedId);
    const dtoProfile = await this.buildStudentProfileDto(
      student,
      ProfileScope.FULL,
    );
    return {
      ...dtoProfile,
      accountStatus: student.user?.status ?? AccountStatus.ACTIVE,
      temporaryPassword,
    };
  }

  async updateStudent(
    studentId: string,
    dto: UpdateStudentDto,
    currentUser: AuthenticatedUser,
  ): Promise<StudentListItemDto> {
    await this.dataSource.transaction(async (manager) => {
      const student = await manager.findOne(Student, {
        where: { id: studentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!student) {
        throw new NotFoundException({
          message: 'Student profile not found',
          code: 'STUDENT_PROFILE_NOT_FOUND',
        });
      }

      const studentUser = await manager.findOne(User, {
        where: { id: student.userId },
        lock: { mode: 'pessimistic_write' },
      });

      if (dto.gender && dto.gender !== student.gender && student.hostelId) {
        const hostel = await manager.findOne(Hostel, {
          where: { id: student.hostelId },
        });
        if (hostel && hostel.genderType !== dto.gender) {
          throw new ConflictException({
            message:
              'Student gender cannot be changed to conflict with currently assigned hostel policy',
            code: 'HOSTEL_GENDER_MISMATCH',
          });
        }
      }

      const previousValues = {
        fullName: studentUser?.fullName ?? null,
        gender: student.gender,
        school: student.school,
        department: student.department,
        degree: student.degree,
        semester: student.semester,
        dateOfBirth: student.dateOfBirth,
        phone: student.phone,
        email: student.email,
      };

      if (dto.fullName !== undefined && studentUser) {
        studentUser.fullName = dto.fullName;
      }
      if (dto.phone !== undefined) {
        student.phone = dto.phone;
        if (studentUser) studentUser.phone = dto.phone;
      }
      if (dto.email !== undefined) {
        student.email = dto.email;
        if (studentUser) studentUser.email = dto.email;
      }
      if (dto.gender !== undefined) student.gender = dto.gender;
      if (dto.school !== undefined) student.school = dto.school;
      if (dto.department !== undefined) student.department = dto.department;
      if (dto.degree !== undefined) student.degree = dto.degree;
      if (dto.semester !== undefined) student.semester = dto.semester;
      if (dto.dateOfBirth !== undefined) student.dateOfBirth = dto.dateOfBirth;
      if (dto.permanentAddress !== undefined)
        student.permanentAddress = dto.permanentAddress;
      if (dto.presentAddress !== undefined)
        student.presentAddress = dto.presentAddress;
      if (dto.guardianName !== undefined) student.guardianName = dto.guardianName;
      if (dto.guardianContact !== undefined)
        student.guardianContact = dto.guardianContact;
      if (dto.guardianRelationship !== undefined)
        student.guardianRelationship = dto.guardianRelationship;
      if (dto.photoUrl !== undefined) student.photoUrl = dto.photoUrl;
      if (dto.joiningDate !== undefined) student.joiningDate = dto.joiningDate;

      if (studentUser) {
        await manager.save(User, studentUser);
      }
      await manager.save(Student, student);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.STUDENT_UPDATED,
          entityType: 'students',
          entityId: student.id,
          hostelId: student.hostelId,
          previousValues,
          newValues: {
            fullName: studentUser?.fullName ?? null,
            gender: student.gender,
            school: student.school,
            department: student.department,
            degree: student.degree,
            semester: student.semester,
            dateOfBirth: student.dateOfBirth,
            phone: student.phone,
            email: student.email,
          },
          reason: dto.reason ?? null,
        },
        manager,
      );
    });

    const reloaded = await this.findStudentByIdOrThrow(studentId);
    const dtoProfile = await this.buildStudentProfileDto(
      reloaded,
      ProfileScope.FULL,
    );
    return {
      ...dtoProfile,
      accountStatus: reloaded.user?.status ?? AccountStatus.ACTIVE,
    };
  }

  async updateStudentStatus(
    studentId: string,
    dto: UpdateStudentStatusDto,
    currentUser: AuthenticatedUser,
  ): Promise<{
    studentId: string;
    userId: string;
    cmsId: string;
    accountStatus: AccountStatus;
    residencyStatus: ResidencyStatus;
    updatedAt: string;
  }> {
    return this.dataSource.transaction(async (manager) => {
      const student = await manager.findOne(Student, {
        where: { id: studentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!student) {
        throw new NotFoundException({
          message: 'Student profile not found',
          code: 'STUDENT_PROFILE_NOT_FOUND',
        });
      }

      const user = await manager.findOne(User, {
        where: { id: student.userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) {
        throw new NotFoundException({
          message: 'Student user account not found',
          code: 'STUDENT_PROFILE_NOT_FOUND',
        });
      }

      const previousStatus = user.status;
      user.status = dto.status;
      const savedUser = await manager.save(User, user);

      if (dto.status !== AccountStatus.ACTIVE) {
        await manager.update(
          RefreshToken,
          { userId: user.id, revokedAt: IsNull() },
          { revokedAt: new Date() },
        );
      }

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.STUDENT_STATUS_UPDATED,
          entityType: 'students',
          entityId: student.id,
          hostelId: student.hostelId,
          previousValues: { accountStatus: previousStatus },
          newValues: { accountStatus: dto.status },
          reason: dto.reason ?? null,
        },
        manager,
      );

      return {
        studentId: student.id,
        userId: user.id,
        cmsId: student.cmsId,
        accountStatus: savedUser.status,
        residencyStatus: student.residencyStatus,
        updatedAt: savedUser.updatedAt.toISOString(),
      };
    });
  }

  async bulkImportStudents(
    dto: BulkImportStudentsDto,
    currentUser: AuthenticatedUser,
  ): Promise<{
    importedCount: number;
    students: Array<{
      id: string;
      cmsId: string;
      fullName: string;
      hostelId: string | null;
      temporaryPassword: string;
    }>;
  }> {
    const rawRows: Array<BulkImportStudentRowDto & { rowNumber: number }> =
      dto.csvContent && dto.csvContent.trim().length > 0
        ? this.parseCsvToBulkRows(dto.csvContent)
        : (dto.rows ?? []).map((row, idx) => ({
            ...row,
            rowNumber: idx + 1,
          }));

    if (rawRows.length === 0) {
      throw new BadRequestException({
        message: 'Provide at least one student row in csvContent or rows',
        code: 'VALIDATION_ERROR',
        details: [
          {
            field: 'rows',
            message: 'No student rows provided for bulk import',
          },
        ],
      });
    }

    if (rawRows.length > 500) {
      throw new BadRequestException({
        message: 'Maximum 500 student rows allowed per bulk import batch',
        code: 'VALIDATION_ERROR',
      });
    }

    const errors: BulkImportValidationError[] = [];
    const normalizedRows: NormalizedBulkRow[] = [];
    const seenCmsInBatch = new Map<string, number>();

    const allHostels = await this.dataSource.getRepository(Hostel).find();
    const hostelByCode = new Map<string, Hostel>();
    for (const h of allHostels) {
      hostelByCode.set(h.code.toUpperCase(), h);
    }

    for (const row of rawRows) {
      const cmsId = (row.cmsId ?? '').trim();
      const fullName = (row.fullName ?? '').trim();
      const degree = (row.degree ?? row.program ?? '').trim();
      const rawGender = (row.gender ?? '').trim().toUpperCase();
      const rawSemester = row.semester;
      const hostelCode = (row.hostelCode ?? '').trim().toUpperCase();
      const email = (row.email ?? '').trim().toLowerCase();
      const phone = (row.phone ?? '').trim();

      if (!cmsId || cmsId.length < 3 || cmsId.length > 50) {
        errors.push({
          rowNumber: row.rowNumber,
          cmsId: cmsId || undefined,
          field: 'cmsId',
          message: 'cmsId is required and must be 3–50 characters',
        });
      } else if (seenCmsInBatch.has(cmsId)) {
        errors.push({
          rowNumber: row.rowNumber,
          cmsId,
          field: 'cmsId',
          message: `Duplicate cmsId "${cmsId}" also appears on row ${seenCmsInBatch.get(cmsId)}`,
        });
      } else {
        seenCmsInBatch.set(cmsId, row.rowNumber);
      }

      if (!fullName || fullName.length < 2 || fullName.length > 150) {
        errors.push({
          rowNumber: row.rowNumber,
          cmsId: cmsId || undefined,
          field: 'fullName',
          message: 'fullName is required and must be 2–150 characters',
        });
      }

      let gender: Gender | null = null;
      if (rawGender === 'M' || rawGender === 'MALE') {
        gender = Gender.MALE;
      } else if (rawGender === 'F' || rawGender === 'FEMALE') {
        gender = Gender.FEMALE;
      } else {
        errors.push({
          rowNumber: row.rowNumber,
          cmsId: cmsId || undefined,
          field: 'gender',
          message: 'gender must be MALE/FEMALE or M/F',
        });
      }

      if (!degree || degree.length < 2 || degree.length > 120) {
        errors.push({
          rowNumber: row.rowNumber,
          cmsId: cmsId || undefined,
          field: 'degree',
          message: 'degree/program is required and must be 2–120 characters',
        });
      }

      const semesterNum = Number(rawSemester);
      if (
        rawSemester === undefined ||
        rawSemester === null ||
        rawSemester === '' ||
        !Number.isInteger(semesterNum) ||
        semesterNum < 1 ||
        semesterNum > 12
      ) {
        errors.push({
          rowNumber: row.rowNumber,
          cmsId: cmsId || undefined,
          field: 'semester',
          message: 'semester must be an integer between 1 and 12',
        });
      }

      let hostelId: string | null = null;
      if (hostelCode) {
        const matchedHostel = hostelByCode.get(hostelCode);
        if (!matchedHostel) {
          errors.push({
            rowNumber: row.rowNumber,
            cmsId: cmsId || undefined,
            field: 'hostelCode',
            message: `Unknown hostelCode "${hostelCode}"`,
          });
        } else if (!matchedHostel.isActive) {
          errors.push({
            rowNumber: row.rowNumber,
            cmsId: cmsId || undefined,
            field: 'hostelCode',
            message: `Hostel "${hostelCode}" is inactive`,
          });
        } else if (gender && matchedHostel.genderType !== gender) {
          errors.push({
            rowNumber: row.rowNumber,
            cmsId: cmsId || undefined,
            field: 'hostelCode',
            message: `Gender ${gender} does not match hostel "${hostelCode}" (${matchedHostel.genderType})`,
          });
        } else {
          hostelId = matchedHostel.id;
        }
      }

      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.push({
          rowNumber: row.rowNumber,
          cmsId: cmsId || undefined,
          field: 'email',
          message: 'Invalid email address',
        });
      }

      if (gender && cmsId && fullName && degree && Number.isInteger(semesterNum)) {
        normalizedRows.push({
          rowNumber: row.rowNumber,
          cmsId,
          fullName,
          gender,
          degree,
          school: (row.school ?? '').trim() || 'NUST',
          department: (row.department ?? '').trim() || degree,
          semester: semesterNum,
          hostelId,
          email: email || `${cmsId}@student.nust.edu.pk`,
          phone: phone || '+92-000-0000000',
        });
      }
    }

    const candidateCmsIds = Array.from(seenCmsInBatch.keys());
    if (candidateCmsIds.length > 0) {
      const [existingStudents, existingUsers] = await Promise.all([
        this.studentRepo.find({
          where: { cmsId: In(candidateCmsIds) },
          withDeleted: true,
        }),
        this.userRepo.find({
          where: { identifier: In(candidateCmsIds) },
          withDeleted: true,
        }),
      ]);

      const existingSet = new Set<string>([
        ...existingStudents.map((s) => s.cmsId),
        ...existingUsers.map((u) => u.identifier),
      ]);

      for (const row of rawRows) {
        const cms = (row.cmsId ?? '').trim();
        if (cms && existingSet.has(cms)) {
          errors.push({
            rowNumber: row.rowNumber,
            cmsId: cms,
            field: 'cmsId',
            message: `CMS ID "${cms}" already exists in the system`,
          });
        }
      }
    }

    if (errors.length > 0) {
      throw new BadRequestException({
        message: 'Bulk student import validation failed',
        code: 'VALIDATION_ERROR',
        details: errors,
      });
    }

    const createdWithPasswords = await Promise.all(
      normalizedRows.map(async (row) => {
        const temporaryPassword = `Nust#${randomBytes(5).toString('hex')}`;
        const passwordHash = await bcrypt.hash(temporaryPassword, 10);
        return { row, temporaryPassword, passwordHash };
      }),
    );

    const importedStudents = await this.dataSource.transaction(
      async (manager) => {
        const results: Array<{
          id: string;
          cmsId: string;
          fullName: string;
          hostelId: string | null;
          temporaryPassword: string;
        }> = [];

        for (const item of createdWithPasswords) {
          const user = manager.create(User, {
            identifier: item.row.cmsId,
            fullName: item.row.fullName,
            phone: item.row.phone,
            email: item.row.email,
            passwordHash: item.passwordHash,
            role: UserRole.STUDENT,
            staffTitle: null,
            assignedHostelId: item.row.hostelId,
            status: AccountStatus.ACTIVE,
            confidentialComplaintsAuthorized: false,
          });
          const savedUser = await manager.save(User, user);

          const student = manager.create(Student, {
            userId: savedUser.id,
            hostelId: item.row.hostelId,
            cmsId: item.row.cmsId,
            photoUrl: null,
            dateOfBirth: null,
            gender: item.row.gender,
            school: item.row.school,
            department: item.row.department,
            degree: item.row.degree,
            semester: item.row.semester,
            phone: item.row.phone,
            email: item.row.email,
            permanentAddress: 'Pending Student Update',
            presentAddress: 'Pending Student Update',
            guardianName: 'Pending Student Update',
            guardianContact: '+92-000-0000000',
            guardianRelationship: 'Guardian',
            residencyStatus: ResidencyStatus.PENDING_ALLOCATION,
            joiningDate: null,
          });
          const savedStudent = await manager.save(Student, student);

          results.push({
            id: savedStudent.id,
            cmsId: savedStudent.cmsId,
            fullName: savedUser.fullName,
            hostelId: savedStudent.hostelId,
            temporaryPassword: item.temporaryPassword,
          });
        }

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.STUDENT_BULK_IMPORTED,
            entityType: 'students',
            entityId: null,
            hostelId: null,
            newValues: {
              importedCount: results.length,
              cmsIds: results.map((r) => r.cmsId),
            },
          },
          manager,
        );

        return results;
      },
    );

    return {
      importedCount: importedStudents.length,
      students: importedStudents,
    };
  }

  private parseCsvToBulkRows(
    csvContent: string,
  ): Array<BulkImportStudentRowDto & { rowNumber: number }> {
    const lines = csvContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) {
      throw new BadRequestException({
        message: 'CSV content must include a header row and at least one data row',
        code: 'VALIDATION_ERROR',
      });
    }

    const headers = this.splitCsvLine(lines[0]).map((h) =>
      h.trim().toLowerCase().replace(/[^a-z0-9]/g, ''),
    );

    const parsed: Array<BulkImportStudentRowDto & { rowNumber: number }> = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = this.splitCsvLine(lines[i]);
      const record: Record<string, string> = {};
      headers.forEach((key, idx) => {
        record[key] = (cells[idx] ?? '').trim();
      });

      parsed.push({
        rowNumber: i + 1,
        cmsId: record['cmsid'] ?? '',
        fullName: record['fullname'] ?? '',
        gender: record['gender'] ?? '',
        degree: record['degree'] ?? record['program'] ?? '',
        semester: record['semester'] ?? '',
        hostelCode: record['hostelcode'] ?? '',
        school: record['school'] ?? '',
        department: record['department'] ?? '',
        email: record['email'] ?? '',
        phone: record['phone'] ?? '',
      });
    }

    return parsed;
  }

  private splitCsvLine(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current);
    return result;
  }

  async getMyProfile(
    currentUser: AuthenticatedUser,
  ): Promise<StudentProfileResponseDto> {
    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
      relations: { user: true, hostel: true },
    });

    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    return this.buildStudentProfileDto(student, ProfileScope.FULL);
  }

  async getMyRoom(
    currentUser: AuthenticatedUser,
  ): Promise<StudentRoomResponseDto> {
    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
      relations: { hostel: true },
    });

    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    const allAllocations = await this.allocationRepo.find({
      where: { studentId: student.id },
      relations: { hostel: true, floor: true, room: true, bed: true },
      order: { allocatedAt: 'DESC' },
    });

    const activeAllocation = allAllocations.find((a) => a.isActive) ?? null;

    let currentAllocation: StudentCurrentAllocationDto | null = null;
    if (
      activeAllocation &&
      student.residencyStatus !== ResidencyStatus.PENDING_ALLOCATION &&
      activeAllocation.room
    ) {
      const roommateAllocations = await this.allocationRepo.find({
        where: {
          roomId: activeAllocation.roomId,
          isActive: true,
          studentId: Not(student.id),
        },
        relations: { student: { user: true }, bed: true },
      });

      const roommates = roommateAllocations
        .map((alloc) => ({
          studentId: alloc.studentId,
          cmsId: alloc.student?.cmsId ?? '',
          fullName: alloc.student?.user?.fullName ?? '',
          bedLabel: alloc.bed?.bedLabel ?? '',
        }))
        .sort((a, b) => a.bedLabel.localeCompare(b.bedLabel));

      currentAllocation = {
        allocationId: activeAllocation.id,
        floorNumber: activeAllocation.floor?.floorNumber ?? 0,
        floorLabel: activeAllocation.floor?.label ?? '',
        roomNumber: activeAllocation.room.roomNumber,
        roomType: activeAllocation.room.roomType,
        bedLabel: activeAllocation.bed?.bedLabel ?? '',
        allocatedAt: activeAllocation.allocatedAt.toISOString(),
        remarks: activeAllocation.remarks ?? null,
        roommates,
      };
    }

    let managerContacts: HostelManagerContactDto[] = [];
    if (student.hostelId) {
      const managers = await this.userRepo.find({
        where: {
          role: UserRole.HOSTEL_MANAGER,
          assignedHostelId: student.hostelId,
          status: AccountStatus.ACTIVE,
        },
        select: {
          fullName: true,
          staffTitle: true,
          phone: true,
          email: true,
        },
        order: { staffTitle: 'ASC', fullName: 'ASC' },
      });

      managerContacts = managers.map((mgr) => ({
        fullName: mgr.fullName,
        staffTitle: mgr.staffTitle ?? null,
        phone: mgr.phone ?? null,
        email: mgr.email ?? null,
      }));
    }

    const allocationHistory: StudentAllocationHistoryItemDto[] = allAllocations
      .filter((a) => !a.isActive)
      .map((a) => ({
        allocationId: a.id,
        hostelName: a.hostel?.name ?? null,
        hostelCode: a.hostel?.code ?? null,
        floorNumber: a.floor?.floorNumber ?? null,
        roomNumber: a.room?.roomNumber ?? null,
        bedLabel: a.bed?.bedLabel ?? null,
        allocatedAt: a.allocatedAt.toISOString(),
        releasedAt: a.releasedAt ? a.releasedAt.toISOString() : null,
        isActive: a.isActive,
        releaseReason: a.releaseReason ?? null,
      }));

    return {
      residencyStatus: student.residencyStatus,
      hostel: student.hostel
        ? {
            hostelId: student.hostel.id,
            hostelName: student.hostel.name,
            hostelCode: student.hostel.code,
            joiningDate: student.joiningDate ?? null,
          }
        : null,
      currentAllocation,
      managerContacts,
      allocationHistory,
    };
  }

  async getStudentById(
    studentId: string,
    currentUser: AuthenticatedUser,
  ): Promise<StudentProfileResponseDto> {
    switch (currentUser.role) {
      case UserRole.STUDENT: {
        if (!currentUser.studentId || studentId !== currentUser.studentId) {
          throw new ForbiddenException({
            message: 'You do not have permission to access this student record',
            code: 'FORBIDDEN',
          });
        }
        const student = await this.findStudentByIdOrThrow(studentId);
        return this.buildStudentProfileDto(student, ProfileScope.FULL);
      }

      case UserRole.HOSTEL_MANAGER: {
        if (!currentUser.assignedHostelId) {
          throw new ForbiddenException({
            message: 'No hostel assigned to this staff account',
            code: 'FORBIDDEN',
          });
        }
        const student = await this.findStudentByIdOrThrow(studentId);
        if (student.hostelId !== currentUser.assignedHostelId) {
          throw new ForbiddenException({
            message: 'You can only access students in your assigned hostel',
            code: 'FORBIDDEN',
          });
        }
        return this.buildStudentProfileDto(student, ProfileScope.OPERATIONAL);
      }

      case UserRole.SYSTEM_ADMIN: {
        const student = await this.findStudentByIdOrThrow(studentId);
        return this.buildStudentProfileDto(student, ProfileScope.FULL);
      }

      default: {
        throw new ForbiddenException({
          message: 'You do not have permission to access this resource',
          code: 'FORBIDDEN',
        });
      }
    }
  }

  private async buildStudentProfileDto(
    student: Student,
    scope: ProfileScope = ProfileScope.FULL,
  ): Promise<StudentProfileResponseDto> {
    let activeAllocation: RoomAllocation | null = null;
    if (student.residencyStatus !== ResidencyStatus.PENDING_ALLOCATION) {
      activeAllocation = await this.allocationRepo.findOne({
        where: { studentId: student.id, isActive: true },
        relations: { floor: true, room: true, bed: true },
      });
    }

    return toStudentProfileResponseDto(student, activeAllocation, scope);
  }

  private async findStudentByIdOrThrow(studentId: string): Promise<Student> {
    const student = await this.studentRepo.findOne({
      where: { id: studentId },
      relations: { user: true, hostel: true },
    });

    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    return student;
  }
}
