import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Not, Repository } from 'typeorm';
import {
  getZonedDateAndMinutes,
  isValidCalendarDate,
} from '../attendance/utils/attendance-time.util';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  BedStatus,
  ClearanceStageStatus,
  ClearanceStatus,
  InvoiceStatus,
  LateFineMode,
  NotificationType,
  ResidencyStatus,
  ResponsibleDepartment,
  RoomStatus,
  SemesterFreezeStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { MessInvoice } from '../mess/entities/mess-invoice.entity';
import {
  LateFineScheduleSnapshot,
  evaluateLateFine,
  paisasToPkr,
  pkrToPaisas,
} from '../mess/utils/money-billing.util';
import { NotificationsService } from '../notifications/notifications.service';
import { Bed } from '../rooms/entities/bed.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import {
  FeeStageVerificationDto,
  HostelStageVerificationDto,
  MessStageVerificationDto,
} from './dto/clearance-stages.dto';
import {
  ClearanceRequestResponseDto,
  SemesterFreezeResponseDto,
  UnpaidMessSummaryDto,
  toClearanceRequestResponseDto,
  toSemesterFreezeResponseDto,
} from './dto/clearance.response.dto';
import { CreateClearanceDto } from './dto/create-clearance.dto';
import { CreateSemesterFreezeDto } from './dto/create-semester-freeze.dto';
import { FinalDecisionFreezeDto } from './dto/final-decision-freeze.dto';
import { ManagerReviewFreezeDto } from './dto/manager-review-freeze.dto';
import {
  QueryClearanceDto,
  QueryMyClearanceDto,
} from './dto/query-clearance.dto';
import {
  QueryMySemesterFreezesDto,
  QuerySemesterFreezesDto,
} from './dto/query-semester-freezes.dto';
import { ClearanceRequest } from './entities/clearance-request.entity';
import { SemesterFreezeRequest } from './entities/semester-freeze-request.entity';

export interface PaginatedSemesterFreezesResult {
  data: SemesterFreezeResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface PaginatedClearanceResult {
  data: ClearanceRequestResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

const OPEN_FREEZE_STATUSES = [
  SemesterFreezeStatus.PENDING_MANAGER_REVIEW,
  SemesterFreezeStatus.FORWARDED_TO_DD_HOSTELS,
];

const OPEN_CLEARANCE_STATUSES = [
  ClearanceStatus.CHECKOUT_REQUESTED,
  ClearanceStatus.HOSTEL_CLEARANCE_PENDING,
  ClearanceStatus.MESS_CLEARANCE_PENDING,
  ClearanceStatus.FEE_CLEARANCE_PENDING,
];

@Injectable()
export class ClearanceService {
  constructor(
    @InjectRepository(SemesterFreezeRequest)
    private readonly freezeRepo: Repository<SemesterFreezeRequest>,
    @InjectRepository(ClearanceRequest)
    private readonly clearanceRepo: Repository<ClearanceRequest>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    @InjectRepository(MessInvoice)
    private readonly invoiceRepo: Repository<MessInvoice>,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly dataSource: DataSource,
  ) {}

  // =========================================================================
  // SEMESTER FREEZE
  // =========================================================================

  async createSemesterFreeze(
    dto: CreateSemesterFreezeDto,
    currentUser: AuthenticatedUser,
  ): Promise<SemesterFreezeResponseDto> {
    if (
      !isValidCalendarDate(dto.leavingDate) ||
      !isValidCalendarDate(dto.expectedRejoinDate) ||
      dto.expectedRejoinDate <= dto.leavingDate
    ) {
      throw new BadRequestException({
        message: 'expectedRejoinDate must be a valid calendar date after leavingDate',
        code: 'FREEZE_DATE_INVALID',
      });
    }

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

      const existingOpen = await manager.findOne(SemesterFreezeRequest, {
        where: {
          studentId: student.id,
          status: In(OPEN_FREEZE_STATUSES),
        },
      });
      if (existingOpen) {
        throw new ConflictException({
          message:
            'You already have an active or pending semester freeze request',
          code: 'FREEZE_ALREADY_ACTIVE',
        });
      }

      const prefix = `SF-${year}-`;
      const existingRows = await manager
        .createQueryBuilder(SemesterFreezeRequest, 'sf')
        .select('sf.referenceCode', 'referenceCode')
        .where('sf.referenceCode LIKE :prefix', { prefix: `${prefix}%` })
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

      const entity = manager.create(SemesterFreezeRequest, {
        referenceCode,
        studentId: student.id,
        hostelId: student.hostelId,
        leavingDate: dto.leavingDate,
        expectedRejoinDate: dto.expectedRejoinDate,
        reason: dto.reason,
        supportingDocumentUrl: dto.supportingDocumentUrl ?? null,
        status: SemesterFreezeStatus.PENDING_MANAGER_REVIEW,
      });

      try {
        const saved = await manager.save(SemesterFreezeRequest, entity);
        return saved.id;
      } catch (err) {
        const driverErr = err as {
          driverError?: { code?: string };
          code?: string;
        };
        const pgCode = driverErr?.driverError?.code ?? driverErr?.code;
        if (pgCode === '23505') {
          throw new ConflictException({
            message:
              'You already have an active or pending semester freeze request',
            code: 'FREEZE_ALREADY_ACTIVE',
          });
        }
        throw err;
      }
    });

    return this.loadFreezeDtoOrFail(savedId);
  }

  async getMySemesterFreezes(
    query: QueryMySemesterFreezesDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedSemesterFreezesResult> {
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

    const qb = this.freezeRepo
      .createQueryBuilder('sf')
      .leftJoinAndSelect('sf.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('sf.hostel', 'hostel')
      .leftJoinAndSelect('sf.managerReviewedByUser', 'managerReviewedByUser')
      .leftJoinAndSelect('sf.finalDecidedByUser', 'finalDecidedByUser')
      .where('sf.studentId = :studentId', { studentId: student.id })
      .orderBy('sf.createdAt', 'DESC');

    if (query.status) {
      qb.andWhere('sf.status = :status', { status: query.status });
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map(toSemesterFreezeResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getSemesterFreezes(
    query: QuerySemesterFreezesDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedSemesterFreezesResult> {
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
            'You can only view semester freeze requests for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      effectiveHostelId = currentUser.assignedHostelId;
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.freezeRepo
      .createQueryBuilder('sf')
      .leftJoinAndSelect('sf.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('sf.hostel', 'hostel')
      .leftJoinAndSelect('sf.managerReviewedByUser', 'managerReviewedByUser')
      .leftJoinAndSelect('sf.finalDecidedByUser', 'finalDecidedByUser')
      .orderBy('sf.createdAt', 'DESC');

    if (effectiveHostelId) {
      qb.andWhere('sf.hostelId = :hostelId', { hostelId: effectiveHostelId });
    }
    if (query.studentId) {
      qb.andWhere('sf.studentId = :studentId', { studentId: query.studentId });
    }
    if (query.status) {
      qb.andWhere('sf.status = :status', { status: query.status });
    }
    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        '(sf.referenceCode ILIKE :term OR student.cmsId ILIKE :term OR user.fullName ILIKE :term)',
        { term },
      );
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map(toSemesterFreezeResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getSemesterFreezeById(
    freezeId: string,
    currentUser: AuthenticatedUser,
  ): Promise<SemesterFreezeResponseDto> {
    const req = await this.freezeRepo.findOne({
      where: { id: freezeId },
      relations: {
        student: { user: true },
        hostel: true,
        managerReviewedByUser: true,
        finalDecidedByUser: true,
      },
    });

    if (currentUser.role === UserRole.STUDENT) {
      const isOwner = Boolean(
        req &&
          ((currentUser.studentId && req.studentId === currentUser.studentId) ||
            req.student?.userId === currentUser.sub),
      );
      if (!isOwner) {
        throw new ForbiddenException({
          message:
            'You do not have permission to access this semester freeze request',
          code: 'FORBIDDEN',
        });
      }
      return toSemesterFreezeResponseDto(req!);
    }

    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (!req) {
        throw new NotFoundException({
          message: 'Semester freeze request not found',
          code: 'FREEZE_NOT_FOUND',
        });
      }
      if (req.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only access semester freeze requests in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      return toSemesterFreezeResponseDto(req);
    }

    if (!req) {
      throw new NotFoundException({
        message: 'Semester freeze request not found',
        code: 'FREEZE_NOT_FOUND',
      });
    }

    return toSemesterFreezeResponseDto(req);
  }

  async managerReviewFreeze(
    freezeId: string,
    dto: ManagerReviewFreezeDto,
    currentUser: AuthenticatedUser,
  ): Promise<SemesterFreezeResponseDto> {
    if (!currentUser.assignedHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(SemesterFreezeRequest, {
        where: { id: freezeId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!req) {
        throw new NotFoundException({
          message: 'Semester freeze request not found',
          code: 'FREEZE_NOT_FOUND',
        });
      }

      if (req.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only review semester freeze requests in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }

      if (req.status !== SemesterFreezeStatus.PENDING_MANAGER_REVIEW) {
        throw new ConflictException({
          message: `Cannot review freeze request in status ${req.status}`,
          code: 'FREEZE_INVALID_STATE',
        });
      }

      const previousStatus = req.status;
      const nextStatus =
        dto.action === 'FORWARD_TO_DD_HOSTELS'
          ? SemesterFreezeStatus.FORWARDED_TO_DD_HOSTELS
          : SemesterFreezeStatus.REJECTED;

      req.status = nextStatus;
      req.managerReviewedByUserId = currentUser.sub;
      req.managerReviewedAt = new Date();
      req.managerRemarks = dto.remarks;
      await manager.save(SemesterFreezeRequest, req);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.SEMESTER_FREEZE_REVIEWED,
          entityType: 'SemesterFreezeRequest',
          entityId: req.id,
          hostelId: req.hostelId,
          previousValues: { status: previousStatus },
          newValues: { status: nextStatus, action: dto.action },
          reason: dto.remarks,
        },
        manager,
      );

      const student = await manager.findOne(Student, {
        where: { id: req.studentId },
      });
      if (student?.userId) {
        await this.notificationsService.createForUser(
          {
            userId: student.userId,
            type: NotificationType.CLEARANCE,
            title: `Semester Freeze ${req.referenceCode} Reviewed`,
            message:
              nextStatus === SemesterFreezeStatus.FORWARDED_TO_DD_HOSTELS
                ? `Your semester freeze request has been forwarded to DD Hostels by the Hostel Manager.`
                : `Your semester freeze request was rejected by the Hostel Manager: ${dto.remarks}`,
            referenceType: 'SemesterFreezeRequest',
            referenceId: req.id,
          },
          manager,
        );
      }

      return req.id;
    });

    return this.loadFreezeDtoOrFail(updatedId);
  }

  async finalDecisionFreeze(
    freezeId: string,
    dto: FinalDecisionFreezeDto,
    currentUser: AuthenticatedUser,
  ): Promise<SemesterFreezeResponseDto> {
    const updatedId = await this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(SemesterFreezeRequest, {
        where: { id: freezeId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!req) {
        throw new NotFoundException({
          message: 'Semester freeze request not found',
          code: 'FREEZE_NOT_FOUND',
        });
      }

      if (req.status !== SemesterFreezeStatus.FORWARDED_TO_DD_HOSTELS) {
        throw new ConflictException({
          message: `Final decision requires FORWARDED_TO_DD_HOSTELS status (current: ${req.status})`,
          code: 'FREEZE_INVALID_STATE',
        });
      }

      const previousStatus = req.status;
      const nextStatus =
        dto.decision === 'APPROVED'
          ? SemesterFreezeStatus.APPROVED
          : SemesterFreezeStatus.REJECTED;

      req.status = nextStatus;
      req.finalDecidedByUserId = currentUser.sub;
      req.finalDecidedAt = new Date();
      req.finalAuthorizedByName = dto.authorizedByName;
      req.finalRemarks = dto.remarks ?? null;
      await manager.save(SemesterFreezeRequest, req);

      const student = await manager.findOne(Student, {
        where: { id: req.studentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (student && nextStatus === SemesterFreezeStatus.APPROVED) {
        student.residencyStatus = ResidencyStatus.FROZEN;
        await manager.save(Student, student);
      }

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.SEMESTER_FREEZE_DECIDED,
          entityType: 'SemesterFreezeRequest',
          entityId: req.id,
          hostelId: req.hostelId,
          previousValues: { status: previousStatus },
          newValues: {
            status: nextStatus,
            responsibleDepartment: ResponsibleDepartment.DD_HOSTELS,
            authorizedByName: dto.authorizedByName,
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );

      if (student?.userId) {
        await this.notificationsService.createForUser(
          {
            userId: student.userId,
            type: NotificationType.CLEARANCE,
            title: `Semester Freeze ${req.referenceCode} ${nextStatus}`,
            message:
              nextStatus === SemesterFreezeStatus.APPROVED
                ? `Your semester freeze was approved by DD Hostels (${dto.authorizedByName}). Your residency status is now FROZEN.`
                : `Your semester freeze was rejected by DD Hostels (${dto.authorizedByName}).`,
            referenceType: 'SemesterFreezeRequest',
            referenceId: req.id,
          },
          manager,
        );
      }

      return req.id;
    });

    return this.loadFreezeDtoOrFail(updatedId);
  }

  // =========================================================================
  // MULTI-STAGE CLEARANCE
  // =========================================================================

  async createClearanceRequest(
    dto: CreateClearanceDto,
    currentUser: AuthenticatedUser,
  ): Promise<ClearanceRequestResponseDto> {
    if (!isValidCalendarDate(dto.plannedCheckoutDate)) {
      throw new BadRequestException({
        message: 'plannedCheckoutDate must be a valid calendar date',
        code: 'VALIDATION_ERROR',
      });
    }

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

      const existingOpen = await manager.findOne(ClearanceRequest, {
        where: {
          studentId: student.id,
          status: In(OPEN_CLEARANCE_STATUSES),
        },
      });
      if (existingOpen) {
        throw new ConflictException({
          message: 'You already have an active hostel clearance request',
          code: 'CLEARANCE_ALREADY_ACTIVE',
        });
      }

      const prefix = `CL-${year}-`;
      const existingRows = await manager
        .createQueryBuilder(ClearanceRequest, 'cl')
        .select('cl.referenceCode', 'referenceCode')
        .where('cl.referenceCode LIKE :prefix', { prefix: `${prefix}%` })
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

      const entity = manager.create(ClearanceRequest, {
        referenceCode,
        studentId: student.id,
        hostelId: student.hostelId,
        plannedCheckoutDate: dto.plannedCheckoutDate,
        reason: dto.reason,
        status: ClearanceStatus.HOSTEL_CLEARANCE_PENDING,
        hostelStageStatus: ClearanceStageStatus.PENDING,
        messStageStatus: ClearanceStageStatus.PENDING,
        feeStageStatus: ClearanceStageStatus.PENDING,
      });

      try {
        const saved = await manager.save(ClearanceRequest, entity);
        return saved.id;
      } catch (err) {
        const driverErr = err as {
          driverError?: { code?: string };
          code?: string;
        };
        const pgCode = driverErr?.driverError?.code ?? driverErr?.code;
        if (pgCode === '23505') {
          throw new ConflictException({
            message: 'You already have an active hostel clearance request',
            code: 'CLEARANCE_ALREADY_ACTIVE',
          });
        }
        throw err;
      }
    });

    return this.loadClearanceDtoOrFail(savedId, true);
  }

  async getMyClearanceRequests(
    query: QueryMyClearanceDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedClearanceResult> {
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

    const qb = this.clearanceRepo
      .createQueryBuilder('cl')
      .leftJoinAndSelect('cl.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('cl.hostel', 'hostel')
      .leftJoinAndSelect('cl.hostelVerifiedByUser', 'hostelVerifiedByUser')
      .leftJoinAndSelect('cl.messVerifiedByUser', 'messVerifiedByUser')
      .leftJoinAndSelect('cl.feeVerifiedByUser', 'feeVerifiedByUser')
      .where('cl.studentId = :studentId', { studentId: student.id })
      .orderBy('cl.createdAt', 'DESC');

    if (query.status) {
      qb.andWhere('cl.status = :status', { status: query.status });
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    const unpaidSummary = await this.computeUnpaidMessSummary(student.id);

    return {
      data: items.map((item) =>
        toClearanceRequestResponseDto(item, unpaidSummary),
      ),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getClearanceRequests(
    query: QueryClearanceDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedClearanceResult> {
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
            'You can only view clearance requests for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      effectiveHostelId = currentUser.assignedHostelId;
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.clearanceRepo
      .createQueryBuilder('cl')
      .leftJoinAndSelect('cl.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('cl.hostel', 'hostel')
      .leftJoinAndSelect('cl.hostelVerifiedByUser', 'hostelVerifiedByUser')
      .leftJoinAndSelect('cl.messVerifiedByUser', 'messVerifiedByUser')
      .leftJoinAndSelect('cl.feeVerifiedByUser', 'feeVerifiedByUser')
      .orderBy('cl.createdAt', 'DESC');

    if (effectiveHostelId) {
      qb.andWhere('cl.hostelId = :hostelId', { hostelId: effectiveHostelId });
    }
    if (query.studentId) {
      qb.andWhere('cl.studentId = :studentId', { studentId: query.studentId });
    }
    if (query.status) {
      qb.andWhere('cl.status = :status', { status: query.status });
    }
    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        '(cl.referenceCode ILIKE :term OR student.cmsId ILIKE :term OR user.fullName ILIKE :term)',
        { term },
      );
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map((item) => toClearanceRequestResponseDto(item)),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getClearanceById(
    clearanceId: string,
    currentUser: AuthenticatedUser,
  ): Promise<ClearanceRequestResponseDto> {
    const req = await this.clearanceRepo.findOne({
      where: { id: clearanceId },
      relations: {
        student: { user: true },
        hostel: true,
        hostelVerifiedByUser: true,
        messVerifiedByUser: true,
        feeVerifiedByUser: true,
      },
    });

    if (currentUser.role === UserRole.STUDENT) {
      const isOwner = Boolean(
        req &&
          ((currentUser.studentId && req.studentId === currentUser.studentId) ||
            req.student?.userId === currentUser.sub),
      );
      if (!isOwner) {
        throw new ForbiddenException({
          message: 'You do not have permission to access this clearance request',
          code: 'FORBIDDEN',
        });
      }
      const unpaidSummary = await this.computeUnpaidMessSummary(req!.studentId);
      return toClearanceRequestResponseDto(req!, unpaidSummary);
    }

    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (!req) {
        throw new NotFoundException({
          message: 'Clearance request not found',
          code: 'CLEARANCE_NOT_FOUND',
        });
      }
      if (req.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only access clearance requests in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      const unpaidSummary = await this.computeUnpaidMessSummary(req.studentId);
      return toClearanceRequestResponseDto(req, unpaidSummary);
    }

    if (!req) {
      throw new NotFoundException({
        message: 'Clearance request not found',
        code: 'CLEARANCE_NOT_FOUND',
      });
    }

    const unpaidSummary = await this.computeUnpaidMessSummary(req.studentId);
    return toClearanceRequestResponseDto(req, unpaidSummary);
  }

  async verifyHostelStage(
    clearanceId: string,
    dto: HostelStageVerificationDto,
    currentUser: AuthenticatedUser,
  ): Promise<ClearanceRequestResponseDto> {
    if (!currentUser.assignedHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    if (
      dto.decision === 'CLEARED' &&
      !(dto.roomConditionOk && dto.inventoryCheckedOk && dto.keysAndCardReturned)
    ) {
      throw new BadRequestException({
        message:
          'All physical inspection items (roomConditionOk, inventoryCheckedOk, keysAndCardReturned) must be true to clear Hostel Stage',
        code: 'VALIDATION_ERROR',
      });
    }

    const formattedDamages = paisasToPkr(
      pkrToPaisas(dto.damageChargesPkr ?? '0.00'),
    );

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(ClearanceRequest, {
        where: { id: clearanceId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!req) {
        throw new NotFoundException({
          message: 'Clearance request not found',
          code: 'CLEARANCE_NOT_FOUND',
        });
      }

      if (req.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only verify clearance requests in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }

      if (req.status !== ClearanceStatus.HOSTEL_CLEARANCE_PENDING) {
        throw new ConflictException({
          message: `Clearance is not in HOSTEL_CLEARANCE_PENDING stage (current: ${req.status})`,
          code: 'CLEARANCE_INVALID_STAGE',
        });
      }

      const previousStatus = req.status;
      req.hostelStageStatus =
        dto.decision === 'CLEARED'
          ? ClearanceStageStatus.CLEARED
          : ClearanceStageStatus.HOLD;
      req.roomConditionOk = dto.roomConditionOk;
      req.inventoryCheckedOk = dto.inventoryCheckedOk;
      req.keysAndCardReturned = dto.keysAndCardReturned;
      req.damageChargesPkr = formattedDamages;
      req.hostelVerifiedByUserId = currentUser.sub;
      req.hostelVerifiedAt = new Date();
      req.hostelRemarks = dto.remarks;

      if (dto.decision === 'CLEARED') {
        req.status = ClearanceStatus.MESS_CLEARANCE_PENDING;
      }

      await manager.save(ClearanceRequest, req);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.CLEARANCE_HOSTEL_VERIFIED,
          entityType: 'ClearanceRequest',
          entityId: req.id,
          hostelId: req.hostelId,
          previousValues: { status: previousStatus },
          newValues: {
            status: req.status,
            hostelStageStatus: req.hostelStageStatus,
            damageChargesPkr: req.damageChargesPkr,
          },
          reason: dto.remarks,
        },
        manager,
      );

      const student = await manager.findOne(Student, {
        where: { id: req.studentId },
      });
      if (student?.userId) {
        await this.notificationsService.createForUser(
          {
            userId: student.userId,
            type: NotificationType.CLEARANCE,
            title: `Clearance ${req.referenceCode} — Hostel Stage ${dto.decision}`,
            message:
              dto.decision === 'CLEARED'
                ? 'Hostel Stage cleared by Hostel Manager. Proceeding to Mess Clearance.'
                : `Hostel Stage placed on HOLD: ${dto.remarks}`,
            referenceType: 'ClearanceRequest',
            referenceId: req.id,
          },
          manager,
        );
      }

      return req.id;
    });

    return this.loadClearanceDtoOrFail(updatedId, true);
  }

  async verifyMessStage(
    clearanceId: string,
    dto: MessStageVerificationDto,
    currentUser: AuthenticatedUser,
  ): Promise<ClearanceRequestResponseDto> {
    const updatedId = await this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(ClearanceRequest, {
        where: { id: clearanceId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!req) {
        throw new NotFoundException({
          message: 'Clearance request not found',
          code: 'CLEARANCE_NOT_FOUND',
        });
      }

      if (req.status !== ClearanceStatus.MESS_CLEARANCE_PENDING) {
        throw new ConflictException({
          message: `Clearance is not in MESS_CLEARANCE_PENDING stage (current: ${req.status})`,
          code: 'CLEARANCE_INVALID_STAGE',
        });
      }

      const unpaidSummary = await this.computeUnpaidMessSummary(
        req.studentId,
        manager.getRepository(MessInvoice),
      );

      if (
        dto.decision === 'CLEARED' &&
        unpaidSummary.unpaidInvoicesCount > 0
      ) {
        throw new ConflictException({
          message: `Cannot clear Mess Stage while ${unpaidSummary.unpaidInvoicesCount} unpaid mess invoice(s) totaling PKR ${unpaidSummary.unpaidTotalPkr} remain`,
          code: 'CLEARANCE_UNPAID_MESS_DUES',
        });
      }

      const previousStatus = req.status;
      req.messStageStatus =
        dto.decision === 'CLEARED'
          ? ClearanceStageStatus.CLEARED
          : ClearanceStageStatus.HOLD;
      req.unpaidMessDuesSnapshot = unpaidSummary.unpaidTotalPkr;
      req.messAuthorizedByName = dto.authorizedByName;
      req.messVerifiedByUserId = currentUser.sub;
      req.messVerifiedAt = new Date();
      req.messRemarks = dto.remarks ?? null;

      if (dto.decision === 'CLEARED') {
        req.status = ClearanceStatus.FEE_CLEARANCE_PENDING;
      }

      await manager.save(ClearanceRequest, req);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.CLEARANCE_MESS_VERIFIED,
          entityType: 'ClearanceRequest',
          entityId: req.id,
          hostelId: req.hostelId,
          previousValues: { status: previousStatus },
          newValues: {
            status: req.status,
            messStageStatus: req.messStageStatus,
            responsibleDepartment: ResponsibleDepartment.MESS_DEPARTMENT,
            authorizedByName: dto.authorizedByName,
            unpaidMessDuesSnapshot: req.unpaidMessDuesSnapshot,
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );

      const student = await manager.findOne(Student, {
        where: { id: req.studentId },
      });
      if (student?.userId) {
        await this.notificationsService.createForUser(
          {
            userId: student.userId,
            type: NotificationType.CLEARANCE,
            title: `Clearance ${req.referenceCode} — Mess Stage ${dto.decision}`,
            message:
              dto.decision === 'CLEARED'
                ? 'Mess Stage cleared. Proceeding to Accounts / Fee Section verification.'
                : `Mess Stage placed on HOLD by Mess Department (${dto.authorizedByName}).`,
            referenceType: 'ClearanceRequest',
            referenceId: req.id,
          },
          manager,
        );
      }

      return req.id;
    });

    return this.loadClearanceDtoOrFail(updatedId, true);
  }

  async verifyFeeStage(
    clearanceId: string,
    dto: FeeStageVerificationDto,
    currentUser: AuthenticatedUser,
  ): Promise<ClearanceRequestResponseDto> {
    const formattedRefund = paisasToPkr(
      pkrToPaisas(dto.securityRefundAmountPkr ?? '0.00'),
    );

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(ClearanceRequest, {
        where: { id: clearanceId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!req) {
        throw new NotFoundException({
          message: 'Clearance request not found',
          code: 'CLEARANCE_NOT_FOUND',
        });
      }

      if (req.status !== ClearanceStatus.FEE_CLEARANCE_PENDING) {
        throw new ConflictException({
          message: `Clearance is not in FEE_CLEARANCE_PENDING stage (current: ${req.status})`,
          code: 'CLEARANCE_INVALID_STAGE',
        });
      }

      const previousStatus = req.status;
      const now = new Date();

      req.feeStageStatus =
        dto.decision === 'CLEARED'
          ? ClearanceStageStatus.CLEARED
          : ClearanceStageStatus.HOLD;
      req.securityRefundAmountPkr = formattedRefund;
      req.feeAuthorizedByName = dto.authorizedByName;
      req.feeVerifiedByUserId = currentUser.sub;
      req.feeVerifiedAt = now;
      req.feeRemarks = dto.remarks ?? null;

      if (dto.decision === 'CLEARED') {
        req.status = ClearanceStatus.FULLY_CLEARED;
        req.completedAt = now;
      }

      await manager.save(ClearanceRequest, req);

      const student = await manager.findOne(Student, {
        where: { id: req.studentId },
        lock: { mode: 'pessimistic_write' },
      });

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.CLEARANCE_FEE_VERIFIED,
          entityType: 'ClearanceRequest',
          entityId: req.id,
          hostelId: req.hostelId,
          previousValues: { status: previousStatus },
          newValues: {
            status: req.status,
            feeStageStatus: req.feeStageStatus,
            responsibleDepartment: ResponsibleDepartment.ACCOUNTS_DEPARTMENT,
            authorizedByName: dto.authorizedByName,
            securityRefundAmountPkr: req.securityRefundAmountPkr,
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );

      if (dto.decision === 'CLEARED') {
        const activeAllocation = await manager.findOne(RoomAllocation, {
          where: { studentId: req.studentId, isActive: true },
          lock: { mode: 'pessimistic_write' },
        });

        if (activeAllocation) {
          activeAllocation.isActive = false;
          activeAllocation.releasedAt = now;
          activeAllocation.releasedByUserId = currentUser.sub;
          activeAllocation.releaseReason = 'FINAL_CLEARANCE';
          await manager.save(RoomAllocation, activeAllocation);

          const bed = await manager.findOne(Bed, {
            where: { id: activeAllocation.bedId },
            lock: { mode: 'pessimistic_write' },
          });
          if (bed) {
            bed.status = BedStatus.AVAILABLE;
            await manager.save(Bed, bed);
          }

          const room = await manager.findOne(Room, {
            where: { id: activeAllocation.roomId },
            lock: { mode: 'pessimistic_write' },
          });
          if (room && room.status === RoomStatus.OCCUPIED) {
            room.status = RoomStatus.AVAILABLE;
            await manager.save(Room, room);
          }
        }

        if (student) {
          student.residencyStatus = ResidencyStatus.CLEARED;
          await manager.save(Student, student);
        }

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.CLEARANCE_COMPLETED,
            entityType: 'ClearanceRequest',
            entityId: req.id,
            hostelId: req.hostelId,
            previousValues: { status: previousStatus },
            newValues: {
              status: ClearanceStatus.FULLY_CLEARED,
              residencyStatus: ResidencyStatus.CLEARED,
              releasedAllocationId: activeAllocation?.id ?? null,
              completedAt: now.toISOString(),
            },
            reason: dto.remarks ?? null,
          },
          manager,
        );
      }

      if (student?.userId) {
        await this.notificationsService.createForUser(
          {
            userId: student.userId,
            type: NotificationType.CLEARANCE,
            title:
              dto.decision === 'CLEARED'
                ? `Final Clearance ${req.referenceCode} Completed`
                : `Clearance ${req.referenceCode} — Fee Stage HOLD`,
            message:
              dto.decision === 'CLEARED'
                ? `All clearance stages complete (${dto.authorizedByName}). Security refund PKR ${formattedRefund} processed and residency status updated to CLEARED.`
                : `Fee Stage placed on HOLD by Accounts (${dto.authorizedByName}).`,
            referenceType: 'ClearanceRequest',
            referenceId: req.id,
          },
          manager,
        );
      }

      return req.id;
    });

    return this.loadClearanceDtoOrFail(updatedId, true);
  }

  private async loadFreezeDtoOrFail(
    freezeId: string,
  ): Promise<SemesterFreezeResponseDto> {
    const req = await this.freezeRepo.findOne({
      where: { id: freezeId },
      relations: {
        student: { user: true },
        hostel: true,
        managerReviewedByUser: true,
        finalDecidedByUser: true,
      },
    });
    if (!req) {
      throw new NotFoundException({
        message: 'Semester freeze request not found',
        code: 'FREEZE_NOT_FOUND',
      });
    }
    return toSemesterFreezeResponseDto(req);
  }

  private async loadClearanceDtoOrFail(
    clearanceId: string,
    includeUnpaidSummary = false,
  ): Promise<ClearanceRequestResponseDto> {
    const req = await this.clearanceRepo.findOne({
      where: { id: clearanceId },
      relations: {
        student: { user: true },
        hostel: true,
        hostelVerifiedByUser: true,
        messVerifiedByUser: true,
        feeVerifiedByUser: true,
      },
    });
    if (!req) {
      throw new NotFoundException({
        message: 'Clearance request not found',
        code: 'CLEARANCE_NOT_FOUND',
      });
    }
    if (includeUnpaidSummary) {
      const summary = await this.computeUnpaidMessSummary(req.studentId);
      return toClearanceRequestResponseDto(req, summary);
    }
    return toClearanceRequestResponseDto(req);
  }

  private async computeUnpaidMessSummary(
    studentId: string,
    repo: Repository<MessInvoice> = this.invoiceRepo,
  ): Promise<UnpaidMessSummaryDto> {
    const unpaidInvoices = await repo.find({
      where: {
        studentId,
        status: Not(InvoiceStatus.PAID),
      },
    });

    const todayPkt = getZonedDateAndMinutes('Asia/Karachi').dateStr;
    let totalPaisas = 0;

    for (const inv of unpaidInvoices) {
      const rawSnap = (inv.lateFineScheduleSnapshot ?? {}) as Record<
        string,
        unknown
      >;
      const snapshot: LateFineScheduleSnapshot = {
        mode:
          rawSnap.mode === LateFineMode.CUMULATIVE
            ? LateFineMode.CUMULATIVE
            : LateFineMode.REPLACEMENT,
        stages: Array.isArray(rawSnap.stages)
          ? rawSnap.stages.map((s: Record<string, unknown>, idx: number) => ({
              stage: Number(s.stage ?? idx + 1),
              daysAfterDueDate: Number(s.daysAfterDueDate ?? 0),
              percentage: Number(s.percentage ?? 0),
            }))
          : [],
      };

      const evalFine = evaluateLateFine({
        dueDate: inv.dueDate,
        asOfDatePkt: todayPkt,
        baseMessAmountPkr: inv.baseMessAmount,
        adjustmentsTotalPkr: inv.adjustmentsTotal,
        scheduleSnapshot: snapshot,
      });

      const principal = Math.max(
        0,
        pkrToPaisas(inv.baseMessAmount) + pkrToPaisas(inv.adjustmentsTotal),
      );
      totalPaisas +=
        principal +
        pkrToPaisas(inv.refundableSecurity) +
        pkrToPaisas(evalFine.lateFinePkr);
    }

    return {
      unpaidInvoicesCount: unpaidInvoices.length,
      unpaidTotalPkr: paisasToPkr(totalPaisas),
    };
  }
}
