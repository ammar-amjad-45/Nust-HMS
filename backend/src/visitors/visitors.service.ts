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
  UserRole,
  VisitorRequestStatus,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Student } from '../students/entities/student.entity';
import { CreateVisitorRequestDto } from './dto/create-visitor-request.dto';
import { QueryMyVisitorsDto } from './dto/query-my-visitors.dto';
import { QueryVisitorsDto } from './dto/query-visitors.dto';
import { VisitorDecisionDto } from './dto/visitor-decision.dto';
import {
  VisitorRequestResponseDto,
  toVisitorRequestResponseDto,
} from './dto/visitor.response.dto';
import { VisitorRequest } from './entities/visitor-request.entity';

export interface PaginatedVisitorsResult {
  data: VisitorRequestResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class VisitorsService {
  constructor(
    @InjectRepository(VisitorRequest)
    private readonly visitorRepo: Repository<VisitorRequest>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    private readonly auditService: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  async createRequest(
    dto: CreateVisitorRequestDto,
    currentUser: AuthenticatedUser,
  ): Promise<VisitorRequestResponseDto> {
    const todayPkt = getZonedDateAndMinutes('Asia/Karachi');
    if (!isValidCalendarDate(dto.visitDate) || dto.visitDate < todayPkt.dateStr) {
      throw new BadRequestException({
        message:
          'visitDate must be a valid calendar date today or in the future (Asia/Karachi)',
        code: 'VISITOR_DATE_INVALID',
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

      const prefix = `VS-${todayPkt.year}-`;
      const existingRows = await manager
        .createQueryBuilder(VisitorRequest, 'vr')
        .select('vr.referenceCode', 'referenceCode')
        .where('vr.referenceCode LIKE :prefix', { prefix: `${prefix}%` })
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

      const entity = manager.create(VisitorRequest, {
        referenceCode,
        studentId: student.id,
        hostelId: student.hostelId,
        visitorName: dto.visitorName,
        visitorCnic: dto.visitorCnic,
        visitorPhone: dto.visitorPhone,
        relationship: dto.relationship,
        visitDate: dto.visitDate,
        expectedArrivalTime: dto.expectedArrivalTime,
        purpose: dto.purpose,
        status: VisitorRequestStatus.PENDING,
      });

      const saved = await manager.save(VisitorRequest, entity);
      return saved.id;
    });

    return this.loadDtoOrFail(savedId);
  }

  async getMyRequests(
    query: QueryMyVisitorsDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedVisitorsResult> {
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

    const qb = this.visitorRepo
      .createQueryBuilder('vr')
      .leftJoinAndSelect('vr.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('vr.hostel', 'hostel')
      .leftJoinAndSelect('vr.decidedByUser', 'decidedByUser')
      .where('vr.studentId = :studentId', { studentId: student.id })
      .orderBy('vr.createdAt', 'DESC');

    if (query.status) {
      qb.andWhere('vr.status = :status', { status: query.status });
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map(toVisitorRequestResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getRequests(
    query: QueryVisitorsDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedVisitorsResult> {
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
          message: 'You can only view visitor requests for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      effectiveHostelId = currentUser.assignedHostelId;
    }

    if (query.fromDate && query.toDate && query.fromDate > query.toDate) {
      throw new BadRequestException({
        message: 'fromDate cannot be after toDate',
        code: 'VALIDATION_ERROR',
      });
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.visitorRepo
      .createQueryBuilder('vr')
      .leftJoinAndSelect('vr.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('vr.hostel', 'hostel')
      .leftJoinAndSelect('vr.decidedByUser', 'decidedByUser')
      .orderBy('vr.createdAt', 'DESC');

    if (effectiveHostelId) {
      qb.andWhere('vr.hostelId = :hostelId', { hostelId: effectiveHostelId });
    }
    if (query.studentId) {
      qb.andWhere('vr.studentId = :studentId', { studentId: query.studentId });
    }
    if (query.status) {
      qb.andWhere('vr.status = :status', { status: query.status });
    }
    if (query.visitDate) {
      qb.andWhere('vr.visitDate = :visitDate', { visitDate: query.visitDate });
    }
    if (query.fromDate) {
      qb.andWhere('vr.visitDate >= :fromDate', { fromDate: query.fromDate });
    }
    if (query.toDate) {
      qb.andWhere('vr.visitDate <= :toDate', { toDate: query.toDate });
    }
    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        '(vr.referenceCode ILIKE :term OR vr.visitorName ILIKE :term OR student.cmsId ILIKE :term OR user.fullName ILIKE :term)',
        { term },
      );
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map(toVisitorRequestResponseDto),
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
  ): Promise<VisitorRequestResponseDto> {
    const req = await this.visitorRepo.findOne({
      where: { id: requestId },
      relations: {
        student: { user: true },
        hostel: true,
        decidedByUser: true,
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
          message: 'You do not have permission to access this visitor request',
          code: 'FORBIDDEN',
        });
      }
      return toVisitorRequestResponseDto(req!);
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
          message: 'Visitor request not found',
          code: 'VISITOR_REQUEST_NOT_FOUND',
        });
      }
      if (req.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only access visitor requests in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      return toVisitorRequestResponseDto(req);
    }

    if (!req) {
      throw new NotFoundException({
        message: 'Visitor request not found',
        code: 'VISITOR_REQUEST_NOT_FOUND',
      });
    }

    return toVisitorRequestResponseDto(req);
  }

  async decideRequest(
    requestId: string,
    dto: VisitorDecisionDto,
    currentUser: AuthenticatedUser,
  ): Promise<VisitorRequestResponseDto> {
    if (!currentUser.assignedHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(VisitorRequest, {
        where: { id: requestId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!req) {
        throw new NotFoundException({
          message: 'Visitor request not found',
          code: 'VISITOR_REQUEST_NOT_FOUND',
        });
      }

      if (req.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only decide visitor requests in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }

      if (req.status !== VisitorRequestStatus.PENDING) {
        throw new ConflictException({
          message: `Visitor request has already been decided (${req.status})`,
          code: 'VISITOR_REQUEST_NOT_PENDING',
        });
      }

      const previousStatus = req.status;
      req.status = dto.decision;
      req.decidedByUserId = currentUser.sub;
      req.decidedAt = new Date();
      req.managerRemarks = dto.remarks ?? null;

      await manager.save(VisitorRequest, req);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.VISITOR_DECIDED,
          entityType: 'VisitorRequest',
          entityId: req.id,
          hostelId: req.hostelId,
          previousValues: { status: previousStatus },
          newValues: {
            status: dto.decision,
            entryScope: 'NUST_CAMPUS_ONLY',
            visitDate: req.visitDate,
            visitorName: req.visitorName,
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );

      return req.id;
    });

    return this.loadDtoOrFail(updatedId);
  }

  private async loadDtoOrFail(
    requestId: string,
  ): Promise<VisitorRequestResponseDto> {
    const req = await this.visitorRepo.findOne({
      where: { id: requestId },
      relations: {
        student: { user: true },
        hostel: true,
        decidedByUser: true,
      },
    });
    if (!req) {
      throw new NotFoundException({
        message: 'Visitor request not found',
        code: 'VISITOR_REQUEST_NOT_FOUND',
      });
    }
    return toVisitorRequestResponseDto(req);
  }
}
