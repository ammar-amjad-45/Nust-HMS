import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import {
  getZonedDateAndMinutes,
  isValidCalendarDate,
} from '../attendance/utils/attendance-time.util';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  NotificationType,
  ProfileCorrectionCategory,
  ProfileCorrectionStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { NotificationsService } from '../notifications/notifications.service';
import { User } from '../users/entities/user.entity';
import { CreateProfileCorrectionDto } from './dto/create-profile-correction.dto';
import { DecideProfileCorrectionDto } from './dto/decide-profile-correction.dto';
import {
  ProfileCorrectionResponseDto,
  toProfileCorrectionResponseDto,
} from './dto/profile-correction.response.dto';
import {
  QueryMyProfileCorrectionsDto,
  QueryProfileCorrectionsDto,
} from './dto/query-profile-corrections.dto';
import { ProfileCorrectionRequest } from './entities/profile-correction-request.entity';
import { Student } from './entities/student.entity';

interface CorrectionFieldDefinition {
  canonicalKey:
    | 'fullName'
    | 'dateOfBirth'
    | 'school'
    | 'department'
    | 'degree'
    | 'semester'
    | 'phone'
    | 'email'
    | 'presentAddress'
    | 'permanentAddress'
    | 'guardianName'
    | 'guardianContact'
    | 'guardianRelationship';
  label: string;
  category: ProfileCorrectionCategory;
}

const CORRECTION_FIELD_MAP: Record<string, CorrectionFieldDefinition> = {
  fullName: {
    canonicalKey: 'fullName',
    label: 'Full name',
    category: ProfileCorrectionCategory.SENSITIVE,
  },
  dateOfBirth: {
    canonicalKey: 'dateOfBirth',
    label: 'Date of birth',
    category: ProfileCorrectionCategory.SENSITIVE,
  },
  school: {
    canonicalKey: 'school',
    label: 'School',
    category: ProfileCorrectionCategory.SENSITIVE,
  },
  department: {
    canonicalKey: 'department',
    label: 'Department',
    category: ProfileCorrectionCategory.SENSITIVE,
  },
  degree: {
    canonicalKey: 'degree',
    label: 'Degree / Programme',
    category: ProfileCorrectionCategory.SENSITIVE,
  },
  program: {
    canonicalKey: 'degree',
    label: 'Degree / Programme',
    category: ProfileCorrectionCategory.SENSITIVE,
  },
  semester: {
    canonicalKey: 'semester',
    label: 'Semester',
    category: ProfileCorrectionCategory.SENSITIVE,
  },
  phone: {
    canonicalKey: 'phone',
    label: 'Phone number',
    category: ProfileCorrectionCategory.ORDINARY,
  },
  email: {
    canonicalKey: 'email',
    label: 'Email address',
    category: ProfileCorrectionCategory.ORDINARY,
  },
  presentAddress: {
    canonicalKey: 'presentAddress',
    label: 'Present / Home address',
    category: ProfileCorrectionCategory.ORDINARY,
  },
  homeAddress: {
    canonicalKey: 'presentAddress',
    label: 'Present / Home address',
    category: ProfileCorrectionCategory.ORDINARY,
  },
  permanentAddress: {
    canonicalKey: 'permanentAddress',
    label: 'Permanent address',
    category: ProfileCorrectionCategory.ORDINARY,
  },
  guardianName: {
    canonicalKey: 'guardianName',
    label: 'Guardian name',
    category: ProfileCorrectionCategory.ORDINARY,
  },
  guardianContact: {
    canonicalKey: 'guardianContact',
    label: 'Guardian contact',
    category: ProfileCorrectionCategory.ORDINARY,
  },
  guardianPhone: {
    canonicalKey: 'guardianContact',
    label: 'Guardian contact',
    category: ProfileCorrectionCategory.ORDINARY,
  },
  guardianRelationship: {
    canonicalKey: 'guardianRelationship',
    label: 'Guardian relationship',
    category: ProfileCorrectionCategory.ORDINARY,
  },
  guardianRelation: {
    canonicalKey: 'guardianRelationship',
    label: 'Guardian relationship',
    category: ProfileCorrectionCategory.ORDINARY,
  },
};

export interface PaginatedProfileCorrectionsResult {
  data: ProfileCorrectionResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class ProfileCorrectionsService {
  constructor(
    @InjectRepository(ProfileCorrectionRequest)
    private readonly correctionRepo: Repository<ProfileCorrectionRequest>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async createCorrection(
    dto: CreateProfileCorrectionDto,
    currentUser: AuthenticatedUser,
  ): Promise<ProfileCorrectionResponseDto> {
    if (dto.fieldKey === 'cmsId' || dto.fieldKey === 'cms_id') {
      throw new BadRequestException({
        message: 'CMS ID is immutable and cannot be modified via profile corrections',
        code: 'VALIDATION_ERROR',
        details: [
          {
            field: 'fieldKey',
            message: 'cmsId cannot be modified',
          },
        ],
      });
    }

    const fieldDef = CORRECTION_FIELD_MAP[dto.fieldKey];
    if (!fieldDef) {
      throw new BadRequestException({
        message: `Unsupported profile correction field "${dto.fieldKey}"`,
        code: 'VALIDATION_ERROR',
        details: [
          {
            field: 'fieldKey',
            message: 'Unsupported fieldKey',
          },
        ],
      });
    }

    const parsedValue = this.validateRequestedFieldValue(
      fieldDef.canonicalKey,
      dto.requestedValue,
    );

    const year = getZonedDateAndMinutes('Asia/Karachi').year;

    const savedId = await this.dataSource.transaction(async (manager) => {
      const student = await manager.findOne(Student, {
        where: { userId: currentUser.sub },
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
      });

      const existingPending = await manager.findOne(ProfileCorrectionRequest, {
        where: {
          studentId: student.id,
          fieldKey: fieldDef.canonicalKey,
          status: ProfileCorrectionStatus.PENDING,
        },
      });
      if (existingPending) {
        throw new ConflictException({
          message: `You already have a pending profile correction request for ${fieldDef.label}`,
          code: 'PROFILE_CORRECTION_ALREADY_PENDING',
        });
      }

      const prefix = `PC-${year}-`;
      const existingRows = await manager
        .createQueryBuilder(ProfileCorrectionRequest, 'pc')
        .select('pc.referenceCode', 'referenceCode')
        .where('pc.referenceCode LIKE :prefix', { prefix: `${prefix}%` })
        .withDeleted()
        .getRawMany<{ referenceCode: string }>();

      let maxSeq = 0;
      for (const row of existingRows) {
        const num = Number(row.referenceCode.slice(prefix.length));
        if (Number.isInteger(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
      const referenceCode = `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;

      const currentValue = this.readCurrentFieldValue(
        fieldDef.canonicalKey,
        student,
        user,
      );

      const entity = manager.create(ProfileCorrectionRequest, {
        referenceCode,
        studentId: student.id,
        hostelId: student.hostelId ?? null,
        fieldKey: fieldDef.canonicalKey,
        fieldLabel: fieldDef.label,
        fieldCategory: fieldDef.category,
        currentValue,
        requestedValue: String(parsedValue),
        requestedChanges: { [fieldDef.canonicalKey]: parsedValue },
        reason: dto.reason,
        attachmentUrls: dto.attachmentUrls ?? [],
        status: ProfileCorrectionStatus.PENDING,
      });

      const saved = await manager.save(ProfileCorrectionRequest, entity);
      return saved.id;
    });

    return this.loadDtoOrFail(savedId);
  }

  async getMyCorrections(
    query: QueryMyProfileCorrectionsDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedProfileCorrectionsResult> {
    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
    });
    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.correctionRepo
      .createQueryBuilder('pc')
      .leftJoinAndSelect('pc.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('pc.hostel', 'hostel')
      .leftJoinAndSelect('pc.reviewedByUser', 'reviewedByUser')
      .where('pc.studentId = :studentId', { studentId: student.id })
      .orderBy('pc.createdAt', 'DESC');

    if (query.status) {
      qb.andWhere('pc.status = :status', { status: query.status });
    }
    if (query.fieldCategory) {
      qb.andWhere('pc.fieldCategory = :fieldCategory', {
        fieldCategory: query.fieldCategory,
      });
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map(toProfileCorrectionResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async listCorrections(
    query: QueryProfileCorrectionsDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedProfileCorrectionsResult> {
    let effectiveHostelId = query.hostelId;
    let effectiveCategory = query.fieldCategory;

    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (query.hostelId && query.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only view profile correction requests for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      if (query.fieldCategory === ProfileCorrectionCategory.SENSITIVE) {
        throw new ForbiddenException({
          message:
            'Hostel Managers are not authorized to view sensitive profile correction requests',
          code: 'FORBIDDEN',
        });
      }
      effectiveHostelId = currentUser.assignedHostelId;
      effectiveCategory = ProfileCorrectionCategory.ORDINARY;
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.correctionRepo
      .createQueryBuilder('pc')
      .leftJoinAndSelect('pc.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('pc.hostel', 'hostel')
      .leftJoinAndSelect('pc.reviewedByUser', 'reviewedByUser')
      .orderBy('pc.createdAt', 'DESC');

    if (effectiveHostelId) {
      qb.andWhere('pc.hostelId = :hostelId', { hostelId: effectiveHostelId });
    }
    if (effectiveCategory) {
      qb.andWhere('pc.fieldCategory = :fieldCategory', {
        fieldCategory: effectiveCategory,
      });
    }
    if (query.studentId) {
      qb.andWhere('pc.studentId = :studentId', { studentId: query.studentId });
    }
    if (query.status) {
      qb.andWhere('pc.status = :status', { status: query.status });
    }
    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        '(pc.referenceCode ILIKE :term OR pc.fieldLabel ILIKE :term OR student.cmsId ILIKE :term OR user.fullName ILIKE :term)',
        { term },
      );
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map(toProfileCorrectionResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async decideCorrection(
    correctionId: string,
    dto: DecideProfileCorrectionDto,
    currentUser: AuthenticatedUser,
  ): Promise<ProfileCorrectionResponseDto> {
    if (
      dto.decision === 'REJECTED' &&
      (!dto.remarks || dto.remarks.trim().length < 3)
    ) {
      throw new BadRequestException({
        message: 'Remarks (at least 3 characters) are required when rejecting',
        code: 'VALIDATION_ERROR',
      });
    }

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(ProfileCorrectionRequest, {
        where: { id: correctionId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!req) {
        throw new NotFoundException({
          message: 'Profile correction request not found',
          code: 'PROFILE_CORRECTION_NOT_FOUND',
        });
      }

      if (currentUser.role === UserRole.HOSTEL_MANAGER) {
        if (!currentUser.assignedHostelId) {
          throw new ForbiddenException({
            message: 'No hostel assigned to this staff account',
            code: 'FORBIDDEN',
          });
        }
        if (req.hostelId !== currentUser.assignedHostelId) {
          throw new ForbiddenException({
            message:
              'You can only review profile corrections for students in your assigned hostel',
            code: 'FORBIDDEN',
          });
        }
        if (req.fieldCategory !== ProfileCorrectionCategory.ORDINARY) {
          throw new ForbiddenException({
            message:
              'Hostel Managers can only approve or reject ordinary contact/guardian profile corrections',
            code: 'FORBIDDEN',
          });
        }
      }

      if (req.status !== ProfileCorrectionStatus.PENDING) {
        throw new ConflictException({
          message: `Cannot decide profile correction in status ${req.status}`,
          code: 'PROFILE_CORRECTION_NOT_PENDING',
        });
      }

      const student = await manager.findOne(Student, {
        where: { id: req.studentId },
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

      const previousStatus = req.status;
      req.status =
        dto.decision === 'APPROVED'
          ? ProfileCorrectionStatus.APPROVED
          : ProfileCorrectionStatus.REJECTED;
      req.reviewedByUserId = currentUser.sub;
      req.reviewedAt = new Date();
      req.reviewRemarks = dto.remarks ?? null;

      let previousFieldSnapshot: Record<string, unknown> = {};
      let appliedFieldSnapshot: Record<string, unknown> = {};

      if (req.status === ProfileCorrectionStatus.APPROVED) {
        const canonicalKey = req.fieldKey as CorrectionFieldDefinition['canonicalKey'];
        const parsedVal = this.validateRequestedFieldValue(
          canonicalKey,
          req.requestedValue,
        );
        previousFieldSnapshot = {
          [canonicalKey]: this.readCurrentFieldValue(
            canonicalKey,
            student,
            studentUser,
          ),
        };
        appliedFieldSnapshot = { [canonicalKey]: parsedVal };

        if (canonicalKey === 'fullName') {
          if (studentUser) {
            studentUser.fullName = String(parsedVal);
            await manager.save(User, studentUser);
          }
        } else {
          this.applyStudentField(canonicalKey, parsedVal, student);
          await manager.save(Student, student);
        }
      }

      await manager.save(ProfileCorrectionRequest, req);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.PROFILE_CORRECTION_DECIDED,
          entityType: 'profile_correction_requests',
          entityId: req.id,
          hostelId: req.hostelId,
          previousValues: {
            status: previousStatus,
            ...previousFieldSnapshot,
          },
          newValues: {
            status: req.status,
            fieldKey: req.fieldKey,
            fieldCategory: req.fieldCategory,
            ...appliedFieldSnapshot,
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );

      if (studentUser?.id) {
        await this.notificationsService.createForUser(
          {
            userId: studentUser.id,
            type: NotificationType.SYSTEM,
            title: `Profile Correction ${req.referenceCode} ${req.status}`,
            message:
              req.status === ProfileCorrectionStatus.APPROVED
                ? `Your requested update to ${req.fieldLabel} has been approved and applied.`
                : `Your requested update to ${req.fieldLabel} was rejected${dto.remarks ? `: ${dto.remarks}` : '.'}`,
            referenceType: 'ProfileCorrectionRequest',
            referenceId: req.id,
          },
          manager,
        );
      }

      return req.id;
    });

    return this.loadDtoOrFail(updatedId);
  }

  private validateRequestedFieldValue(
    key: CorrectionFieldDefinition['canonicalKey'],
    rawValue: string,
  ): string | number {
    const value = rawValue.trim();
    if (!value) {
      throw new BadRequestException({
        message: `Requested value for ${key} cannot be empty`,
        code: 'VALIDATION_ERROR',
      });
    }

    switch (key) {
      case 'semester': {
        const sem = Number(value);
        if (!Number.isInteger(sem) || sem < 1 || sem > 12) {
          throw new BadRequestException({
            message: 'semester must be an integer between 1 and 12',
            code: 'VALIDATION_ERROR',
          });
        }
        return sem;
      }
      case 'dateOfBirth': {
        if (!isValidCalendarDate(value)) {
          throw new BadRequestException({
            message: 'dateOfBirth must be a valid YYYY-MM-DD calendar date',
            code: 'VALIDATION_ERROR',
          });
        }
        const today = getZonedDateAndMinutes('Asia/Karachi').dateStr;
        if (value >= today) {
          throw new BadRequestException({
            message: 'dateOfBirth must be in the past',
            code: 'VALIDATION_ERROR',
          });
        }
        return value;
      }
      case 'email': {
        if (value.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
          throw new BadRequestException({
            message: 'email must be a valid email address',
            code: 'VALIDATION_ERROR',
          });
        }
        return value.toLowerCase();
      }
      case 'phone':
      case 'guardianContact': {
        if (value.length < 3 || value.length > 30) {
          throw new BadRequestException({
            message: `${key} must be between 3 and 30 characters`,
            code: 'VALIDATION_ERROR',
          });
        }
        return value;
      }
      case 'guardianRelationship': {
        if (value.length < 2 || value.length > 50) {
          throw new BadRequestException({
            message: 'guardianRelationship must be between 2 and 50 characters',
            code: 'VALIDATION_ERROR',
          });
        }
        return value;
      }
      case 'school': {
        if (value.length < 2 || value.length > 100) {
          throw new BadRequestException({
            message: 'school must be between 2 and 100 characters',
            code: 'VALIDATION_ERROR',
          });
        }
        return value;
      }
      case 'department':
      case 'degree': {
        if (value.length < 2 || value.length > 120) {
          throw new BadRequestException({
            message: `${key} must be between 2 and 120 characters`,
            code: 'VALIDATION_ERROR',
          });
        }
        return value;
      }
      case 'fullName':
      case 'guardianName': {
        if (value.length < 2 || value.length > 150) {
          throw new BadRequestException({
            message: `${key} must be between 2 and 150 characters`,
            code: 'VALIDATION_ERROR',
          });
        }
        return value;
      }
      case 'presentAddress':
      case 'permanentAddress': {
        if (value.length < 2 || value.length > 500) {
          throw new BadRequestException({
            message: `${key} must be between 2 and 500 characters`,
            code: 'VALIDATION_ERROR',
          });
        }
        return value;
      }
    }
  }

  private readCurrentFieldValue(
    key: CorrectionFieldDefinition['canonicalKey'],
    student: Student,
    user: User | null,
  ): string | null {
    if (key === 'fullName') {
      return user?.fullName ?? null;
    }
    const raw = student[key];
    return raw !== undefined && raw !== null ? String(raw) : null;
  }

  private applyStudentField(
    key: Exclude<CorrectionFieldDefinition['canonicalKey'], 'fullName'>,
    value: string | number,
    student: Student,
  ): void {
    switch (key) {
      case 'dateOfBirth':
        student.dateOfBirth = String(value);
        break;
      case 'school':
        student.school = String(value);
        break;
      case 'department':
        student.department = String(value);
        break;
      case 'degree':
        student.degree = String(value);
        break;
      case 'semester':
        student.semester = Number(value);
        break;
      case 'phone':
        student.phone = String(value);
        break;
      case 'email':
        student.email = String(value);
        break;
      case 'presentAddress':
        student.presentAddress = String(value);
        break;
      case 'permanentAddress':
        student.permanentAddress = String(value);
        break;
      case 'guardianName':
        student.guardianName = String(value);
        break;
      case 'guardianContact':
        student.guardianContact = String(value);
        break;
      case 'guardianRelationship':
        student.guardianRelationship = String(value);
        break;
    }
  }

  private async loadDtoOrFail(
    correctionId: string,
  ): Promise<ProfileCorrectionResponseDto> {
    const req = await this.correctionRepo.findOne({
      where: { id: correctionId },
      relations: {
        student: { user: true },
        hostel: true,
        reviewedByUser: true,
      },
    });
    if (!req) {
      throw new NotFoundException({
        message: 'Profile correction request not found',
        code: 'PROFILE_CORRECTION_NOT_FOUND',
      });
    }
    return toProfileCorrectionResponseDto(req);
  }
}
