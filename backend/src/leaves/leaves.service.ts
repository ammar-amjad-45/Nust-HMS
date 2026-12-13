import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  In,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import {
  getZonedDateAndMinutes,
  isValidCalendarDate,
} from '../attendance/utils/attendance-time.util';
import { AuditService } from '../audit/audit.service';
import {
  AttendanceStatus,
  AuditAction,
  LeaveCancellationStatus,
  LeaveExtensionStatus,
  LeaveReturnStatus,
  LeaveStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Student } from '../students/entities/student.entity';
import { CancelLeaveDto } from './dto/cancel-leave.dto';
import { CreateLeaveExtensionDto } from './dto/create-leave-extension.dto';
import { CreateLeaveDto } from './dto/create-leave.dto';
import { LeaveDecisionDto } from './dto/leave-decision.dto';
import {
  LeaveMessOffSummaryDto,
  LeaveRequestResponseDto,
  toLeaveRequestResponseDto,
} from './dto/leave.response.dto';
import { QueryLeavesDto } from './dto/query-leaves.dto';
import { QueryMyLeavesDto } from './dto/query-my-leaves.dto';
import { RecordLeaveReturnDto } from './dto/record-leave-return.dto';
import { LeaveExtension } from './entities/leave-extension.entity';
import { LeaveRequest } from './entities/leave-request.entity';
import {
  applyMonthlyMessOffCap,
  getEligibleMessOffDates,
  groupMessOffDatesByMonth,
} from './utils/mess-off-calculator.util';

const LEAVE_TIMEZONE = 'Asia/Karachi';
const MAX_MONTHLY_MESS_OFF_DAYS = 12;

export interface PaginatedLeavesResult {
  data: LeaveRequestResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class LeavesService {
  constructor(
    @InjectRepository(LeaveRequest)
    private readonly leaveRepo: Repository<LeaveRequest>,
    @InjectRepository(AttendanceRecord)
    private readonly attendanceRepo: Repository<AttendanceRecord>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async createLeave(
    dto: CreateLeaveDto,
    currentUser: AuthenticatedUser,
  ): Promise<LeaveRequestResponseDto> {
    const departureAt = new Date(dto.departureAt);
    const expectedReturnAt = new Date(dto.expectedReturnAt);

    if (expectedReturnAt.getTime() <= departureAt.getTime()) {
      throw new BadRequestException({
        message: 'Expected return date/time must be after departure date/time',
        code: 'LEAVE_DATE_INVALID',
      });
    }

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

      await this.assertNoOverlap(
        manager,
        student.id,
        departureAt,
        expectedReturnAt,
      );

      const referenceCode = await this.generateReferenceCode(
        manager,
        departureAt,
      );

      const leave = manager.create(LeaveRequest, {
        referenceCode,
        studentId: student.id,
        hostelId: student.hostelId,
        departureAt,
        expectedReturnAt,
        destination: dto.destination,
        reason: dto.reason,
        supportingDocumentUrl: dto.supportingDocumentUrl ?? null,
        status: LeaveStatus.PENDING,
        returnStatus: LeaveReturnStatus.NOT_APPLICABLE,
        cancellationStatus: LeaveCancellationStatus.NONE,
      });
      const saved = await manager.save(LeaveRequest, leave);
      return saved.id;
    });

    return this.getHydratedAndEnrichedById(savedId);
  }

  async getMyLeaves(
    query: QueryMyLeavesDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedLeavesResult> {
    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
      select: { id: true },
    });
    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.buildHydratedLeaveQueryBuilder().where(
      'leave.studentId = :studentId',
      { studentId: student.id },
    );

    if (query.status) {
      qb.andWhere('leave.status = :status', { status: query.status });
    }

    qb.orderBy('leave.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [leaves, totalItems] = await qb.getManyAndCount();
    const enriched = await this.enrichLeaves(leaves);

    return {
      data: enriched,
      meta: {
        page,
        limit,
        totalItems,
        totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / limit),
      },
    };
  }

  async findAll(
    query: QueryLeavesDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedLeavesResult> {
    let scopedHostelId = query.hostelId;
    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (query.hostelId && query.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'You can only view leave requests for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      scopedHostelId = currentUser.assignedHostelId;
    }

    if (query.fromDate) this.assertValidDate('fromDate', query.fromDate);
    if (query.toDate) this.assertValidDate('toDate', query.toDate);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.buildHydratedLeaveQueryBuilder();

    if (scopedHostelId) {
      qb.andWhere('leave.hostelId = :hostelId', { hostelId: scopedHostelId });
    }
    if (query.studentId) {
      qb.andWhere('leave.studentId = :studentId', {
        studentId: query.studentId,
      });
    }
    if (query.status) {
      qb.andWhere('leave.status = :status', { status: query.status });
    }
    if (query.returnStatus) {
      qb.andWhere('leave.returnStatus = :returnStatus', {
        returnStatus: query.returnStatus,
      });
    }
    if (query.overdueOnly === true) {
      qb.andWhere('leave.status = :approvedStatus', {
        approvedStatus: LeaveStatus.APPROVED,
      })
        .andWhere('leave.returnStatus = :awaitingStatus', {
          awaitingStatus: LeaveReturnStatus.AWAITING_RETURN,
        })
        .andWhere('leave.expectedReturnAt < :now', { now: new Date() });
    }
    if (query.hasDiscrepancyOnly === true) {
      qb.andWhere('leave.status = :discrepancyApprovedStatus', {
        discrepancyApprovedStatus: LeaveStatus.APPROVED,
      }).andWhere(
        `EXISTS (
          SELECT 1
          FROM "attendance_records" ar
          WHERE ar."student_id" = leave.student_id
            AND ar."status" IN (:...presentStatuses)
            AND ar."attendance_date" > ((leave.departure_at AT TIME ZONE 'Asia/Karachi')::date)
            AND ar."attendance_date" < ((COALESCE(leave.actual_return_at, leave.expected_return_at) AT TIME ZONE 'Asia/Karachi')::date)
        )`,
        {
          presentStatuses: [
            AttendanceStatus.PRESENT_GPS,
            AttendanceStatus.PRESENT_MANUAL,
          ],
        },
      );
    }
    if (query.fromDate) {
      qb.andWhere(
        `(COALESCE(leave.actual_return_at, leave.expected_return_at) AT TIME ZONE 'Asia/Karachi')::date >= :fromDate`,
        { fromDate: query.fromDate },
      );
    }
    if (query.toDate) {
      qb.andWhere(
        `(leave.departure_at AT TIME ZONE 'Asia/Karachi')::date <= :toDate`,
        { toDate: query.toDate },
      );
    }
    if (query.search) {
      qb.andWhere(
        '(leave.referenceCode ILIKE :search OR student.cmsId ILIKE :search OR studentUser.fullName ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    qb.orderBy('leave.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [leaves, totalItems] = await qb.getManyAndCount();
    const enriched = await this.enrichLeaves(leaves);

    return {
      data: enriched,
      meta: {
        page,
        limit,
        totalItems,
        totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / limit),
      },
    };
  }

  async findById(
    leaveId: string,
    currentUser: AuthenticatedUser,
  ): Promise<LeaveRequestResponseDto> {
    const leave = await this.findHydratedLeave(leaveId);

    if (currentUser.role === UserRole.STUDENT) {
      const ownsLeave =
        leave &&
        (currentUser.studentId
          ? leave.studentId === currentUser.studentId
          : leave.student?.userId === currentUser.sub);

      if (!ownsLeave) {
        throw new ForbiddenException({
          message: 'You do not have permission to access this leave request',
          code: 'FORBIDDEN',
        });
      }
      const [enriched] = await this.enrichLeaves([leave]);
      return enriched;
    }

    if (!leave) {
      throw new NotFoundException({
        message: 'Leave request not found',
        code: 'LEAVE_NOT_FOUND',
      });
    }

    if (
      currentUser.role === UserRole.HOSTEL_MANAGER &&
      (!currentUser.assignedHostelId ||
        leave.hostelId !== currentUser.assignedHostelId)
    ) {
      throw new ForbiddenException({
        message: 'You can only access leave requests in your assigned hostel',
        code: 'FORBIDDEN',
      });
    }

    const [enriched] = await this.enrichLeaves([leave]);
    return enriched;
  }

  async cancelLeave(
    leaveId: string,
    dto: CancelLeaveDto,
    currentUser: AuthenticatedUser,
  ): Promise<LeaveRequestResponseDto> {
    await this.dataSource.transaction(async (manager) => {
      const student = await manager.findOne(Student, {
        where: { userId: currentUser.sub },
        select: { id: true },
      });

      const leave = await manager.findOne(LeaveRequest, {
        where: { id: leaveId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!leave || !student || leave.studentId !== student.id) {
        throw new ForbiddenException({
          message: 'You do not have permission to cancel this leave request',
          code: 'FORBIDDEN',
        });
      }

      if (leave.status === LeaveStatus.PENDING) {
        const previousValues = {
          status: leave.status,
          cancellationStatus: leave.cancellationStatus,
        };

        leave.status = LeaveStatus.CANCELLED;
        leave.cancellationStatus = LeaveCancellationStatus.NONE;
        leave.cancellationReason = dto.reason ?? null;
        leave.returnStatus = LeaveReturnStatus.NOT_APPLICABLE;
        await manager.save(LeaveRequest, leave);

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.LEAVE_CANCELLED,
            entityType: 'leave_requests',
            entityId: leave.id,
            hostelId: leave.hostelId,
            previousValues,
            newValues: {
              status: leave.status,
              cancellationStatus: leave.cancellationStatus,
            },
            reason: dto.reason ?? null,
          },
          manager,
        );
        return;
      }

      if (leave.status === LeaveStatus.APPROVED) {
        if (leave.returnStatus === LeaveReturnStatus.RETURNED) {
          throw new ConflictException({
            message: 'Cannot cancel a leave that has already returned',
            code: 'LEAVE_ALREADY_RETURNED',
          });
        }
        if (new Date().getTime() >= leave.departureAt.getTime()) {
          throw new ConflictException({
            message:
              'Cannot cancel an approved leave at or after departure time; please use early return via your Hostel Manager',
            code: 'LEAVE_ALREADY_DEPARTED',
          });
        }
        if (leave.cancellationStatus === LeaveCancellationStatus.PENDING) {
          throw new ConflictException({
            message: 'A cancellation request is already pending for this leave',
            code: 'LEAVE_CANCELLATION_ALREADY_PENDING',
          });
        }
        if (!dto.reason || dto.reason.length < 3) {
          throw new BadRequestException({
            message: 'The submitted data is invalid',
            code: 'VALIDATION_ERROR',
            details: [
              {
                field: 'reason',
                message:
                  'Cancellation reason of at least 3 characters is required for approved leaves',
              },
            ],
          });
        }

        leave.cancellationStatus = LeaveCancellationStatus.PENDING;
        leave.cancellationReason = dto.reason;
        leave.cancellationRequestedAt = new Date();
        await manager.save(LeaveRequest, leave);
        return;
      }

      throw new ConflictException({
        message: 'Leave cannot be cancelled in its current status',
        code: 'LEAVE_NOT_APPROVED',
      });
    });

    return this.getHydratedAndEnrichedById(leaveId);
  }

  async requestExtension(
    leaveId: string,
    dto: CreateLeaveExtensionDto,
    currentUser: AuthenticatedUser,
  ): Promise<LeaveRequestResponseDto> {
    const requestedReturnAt = new Date(dto.requestedReturnAt);

    try {
      await this.dataSource.transaction(async (manager) => {
        const student = await manager.findOne(Student, {
          where: { userId: currentUser.sub },
          select: { id: true },
        });

        const leave = await manager.findOne(LeaveRequest, {
          where: { id: leaveId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!leave || !student || leave.studentId !== student.id) {
          throw new ForbiddenException({
            message:
              'You do not have permission to request an extension for this leave',
            code: 'FORBIDDEN',
          });
        }

        if (leave.status !== LeaveStatus.APPROVED) {
          throw new ConflictException({
            message: 'Extensions are only allowed on approved leaves',
            code: 'LEAVE_NOT_APPROVED',
          });
        }

        if (leave.returnStatus !== LeaveReturnStatus.AWAITING_RETURN) {
          throw new ConflictException({
            message: 'Cannot extend a leave that has already returned',
            code: 'LEAVE_ALREADY_RETURNED',
          });
        }

        if (requestedReturnAt.getTime() <= leave.expectedReturnAt.getTime()) {
          throw new BadRequestException({
            message:
              'Requested return date/time must be strictly after current expected return date/time',
            code: 'LEAVE_EXTENSION_DATE_INVALID',
          });
        }

        const pendingExt = await manager.findOne(LeaveExtension, {
          where: {
            leaveRequestId: leave.id,
            status: LeaveExtensionStatus.PENDING,
          },
        });
        if (pendingExt) {
          throw new ConflictException({
            message: 'An extension request is already pending for this leave',
            code: 'LEAVE_EXTENSION_ALREADY_PENDING',
          });
        }

        await this.assertNoOverlap(
          manager,
          leave.studentId,
          leave.departureAt,
          requestedReturnAt,
          leave.id,
        );

        await manager.save(
          LeaveExtension,
          manager.create(LeaveExtension, {
            leaveRequestId: leave.id,
            previousExpectedReturnAt: leave.expectedReturnAt,
            requestedReturnAt,
            reason: dto.reason,
            status: LeaveExtensionStatus.PENDING,
          }),
        );
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const driverError = error.driverError as { code?: string } | undefined;
        if (driverError?.code === '23505') {
          throw new ConflictException({
            message: 'An extension request is already pending for this leave',
            code: 'LEAVE_EXTENSION_ALREADY_PENDING',
          });
        }
      }
      throw error;
    }

    return this.getHydratedAndEnrichedById(leaveId);
  }

  async decideLeave(
    leaveId: string,
    dto: LeaveDecisionDto,
    currentUser: AuthenticatedUser,
  ): Promise<LeaveRequestResponseDto> {
    const managerHostelId = this.requireManagerHostelId(currentUser);

    await this.dataSource.transaction(async (manager) => {
      const leave = await manager.findOne(LeaveRequest, {
        where: { id: leaveId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!leave) {
        throw new NotFoundException({
          message: 'Leave request not found',
          code: 'LEAVE_NOT_FOUND',
        });
      }
      if (leave.hostelId !== managerHostelId) {
        throw new ForbiddenException({
          message:
            'You can only decide leave requests for students in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      if (leave.status !== LeaveStatus.PENDING) {
        throw new ConflictException({
          message: 'Leave request is no longer pending decision',
          code: 'LEAVE_NOT_PENDING',
        });
      }

      const previousValues = {
        status: leave.status,
        returnStatus: leave.returnStatus,
      };
      const now = new Date();
      const targetStatus =
        dto.decision === 'APPROVED'
          ? LeaveStatus.APPROVED
          : LeaveStatus.REJECTED;

      leave.status = targetStatus;
      leave.returnStatus =
        targetStatus === LeaveStatus.APPROVED
          ? LeaveReturnStatus.AWAITING_RETURN
          : LeaveReturnStatus.NOT_APPLICABLE;
      leave.decidedByUserId = currentUser.sub;
      leave.decidedAt = now;
      leave.managerRemarks = dto.remarks ?? null;
      await manager.save(LeaveRequest, leave);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action:
            targetStatus === LeaveStatus.APPROVED
              ? AuditAction.LEAVE_APPROVED
              : AuditAction.LEAVE_REJECTED,
          entityType: 'leave_requests',
          entityId: leave.id,
          hostelId: leave.hostelId,
          previousValues,
          newValues: {
            status: leave.status,
            returnStatus: leave.returnStatus,
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );
    });

    return this.getHydratedAndEnrichedById(leaveId);
  }

  async decideCancellation(
    leaveId: string,
    dto: LeaveDecisionDto,
    currentUser: AuthenticatedUser,
  ): Promise<LeaveRequestResponseDto> {
    const managerHostelId = this.requireManagerHostelId(currentUser);

    await this.dataSource.transaction(async (manager) => {
      const leave = await manager.findOne(LeaveRequest, {
        where: { id: leaveId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!leave) {
        throw new NotFoundException({
          message: 'Leave request not found',
          code: 'LEAVE_NOT_FOUND',
        });
      }
      if (leave.hostelId !== managerHostelId) {
        throw new ForbiddenException({
          message:
            'You can only decide cancellation requests for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      if (
        leave.status !== LeaveStatus.APPROVED ||
        leave.cancellationStatus !== LeaveCancellationStatus.PENDING
      ) {
        throw new ConflictException({
          message: 'No pending cancellation request exists on this leave',
          code: 'LEAVE_CANCELLATION_NOT_PENDING',
        });
      }

      const previousValues = {
        status: leave.status,
        cancellationStatus: leave.cancellationStatus,
        returnStatus: leave.returnStatus,
      };
      const now = new Date();

      leave.cancellationDecidedByUserId = currentUser.sub;
      leave.cancellationDecidedAt = now;
      leave.cancellationDecisionRemarks = dto.remarks ?? null;

      if (dto.decision === 'APPROVED') {
        leave.status = LeaveStatus.CANCELLED;
        leave.cancellationStatus = LeaveCancellationStatus.APPROVED;
        leave.returnStatus = LeaveReturnStatus.NOT_APPLICABLE;

        await manager.update(
          LeaveExtension,
          { leaveRequestId: leave.id, status: LeaveExtensionStatus.PENDING },
          {
            status: LeaveExtensionStatus.REJECTED,
            decidedByUserId: currentUser.sub,
            decidedAt: now,
            managerRemarks: 'Leave cancelled',
          },
        );
      } else {
        leave.cancellationStatus = LeaveCancellationStatus.REJECTED;
      }

      await manager.save(LeaveRequest, leave);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.LEAVE_CANCELLATION_DECIDED,
          entityType: 'leave_requests',
          entityId: leave.id,
          hostelId: leave.hostelId,
          previousValues,
          newValues: {
            status: leave.status,
            cancellationStatus: leave.cancellationStatus,
            returnStatus: leave.returnStatus,
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );
    });

    return this.getHydratedAndEnrichedById(leaveId);
  }

  async decideExtension(
    leaveId: string,
    extensionId: string,
    dto: LeaveDecisionDto,
    currentUser: AuthenticatedUser,
  ): Promise<LeaveRequestResponseDto> {
    const managerHostelId = this.requireManagerHostelId(currentUser);

    await this.dataSource.transaction(async (manager) => {
      const leave = await manager.findOne(LeaveRequest, {
        where: { id: leaveId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!leave) {
        throw new NotFoundException({
          message: 'Leave request not found',
          code: 'LEAVE_NOT_FOUND',
        });
      }
      if (leave.hostelId !== managerHostelId) {
        throw new ForbiddenException({
          message:
            'You can only decide extensions for leaves in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }

      const extension = await manager.findOne(LeaveExtension, {
        where: { id: extensionId, leaveRequestId: leaveId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!extension) {
        throw new NotFoundException({
          message: 'Leave extension request not found',
          code: 'LEAVE_EXTENSION_NOT_FOUND',
        });
      }

      if (
        leave.status !== LeaveStatus.APPROVED ||
        leave.returnStatus !== LeaveReturnStatus.AWAITING_RETURN ||
        extension.status !== LeaveExtensionStatus.PENDING
      ) {
        throw new ConflictException({
          message: 'Leave extension is not pending on an active leave',
          code: 'LEAVE_EXTENSION_NOT_PENDING',
        });
      }

      const now = new Date();
      const previousValues = {
        extensionStatus: extension.status,
        expectedReturnAt: leave.expectedReturnAt.toISOString(),
      };

      extension.status =
        dto.decision === 'APPROVED'
          ? LeaveExtensionStatus.APPROVED
          : LeaveExtensionStatus.REJECTED;
      extension.decidedByUserId = currentUser.sub;
      extension.decidedAt = now;
      extension.managerRemarks = dto.remarks ?? null;

      if (dto.decision === 'APPROVED') {
        await this.assertNoOverlap(
          manager,
          leave.studentId,
          leave.departureAt,
          extension.requestedReturnAt,
          leave.id,
        );
        leave.expectedReturnAt = extension.requestedReturnAt;
        await manager.save(LeaveRequest, leave);
      }

      await manager.save(LeaveExtension, extension);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.LEAVE_EXTENSION_DECIDED,
          entityType: 'leave_extensions',
          entityId: extension.id,
          hostelId: leave.hostelId,
          previousValues,
          newValues: {
            extensionStatus: extension.status,
            expectedReturnAt: leave.expectedReturnAt.toISOString(),
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );
    });

    return this.getHydratedAndEnrichedById(leaveId);
  }

  async recordReturn(
    leaveId: string,
    dto: RecordLeaveReturnDto,
    currentUser: AuthenticatedUser,
  ): Promise<LeaveRequestResponseDto> {
    const managerHostelId = this.requireManagerHostelId(currentUser);

    await this.dataSource.transaction(async (manager) => {
      const leave = await manager.findOne(LeaveRequest, {
        where: { id: leaveId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!leave) {
        throw new NotFoundException({
          message: 'Leave request not found',
          code: 'LEAVE_NOT_FOUND',
        });
      }
      if (leave.hostelId !== managerHostelId) {
        throw new ForbiddenException({
          message:
            'You can only record returns for students in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      if (leave.status !== LeaveStatus.APPROVED) {
        throw new ConflictException({
          message: 'Only approved leaves can have a return recorded',
          code: 'LEAVE_NOT_APPROVED',
        });
      }
      if (leave.returnStatus !== LeaveReturnStatus.AWAITING_RETURN) {
        throw new ConflictException({
          message: 'Return has already been recorded for this leave',
          code: 'LEAVE_ALREADY_RETURNED',
        });
      }

      const now = new Date();
      const actualReturnAt = dto.actualReturnAt
        ? new Date(dto.actualReturnAt)
        : now;

      if (actualReturnAt.getTime() < leave.departureAt.getTime()) {
        throw new BadRequestException({
          message: 'Actual return time cannot be earlier than departure time',
          code: 'LEAVE_RETURN_DATE_INVALID',
        });
      }

      const previousValues = {
        returnStatus: leave.returnStatus,
        actualReturnAt: leave.actualReturnAt
          ? leave.actualReturnAt.toISOString()
          : null,
      };

      leave.actualReturnAt = actualReturnAt;
      leave.returnStatus = LeaveReturnStatus.RETURNED;
      leave.returnRecordedByUserId = currentUser.sub;
      leave.returnRecordedAt = now;
      leave.returnRemarks = dto.remarks ?? null;

      if (leave.cancellationStatus === LeaveCancellationStatus.PENDING) {
        leave.cancellationStatus = LeaveCancellationStatus.REJECTED;
        leave.cancellationDecidedByUserId = currentUser.sub;
        leave.cancellationDecidedAt = now;
        leave.cancellationDecisionRemarks = 'Student returned';
      }

      await manager.save(LeaveRequest, leave);

      await manager.update(
        LeaveExtension,
        { leaveRequestId: leave.id, status: LeaveExtensionStatus.PENDING },
        {
          status: LeaveExtensionStatus.REJECTED,
          decidedByUserId: currentUser.sub,
          decidedAt: now,
          managerRemarks: 'Student returned',
        },
      );

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.LEAVE_RETURN_RECORDED,
          entityType: 'leave_requests',
          entityId: leave.id,
          hostelId: leave.hostelId,
          previousValues,
          newValues: {
            returnStatus: leave.returnStatus,
            actualReturnAt: actualReturnAt.toISOString(),
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );
    });

    return this.getHydratedAndEnrichedById(leaveId);
  }

  private async enrichLeaves(
    leaves: LeaveRequest[],
  ): Promise<LeaveRequestResponseDto[]> {
    if (leaves.length === 0) {
      return [];
    }

    const studentIds = Array.from(new Set(leaves.map((l) => l.studentId)));

    const approvedLeaves = await this.leaveRepo.find({
      where: {
        studentId: In(studentIds),
        status: LeaveStatus.APPROVED,
      },
      select: {
        id: true,
        studentId: true,
        departureAt: true,
        expectedReturnAt: true,
        actualReturnAt: true,
        createdAt: true,
      },
      order: {
        departureAt: 'ASC',
        createdAt: 'ASC',
        id: 'ASC',
      },
    });

    const approvedByStudent = new Map<string, LeaveRequest[]>();
    for (const appLeave of approvedLeaves) {
      const list = approvedByStudent.get(appLeave.studentId) ?? [];
      list.push(appLeave);
      approvedByStudent.set(appLeave.studentId, list);
    }

    const eligibleDatesByLeaveId = new Map<string, string[]>();
    const allDiscrepancyCandidateDates = new Set<string>();

    for (const leave of leaves) {
      if (
        leave.status === LeaveStatus.REJECTED ||
        leave.status === LeaveStatus.CANCELLED
      ) {
        eligibleDatesByLeaveId.set(leave.id, []);
        continue;
      }

      const effectiveReturnAt = leave.actualReturnAt ?? leave.expectedReturnAt;
      const dates = getEligibleMessOffDates(
        leave.departureAt,
        effectiveReturnAt,
        LEAVE_TIMEZONE,
      );
      eligibleDatesByLeaveId.set(leave.id, dates);

      if (leave.status === LeaveStatus.APPROVED) {
        for (const d of dates) {
          allDiscrepancyCandidateDates.add(d);
        }
      }
    }

    const presentDatesByStudent = new Map<string, Set<string>>();
    if (allDiscrepancyCandidateDates.size > 0) {
      const presentRecords = await this.attendanceRepo.find({
        where: {
          studentId: In(studentIds),
          attendanceDate: In(Array.from(allDiscrepancyCandidateDates)),
          status: In([
            AttendanceStatus.PRESENT_GPS,
            AttendanceStatus.PRESENT_MANUAL,
          ]),
        },
        select: {
          studentId: true,
          attendanceDate: true,
        },
      });

      for (const rec of presentRecords) {
        const set =
          presentDatesByStudent.get(rec.studentId) ?? new Set<string>();
        set.add(rec.attendanceDate);
        presentDatesByStudent.set(rec.studentId, set);
      }
    }

    const now = new Date();

    return leaves.map((leave) => {
      const eligibleDates = eligibleDatesByLeaveId.get(leave.id) ?? [];
      let messOffSummary: LeaveMessOffSummaryDto;

      if (
        leave.status === LeaveStatus.REJECTED ||
        leave.status === LeaveStatus.CANCELLED
      ) {
        messOffSummary = {
          eligibleDates: [],
          rawDays: 0,
          monthlyBreakdown: [],
          totalCappedEligibleDays: 0,
        };
      } else {
        const studentApprovedLeaves =
          approvedByStudent.get(leave.studentId) ?? [];
        const alreadyUsedByMonth: Record<string, number> = {};

        for (const prior of studentApprovedLeaves) {
          if (prior.id === leave.id) continue;
          if (!this.isEarlierLeave(prior, leave)) continue;

          const priorDates = getEligibleMessOffDates(
            prior.departureAt,
            prior.actualReturnAt ?? prior.expectedReturnAt,
            LEAVE_TIMEZONE,
          );
          const priorMonths = groupMessOffDatesByMonth(priorDates);
          for (const [month, count] of Object.entries(priorMonths)) {
            alreadyUsedByMonth[month] =
              (alreadyUsedByMonth[month] ?? 0) + count;
          }
        }

        const currentMonthlyDays = groupMessOffDatesByMonth(eligibleDates);
        const monthlyBreakdown = applyMonthlyMessOffCap(
          currentMonthlyDays,
          alreadyUsedByMonth,
          MAX_MONTHLY_MESS_OFF_DAYS,
        );
        const totalCappedEligibleDays = monthlyBreakdown.reduce(
          (sum, m) => sum + m.cappedEligibleDays,
          0,
        );

        messOffSummary = {
          eligibleDates,
          rawDays: eligibleDates.length,
          monthlyBreakdown,
          totalCappedEligibleDays,
        };
      }

      const presentSet = presentDatesByStudent.get(leave.studentId);
      const attendanceDiscrepancyDates =
        leave.status === LeaveStatus.APPROVED && presentSet
          ? eligibleDates.filter((d) => presentSet.has(d))
          : [];

      return toLeaveRequestResponseDto({
        leave,
        messOffSummary,
        attendanceDiscrepancyDates,
        now,
      });
    });
  }

  private isEarlierLeave(candidate: LeaveRequest, target: LeaveRequest): boolean {
    const depDiff =
      candidate.departureAt.getTime() - target.departureAt.getTime();
    if (depDiff !== 0) return depDiff < 0;

    const createdDiff =
      candidate.createdAt.getTime() - target.createdAt.getTime();
    if (createdDiff !== 0) return createdDiff < 0;

    return candidate.id < target.id;
  }

  private async assertNoOverlap(
    manager: EntityManager,
    studentId: string,
    departureAt: Date,
    expectedReturnAt: Date,
    excludeLeaveId?: string,
  ): Promise<void> {
    const params: unknown[] = [studentId, departureAt, expectedReturnAt];
    let excludeSql = '';
    if (excludeLeaveId) {
      params.push(excludeLeaveId);
      excludeSql = `AND "id" != $4`;
    }

    const overlaps = await manager.query<Array<{ id: string }>>(
      `
      SELECT "id"
      FROM "leave_requests"
      WHERE "student_id" = $1
        AND "deleted_at" IS NULL
        AND "status" IN ('PENDING', 'APPROVED')
        AND "departure_at" < $3
        AND COALESCE("actual_return_at", "expected_return_at") > $2
        ${excludeSql}
      LIMIT 1;
      `,
      params,
    );

    if (overlaps.length > 0) {
      throw new ConflictException({
        message:
          'Leave dates overlap with an existing pending or approved leave request',
        code: 'LEAVE_DATE_OVERLAP',
      });
    }
  }

  private async generateReferenceCode(
    manager: EntityManager,
    departureAt: Date,
  ): Promise<string> {
    const { year } = getZonedDateAndMinutes(LEAVE_TIMEZONE, departureAt);
    const lockKey = `leave_reference_code_${year}`;
    await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1));`, [
      lockKey,
    ]);

    const prefix = `LV-${year}-`;
    const rows = await manager.query<Array<{ max_seq: number | null }>>(
      `
      SELECT MAX(SUBSTRING("reference_code" FROM '^LV-\\d{4}-(\\d+)$')::int) AS "max_seq"
      FROM "leave_requests"
      WHERE "reference_code" LIKE $1;
      `,
      [`${prefix}%`],
    );

    const nextSeq = (rows[0]?.max_seq ?? 0) + 1;
    return `${prefix}${String(nextSeq).padStart(4, '0')}`;
  }

  private buildHydratedLeaveQueryBuilder() {
    return this.leaveRepo
      .createQueryBuilder('leave')
      .leftJoinAndSelect('leave.student', 'student')
      .leftJoinAndSelect('student.user', 'studentUser')
      .leftJoinAndSelect('leave.hostel', 'hostel')
      .leftJoinAndSelect('leave.decidedByUser', 'decidedByUser')
      .leftJoinAndSelect(
        'leave.cancellationDecidedByUser',
        'cancellationDecidedByUser',
      )
      .leftJoinAndSelect('leave.returnRecordedByUser', 'returnRecordedByUser')
      .leftJoinAndSelect('leave.extensions', 'extensions')
      .leftJoinAndSelect('extensions.decidedByUser', 'extensionDecidedByUser');
  }

  private async findHydratedLeave(
    leaveId: string,
  ): Promise<LeaveRequest | null> {
    return this.buildHydratedLeaveQueryBuilder()
      .where('leave.id = :leaveId', { leaveId })
      .getOne();
  }

  private async getHydratedAndEnrichedById(
    leaveId: string,
  ): Promise<LeaveRequestResponseDto> {
    const leave = await this.findHydratedLeave(leaveId);
    if (!leave) {
      throw new NotFoundException({
        message: 'Leave request not found',
        code: 'LEAVE_NOT_FOUND',
      });
    }
    const [enriched] = await this.enrichLeaves([leave]);
    return enriched;
  }

  private requireManagerHostelId(currentUser: AuthenticatedUser): string {
    if (!currentUser.assignedHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }
    return currentUser.assignedHostelId;
  }

  private assertValidDate(field: string, value: string): void {
    if (!isValidCalendarDate(value)) {
      throw new BadRequestException({
        message: 'The submitted data is invalid',
        code: 'VALIDATION_ERROR',
        details: [{ field, message: `${field} must be a valid calendar date` }],
      });
    }
  }
}
