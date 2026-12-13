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
  MaintenancePriority,
  MaintenanceStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import { AssignMaintenanceDto } from './dto/assign-maintenance.dto';
import { ConfirmMaintenanceResolutionDto } from './dto/confirm-maintenance-resolution.dto';
import { CreateMaintenanceDto } from './dto/create-maintenance.dto';
import {
  MaintenanceRequestResponseDto,
  toMaintenanceRequestResponseDto,
} from './dto/maintenance.response.dto';
import { QueryMaintenanceDto } from './dto/query-maintenance.dto';
import { QueryMyMaintenanceDto } from './dto/query-my-maintenance.dto';
import { ReopenMaintenanceDto } from './dto/reopen-maintenance.dto';
import { UpdateMaintenanceStatusDto } from './dto/update-maintenance-status.dto';
import { MaintenanceRequest } from './entities/maintenance-request.entity';
import { MaintenanceStatusHistory } from './entities/maintenance-status-history.entity';

export interface PaginatedMaintenanceResult {
  data: MaintenanceRequestResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class MaintenanceService {
  constructor(
    @InjectRepository(MaintenanceRequest)
    private readonly requestRepo: Repository<MaintenanceRequest>,
    @InjectRepository(MaintenanceStatusHistory)
    private readonly historyRepo: Repository<MaintenanceStatusHistory>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    private readonly auditService: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  async createRequest(
    dto: CreateMaintenanceDto,
    currentUser: AuthenticatedUser,
  ): Promise<MaintenanceRequestResponseDto> {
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

      let resolvedRoomId: string | null = null;
      if (dto.roomId) {
        const room = await manager.findOne(Room, {
          where: { id: dto.roomId },
        });
        if (!room) {
          throw new NotFoundException({
            message: 'Specified room not found',
            code: 'ROOM_NOT_FOUND',
          });
        }
        if (room.hostelId !== student.hostelId) {
          throw new ForbiddenException({
            message:
              'You cannot submit a maintenance request for a room in another hostel',
            code: 'FORBIDDEN',
          });
        }
        resolvedRoomId = room.id;
      } else {
        const activeAllocation = await manager.findOne(RoomAllocation, {
          where: { studentId: student.id, isActive: true },
        });
        resolvedRoomId = activeAllocation?.roomId ?? null;
      }

      const year = getZonedDateAndMinutes('Asia/Karachi').year;
      const prefix = `MT-${year}-`;
      const existingRows = await manager
        .createQueryBuilder(MaintenanceRequest, 'mr')
        .select('mr.referenceCode', 'referenceCode')
        .where('mr.referenceCode LIKE :prefix', { prefix: `${prefix}%` })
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

      const reqEntity = manager.create(MaintenanceRequest, {
        referenceCode,
        studentId: student.id,
        hostelId: student.hostelId,
        roomId: resolvedRoomId,
        category: dto.category,
        priority: dto.priority ?? MaintenancePriority.MEDIUM,
        locationDescription: dto.locationDescription,
        description: dto.description,
        photoUrls: dto.photoUrls ?? [],
        status: MaintenanceStatus.PENDING,
        reopenCount: 0,
        studentResolutionConfirmed: false,
      });

      const saved = await manager.save(MaintenanceRequest, reqEntity);

      const initialHistory = manager.create(MaintenanceStatusHistory, {
        maintenanceRequestId: saved.id,
        changedByUserId: currentUser.sub,
        previousStatus: null,
        newStatus: MaintenanceStatus.PENDING,
        remarks: 'Maintenance request submitted by student',
      });
      await manager.save(MaintenanceStatusHistory, initialHistory);

      return saved.id;
    });

    return this.loadDetailedDtoOrFail(savedId);
  }

  async getMyRequests(
    query: QueryMyMaintenanceDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedMaintenanceResult> {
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

    const qb = this.requestRepo
      .createQueryBuilder('mr')
      .leftJoinAndSelect('mr.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('mr.hostel', 'hostel')
      .leftJoinAndSelect('mr.room', 'room')
      .leftJoinAndSelect('mr.assignedByUser', 'assignedByUser')
      .leftJoinAndSelect('mr.completedByUser', 'completedByUser')
      .where('mr.studentId = :studentId', { studentId: student.id })
      .orderBy('mr.createdAt', 'DESC');

    if (query.status) {
      qb.andWhere('mr.status = :status', { status: query.status });
    }
    if (query.category) {
      qb.andWhere('mr.category = :category', { category: query.category });
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map((item) => toMaintenanceRequestResponseDto(item)),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getRequests(
    query: QueryMaintenanceDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedMaintenanceResult> {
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
            'You can only view maintenance requests for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      effectiveHostelId = currentUser.assignedHostelId;
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.requestRepo
      .createQueryBuilder('mr')
      .leftJoinAndSelect('mr.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('mr.hostel', 'hostel')
      .leftJoinAndSelect('mr.room', 'room')
      .leftJoinAndSelect('mr.assignedByUser', 'assignedByUser')
      .leftJoinAndSelect('mr.completedByUser', 'completedByUser')
      .orderBy('mr.createdAt', 'DESC');

    if (effectiveHostelId) {
      qb.andWhere('mr.hostelId = :hostelId', { hostelId: effectiveHostelId });
    }
    if (query.status) {
      qb.andWhere('mr.status = :status', { status: query.status });
    }
    if (query.category) {
      qb.andWhere('mr.category = :category', { category: query.category });
    }
    if (query.priority) {
      qb.andWhere('mr.priority = :priority', { priority: query.priority });
    }
    if (query.roomId) {
      qb.andWhere('mr.roomId = :roomId', { roomId: query.roomId });
    }
    if (query.studentId) {
      qb.andWhere('mr.studentId = :studentId', { studentId: query.studentId });
    }
    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        '(mr.referenceCode ILIKE :term OR student.cmsId ILIKE :term OR user.fullName ILIKE :term OR mr.locationDescription ILIKE :term)',
        { term },
      );
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map((item) => toMaintenanceRequestResponseDto(item)),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getRequestById(
    requestId: string,
    currentUser: AuthenticatedUser,
  ): Promise<MaintenanceRequestResponseDto> {
    const req = await this.requestRepo.findOne({
      where: { id: requestId },
      relations: {
        student: { user: true },
        hostel: true,
        room: true,
        assignedByUser: true,
        completedByUser: true,
      },
    });

    if (currentUser.role === UserRole.STUDENT) {
      if (!req || req.student.userId !== currentUser.sub) {
        throw new ForbiddenException({
          message:
            'You do not have permission to access this maintenance request',
          code: 'FORBIDDEN',
        });
      }
    } else if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (!req) {
        throw new NotFoundException({
          message: 'Maintenance request not found',
          code: 'MAINTENANCE_NOT_FOUND',
        });
      }
      if (req.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only access maintenance requests in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
    } else if (!req) {
      throw new NotFoundException({
        message: 'Maintenance request not found',
        code: 'MAINTENANCE_NOT_FOUND',
      });
    }

    const history = await this.historyRepo.find({
      where: { maintenanceRequestId: req.id },
      relations: { changedByUser: true },
      order: { createdAt: 'ASC' },
    });

    return toMaintenanceRequestResponseDto(req, history);
  }

  async assignRequest(
    requestId: string,
    dto: AssignMaintenanceDto,
    currentUser: AuthenticatedUser,
  ): Promise<MaintenanceRequestResponseDto> {
    if (!currentUser.assignedHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(MaintenanceRequest, {
        where: { id: requestId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!req) {
        throw new NotFoundException({
          message: 'Maintenance request not found',
          code: 'MAINTENANCE_NOT_FOUND',
        });
      }

      if (req.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only manage maintenance requests in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }

      if (req.status === MaintenanceStatus.COMPLETED) {
        throw new ConflictException({
          message: 'Cannot assign a completed maintenance request',
          code: 'INVALID_MAINTENANCE_TRANSITION',
        });
      }

      const previousStatus = req.status;
      const previousAssignee = req.assignedToName;
      const previousPriority = req.priority;

      const nextStatus =
        req.status === MaintenanceStatus.PENDING
          ? MaintenanceStatus.ASSIGNED
          : req.status;

      req.assignedToName = dto.assignedToName;
      if (dto.assignedToContact !== undefined) {
        req.assignedToContact = dto.assignedToContact;
      }
      if (dto.priority !== undefined) {
        req.priority = dto.priority;
      }
      req.assignedByUserId = currentUser.sub;
      req.assignedAt = new Date();
      req.status = nextStatus;

      await manager.save(MaintenanceRequest, req);

      const historyEntry = manager.create(MaintenanceStatusHistory, {
        maintenanceRequestId: req.id,
        changedByUserId: currentUser.sub,
        previousStatus,
        newStatus: nextStatus,
        remarks: dto.remarks ?? `Assigned to ${dto.assignedToName}`,
      });
      await manager.save(MaintenanceStatusHistory, historyEntry);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.MAINTENANCE_ASSIGNED,
          entityType: 'MaintenanceRequest',
          entityId: req.id,
          hostelId: req.hostelId,
          previousValues: {
            status: previousStatus,
            assignedToName: previousAssignee,
            priority: previousPriority,
          },
          newValues: {
            status: nextStatus,
            assignedToName: req.assignedToName,
            assignedToContact: req.assignedToContact,
            priority: req.priority,
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );

      return req.id;
    });

    return this.loadDetailedDtoOrFail(updatedId);
  }

  async updateStatus(
    requestId: string,
    dto: UpdateMaintenanceStatusDto,
    currentUser: AuthenticatedUser,
  ): Promise<MaintenanceRequestResponseDto> {
    if (!currentUser.assignedHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    if (
      dto.status !== MaintenanceStatus.IN_PROGRESS &&
      dto.status !== MaintenanceStatus.COMPLETED
    ) {
      throw new ConflictException({
        message:
          'Staff status update only supports transitioning to IN_PROGRESS or COMPLETED',
        code: 'INVALID_MAINTENANCE_TRANSITION',
      });
    }

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(MaintenanceRequest, {
        where: { id: requestId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!req) {
        throw new NotFoundException({
          message: 'Maintenance request not found',
          code: 'MAINTENANCE_NOT_FOUND',
        });
      }

      if (req.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only update maintenance requests in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }

      if (
        req.status === MaintenanceStatus.COMPLETED ||
        req.status === dto.status
      ) {
        throw new ConflictException({
          message: `Cannot transition maintenance request from ${req.status} to ${dto.status}`,
          code: 'INVALID_MAINTENANCE_TRANSITION',
        });
      }

      const previousStatus = req.status;
      req.status = dto.status;

      if (dto.status === MaintenanceStatus.COMPLETED) {
        req.completedByUserId = currentUser.sub;
        req.completedAt = new Date();
        if (dto.completionRemarks !== undefined) {
          req.completionRemarks = dto.completionRemarks;
        }
        if (dto.completionEvidenceUrl !== undefined) {
          req.completionEvidenceUrl = dto.completionEvidenceUrl;
        }
      }

      await manager.save(MaintenanceRequest, req);

      const historyEntry = manager.create(MaintenanceStatusHistory, {
        maintenanceRequestId: req.id,
        changedByUserId: currentUser.sub,
        previousStatus,
        newStatus: dto.status,
        remarks:
          dto.completionRemarks ?? `Status updated from ${previousStatus} to ${dto.status}`,
      });
      await manager.save(MaintenanceStatusHistory, historyEntry);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.MAINTENANCE_STATUS_UPDATED,
          entityType: 'MaintenanceRequest',
          entityId: req.id,
          hostelId: req.hostelId,
          previousValues: { status: previousStatus },
          newValues: {
            status: dto.status,
            completionRemarks: req.completionRemarks,
            completionEvidenceUrl: req.completionEvidenceUrl,
          },
          reason: dto.completionRemarks ?? null,
        },
        manager,
      );

      return req.id;
    });

    return this.loadDetailedDtoOrFail(updatedId);
  }

  async confirmResolution(
    requestId: string,
    dto: ConfirmMaintenanceResolutionDto,
    currentUser: AuthenticatedUser,
  ): Promise<MaintenanceRequestResponseDto> {
    const updatedId = await this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(MaintenanceRequest, {
        where: { id: requestId },
        lock: { mode: 'pessimistic_write' },
      });

      const student = await manager.findOne(Student, {
        where: { userId: currentUser.sub },
      });

      if (!req || !student || req.studentId !== student.id) {
        throw new ForbiddenException({
          message:
            'You do not have permission to access this maintenance request',
          code: 'FORBIDDEN',
        });
      }

      if (req.studentResolutionConfirmed) {
        throw new ConflictException({
          message: 'Resolution has already been confirmed for this ticket',
          code: 'MAINTENANCE_ALREADY_CONFIRMED',
        });
      }

      if (req.status !== MaintenanceStatus.COMPLETED) {
        throw new ConflictException({
          message:
            'Resolution can only be confirmed after staff marks the ticket COMPLETED',
          code: 'MAINTENANCE_NOT_COMPLETED',
        });
      }

      req.studentResolutionConfirmed = true;
      req.studentConfirmedAt = new Date();
      req.studentConfirmationRemarks = dto.remarks ?? null;

      await manager.save(MaintenanceRequest, req);

      const historyEntry = manager.create(MaintenanceStatusHistory, {
        maintenanceRequestId: req.id,
        changedByUserId: currentUser.sub,
        previousStatus: MaintenanceStatus.COMPLETED,
        newStatus: MaintenanceStatus.COMPLETED,
        remarks: dto.remarks ?? 'Resolution confirmed by student',
      });
      await manager.save(MaintenanceStatusHistory, historyEntry);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.MAINTENANCE_RESOLUTION_CONFIRMED,
          entityType: 'MaintenanceRequest',
          entityId: req.id,
          hostelId: req.hostelId,
          previousValues: { studentResolutionConfirmed: false },
          newValues: {
            studentResolutionConfirmed: true,
            studentConfirmedAt: req.studentConfirmedAt.toISOString(),
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );

      return req.id;
    });

    return this.loadDetailedDtoOrFail(updatedId);
  }

  async reopenRequest(
    requestId: string,
    dto: ReopenMaintenanceDto,
    currentUser: AuthenticatedUser,
  ): Promise<MaintenanceRequestResponseDto> {
    const updatedId = await this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(MaintenanceRequest, {
        where: { id: requestId },
        lock: { mode: 'pessimistic_write' },
      });

      const student = await manager.findOne(Student, {
        where: { userId: currentUser.sub },
      });

      if (!req || !student || req.studentId !== student.id) {
        throw new ForbiddenException({
          message:
            'You do not have permission to access this maintenance request',
          code: 'FORBIDDEN',
        });
      }

      if (req.studentResolutionConfirmed) {
        throw new ConflictException({
          message:
            'Cannot reopen a maintenance ticket after resolution has been confirmed',
          code: 'MAINTENANCE_ALREADY_CONFIRMED',
        });
      }

      if (req.status !== MaintenanceStatus.COMPLETED) {
        throw new ConflictException({
          message: 'Only a COMPLETED maintenance ticket can be reopened',
          code: 'MAINTENANCE_NOT_COMPLETED',
        });
      }

      const previousReopenCount = req.reopenCount;
      req.status = MaintenanceStatus.IN_PROGRESS;
      req.reopenCount = previousReopenCount + 1;
      req.completedAt = null;
      req.completedByUserId = null;

      await manager.save(MaintenanceRequest, req);

      const historyEntry = manager.create(MaintenanceStatusHistory, {
        maintenanceRequestId: req.id,
        changedByUserId: currentUser.sub,
        previousStatus: MaintenanceStatus.COMPLETED,
        newStatus: MaintenanceStatus.IN_PROGRESS,
        remarks: dto.reason,
      });
      await manager.save(MaintenanceStatusHistory, historyEntry);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.MAINTENANCE_REOPENED,
          entityType: 'MaintenanceRequest',
          entityId: req.id,
          hostelId: req.hostelId,
          previousValues: {
            status: MaintenanceStatus.COMPLETED,
            reopenCount: previousReopenCount,
          },
          newValues: {
            status: MaintenanceStatus.IN_PROGRESS,
            reopenCount: req.reopenCount,
          },
          reason: dto.reason,
        },
        manager,
      );

      return req.id;
    });

    return this.loadDetailedDtoOrFail(updatedId);
  }

  private async loadDetailedDtoOrFail(
    requestId: string,
  ): Promise<MaintenanceRequestResponseDto> {
    const req = await this.requestRepo.findOne({
      where: { id: requestId },
      relations: {
        student: { user: true },
        hostel: true,
        room: true,
        assignedByUser: true,
        completedByUser: true,
      },
    });
    if (!req) {
      throw new NotFoundException({
        message: 'Maintenance request not found',
        code: 'MAINTENANCE_NOT_FOUND',
      });
    }

    const history = await this.historyRepo.find({
      where: { maintenanceRequestId: req.id },
      relations: { changedByUser: true },
      order: { createdAt: 'ASC' },
    });

    return toMaintenanceRequestResponseDto(req, history);
  }
}
