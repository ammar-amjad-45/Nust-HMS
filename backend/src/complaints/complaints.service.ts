import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { getZonedDateAndMinutes } from '../attendance/utils/attendance-time.util';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  ComplaintCategory,
  ComplaintStatus,
  NotificationType,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { NotificationsService } from '../notifications/notifications.service';
import { Student } from '../students/entities/student.entity';
import {
  ComplaintResponseDto,
  toComplaintResponseDto,
} from './dto/complaint.response.dto';
import { CreateComplaintDto } from './dto/create-complaint.dto';
import { QueryComplaintsDto } from './dto/query-complaints.dto';
import { QueryMyComplaintsDto } from './dto/query-my-complaints.dto';
import { UpdateComplaintStatusDto } from './dto/update-complaint-status.dto';
import { Complaint } from './entities/complaint.entity';

export interface PaginatedComplaintsResult {
  data: ComplaintResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class ComplaintsService {
  constructor(
    @InjectRepository(Complaint)
    private readonly complaintRepo: Repository<Complaint>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly dataSource: DataSource,
  ) {}

  async createComplaint(
    dto: CreateComplaintDto,
    currentUser: AuthenticatedUser,
  ): Promise<ComplaintResponseDto> {
    const isConfidential = dto.category === ComplaintCategory.ADMIN_GRIEVANCE;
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

      if (!student.hostelId) {
        throw new ConflictException({
          message: 'No hostel is assigned to your student profile',
          code: 'STUDENT_HOSTEL_UNASSIGNED',
        });
      }

      const prefix = `CM-${year}-`;
      const existingRows = await manager
        .createQueryBuilder(Complaint, 'c')
        .select('c.referenceCode', 'referenceCode')
        .where('c.referenceCode LIKE :prefix', { prefix: `${prefix}%` })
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

      const entity = manager.create(Complaint, {
        referenceCode,
        studentId: student.id,
        hostelId: student.hostelId,
        category: dto.category,
        isConfidentialAgainstManager: isConfidential,
        subject: dto.subject,
        description: dto.description,
        attachmentUrls: dto.attachmentUrls ?? [],
        status: ComplaintStatus.SUBMITTED,
      });

      const saved = await manager.save(Complaint, entity);
      return saved.id;
    });

    return this.loadDtoOrFail(savedId);
  }

  async getMyComplaints(
    query: QueryMyComplaintsDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedComplaintsResult> {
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

    const qb = this.complaintRepo
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('c.hostel', 'hostel')
      .leftJoinAndSelect('c.handledByUser', 'handledByUser')
      .where('c.studentId = :studentId', { studentId: student.id })
      .orderBy('c.createdAt', 'DESC');

    if (query.status) {
      qb.andWhere('c.status = :status', { status: query.status });
    }
    if (query.category) {
      qb.andWhere('c.category = :category', { category: query.category });
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map(toComplaintResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getComplaints(
    query: QueryComplaintsDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedComplaintsResult> {
    let effectiveHostelId = query.hostelId;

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
            'You can only view non-confidential complaints for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      if (
        query.confidentialOnly === true ||
        query.category === ComplaintCategory.ADMIN_GRIEVANCE
      ) {
        throw new ForbiddenException({
          message:
            'Hostel Managers are strictly prohibited from accessing confidential administrative grievances',
          code: 'FORBIDDEN',
        });
      }
      effectiveHostelId = currentUser.assignedHostelId;
    } else if (
      currentUser.role === UserRole.SYSTEM_ADMIN &&
      currentUser.confidentialComplaintsAuthorized !== true &&
      (query.confidentialOnly === true ||
        query.category === ComplaintCategory.ADMIN_GRIEVANCE)
    ) {
      throw new ForbiddenException({
        message:
          'You are not authorized to access confidential administrative grievances',
        code: 'FORBIDDEN',
      });
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.complaintRepo
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('c.hostel', 'hostel')
      .leftJoinAndSelect('c.handledByUser', 'handledByUser')
      .orderBy('c.createdAt', 'DESC');

    if (
      currentUser.role === UserRole.HOSTEL_MANAGER ||
      (currentUser.role === UserRole.SYSTEM_ADMIN &&
        currentUser.confidentialComplaintsAuthorized !== true)
    ) {
      qb.andWhere('c.isConfidentialAgainstManager = false');
    } else if (query.confidentialOnly === true) {
      qb.andWhere('c.isConfidentialAgainstManager = true');
    }

    if (effectiveHostelId) {
      qb.andWhere('c.hostelId = :hostelId', { hostelId: effectiveHostelId });
    }
    if (query.status) {
      qb.andWhere('c.status = :status', { status: query.status });
    }
    if (query.category) {
      qb.andWhere('c.category = :category', { category: query.category });
    }
    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        '(c.referenceCode ILIKE :term OR c.subject ILIKE :term OR student.cmsId ILIKE :term OR user.fullName ILIKE :term)',
        { term },
      );
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map(toComplaintResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getComplaintById(
    complaintId: string,
    currentUser: AuthenticatedUser,
  ): Promise<ComplaintResponseDto> {
    const complaint = await this.complaintRepo.findOne({
      where: { id: complaintId },
      relations: {
        student: { user: true },
        hostel: true,
        handledByUser: true,
      },
    });

    if (currentUser.role === UserRole.STUDENT) {
      const isOwner = Boolean(
        complaint &&
          ((currentUser.studentId &&
            complaint.studentId === currentUser.studentId) ||
            complaint.student?.userId === currentUser.sub),
      );
      if (!isOwner) {
        throw new ForbiddenException({
          message: 'You do not have permission to access this complaint',
          code: 'FORBIDDEN',
        });
      }
      return toComplaintResponseDto(complaint!);
    }

    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (!complaint) {
        throw new NotFoundException({
          message: 'Complaint not found',
          code: 'COMPLAINT_NOT_FOUND',
        });
      }
      if (
        complaint.hostelId !== currentUser.assignedHostelId ||
        complaint.isConfidentialAgainstManager
      ) {
        throw new ForbiddenException({
          message:
            'You do not have permission to access this complaint',
          code: 'FORBIDDEN',
        });
      }
      return toComplaintResponseDto(complaint);
    }

    if (!complaint) {
      throw new NotFoundException({
        message: 'Complaint not found',
        code: 'COMPLAINT_NOT_FOUND',
      });
    }

    if (
      complaint.isConfidentialAgainstManager &&
      currentUser.confidentialComplaintsAuthorized !== true
    ) {
      throw new ForbiddenException({
        message:
          'You are not authorized to access confidential administrative grievances',
        code: 'FORBIDDEN',
      });
    }

    return toComplaintResponseDto(complaint);
  }

  async updateStatus(
    complaintId: string,
    dto: UpdateComplaintStatusDto,
    currentUser: AuthenticatedUser,
  ): Promise<ComplaintResponseDto> {
    if (
      currentUser.role === UserRole.HOSTEL_MANAGER &&
      !currentUser.assignedHostelId
    ) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const complaint = await manager.findOne(Complaint, {
        where: { id: complaintId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!complaint) {
        throw new NotFoundException({
          message: 'Complaint not found',
          code: 'COMPLAINT_NOT_FOUND',
        });
      }

      if (currentUser.role === UserRole.HOSTEL_MANAGER) {
        if (
          complaint.hostelId !== currentUser.assignedHostelId ||
          complaint.isConfidentialAgainstManager
        ) {
          throw new ForbiddenException({
            message:
              'You do not have permission to update this complaint',
            code: 'FORBIDDEN',
          });
        }
      } else if (
        complaint.isConfidentialAgainstManager &&
        currentUser.confidentialComplaintsAuthorized !== true
      ) {
        throw new ForbiddenException({
          message:
            'You are not authorized to update confidential administrative grievances',
          code: 'FORBIDDEN',
        });
      }

      const previousStatus = complaint.status;
      complaint.status = dto.status;
      complaint.handledByUserId = currentUser.sub;
      complaint.handledAt = new Date();
      complaint.resolutionRemarks = dto.resolutionRemarks;

      await manager.save(Complaint, complaint);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.COMPLAINT_UPDATED,
          entityType: 'Complaint',
          entityId: complaint.id,
          hostelId: complaint.hostelId,
          previousValues: { status: previousStatus },
          newValues: {
            status: dto.status,
            isConfidentialAgainstManager: complaint.isConfidentialAgainstManager,
            resolutionRemarks: dto.resolutionRemarks,
          },
          reason: dto.resolutionRemarks,
        },
        manager,
      );

      const student = await manager.findOne(Student, {
        where: { id: complaint.studentId },
      });

      if (student?.userId) {
        await this.notificationsService.createForUser(
          {
            userId: student.userId,
            type: NotificationType.COMPLAINT,
            title: `Complaint ${complaint.referenceCode} Updated`,
            message: `Your complaint "${complaint.subject}" is now ${dto.status}: ${dto.resolutionRemarks}`,
            referenceType: 'Complaint',
            referenceId: complaint.id,
          },
          manager,
        );
      }

      return complaint.id;
    });

    return this.loadDtoOrFail(updatedId);
  }

  private async loadDtoOrFail(
    complaintId: string,
  ): Promise<ComplaintResponseDto> {
    const complaint = await this.complaintRepo.findOne({
      where: { id: complaintId },
      relations: {
        student: { user: true },
        hostel: true,
        handledByUser: true,
      },
    });
    if (!complaint) {
      throw new NotFoundException({
        message: 'Complaint not found',
        code: 'COMPLAINT_NOT_FOUND',
      });
    }
    return toComplaintResponseDto(complaint);
  }
}
