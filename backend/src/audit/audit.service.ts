import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository, SelectQueryBuilder } from 'typeorm';
import {
  AuditAction,
  AuditResult,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import {
  AuditLogResponseDto,
  toAuditLogResponseDto,
} from './dto/audit-log.response.dto';
import { QueryAuditLogsDto } from './dto/query-audit-logs.dto';
import { AuditLog } from './entities/audit-log.entity';

export interface RecordAuditLogInput {
  actorUserId?: string | null;
  actorRole?: UserRole | string | null;
  action: AuditAction | string;
  entityType: string;
  entityId?: string | null;
  hostelId?: string | null;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  reason?: string | null;
  result?: AuditResult;
}

export interface PaginatedAuditLogsResult {
  data: AuditLogResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogRepo: Repository<AuditLog>,
  ) {}

  async record(
    entry: RecordAuditLogInput,
    manager?: EntityManager,
  ): Promise<AuditLog> {
    const repo = manager ? manager.getRepository(AuditLog) : this.auditLogRepo;
    const log = repo.create({
      actorUserId: entry.actorUserId ?? null,
      actorRole: entry.actorRole ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      hostelId: entry.hostelId ?? null,
      previousValues: entry.previousValues ?? null,
      newValues: entry.newValues ?? null,
      reason: entry.reason ?? null,
      result: entry.result ?? AuditResult.SUCCESS,
    });

    return repo.save(log);
  }

  async findAll(
    query: QueryAuditLogsDto,
    currentUser?: AuthenticatedUser,
  ): Promise<PaginatedAuditLogsResult> {
    const excludeConfidential =
      currentUser?.confidentialComplaintsAuthorized !== true;
    return this.executeAuditQuery(query, query.hostelId, excludeConfidential);
  }

  async findHostelActivity(
    query: QueryAuditLogsDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedAuditLogsResult> {
    if (!currentUser.assignedHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }
    if (query.hostelId && query.hostelId !== currentUser.assignedHostelId) {
      throw new ForbiddenException({
        message: 'You can only view activity logs for your assigned hostel',
        code: 'FORBIDDEN',
      });
    }

    return this.executeAuditQuery(query, currentUser.assignedHostelId, true);
  }

  private async executeAuditQuery(
    query: QueryAuditLogsDto,
    effectiveHostelId: string | undefined,
    excludeConfidential: boolean,
  ): Promise<PaginatedAuditLogsResult> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb: SelectQueryBuilder<AuditLog> = this.auditLogRepo
      .createQueryBuilder('audit')
      .leftJoinAndSelect('audit.actorUser', 'actorUser')
      .leftJoinAndSelect('audit.hostel', 'hostel');

    if (excludeConfidential) {
      qb.andWhere(
        `NOT (audit.action = :complaintAction AND COALESCE(audit.new_values->>'isConfidentialAgainstManager', 'false') = 'true')`,
        { complaintAction: AuditAction.COMPLAINT_UPDATED },
      );
    }

    if (query.actorUserId) {
      qb.andWhere('audit.actorUserId = :actorUserId', {
        actorUserId: query.actorUserId,
      });
    }

    if (query.actorRole) {
      qb.andWhere('audit.actorRole = :actorRole', {
        actorRole: query.actorRole,
      });
    }

    if (effectiveHostelId) {
      qb.andWhere('audit.hostelId = :hostelId', {
        hostelId: effectiveHostelId,
      });
    }

    if (query.action) {
      qb.andWhere('audit.action = :action', { action: query.action });
    }

    if (query.entityType) {
      qb.andWhere('audit.entityType = :entityType', {
        entityType: query.entityType,
      });
    }

    if (query.fromDate) {
      qb.andWhere('audit.createdAt >= :fromDate', {
        fromDate: new Date(query.fromDate),
      });
    }

    if (query.toDate) {
      const toDate = /^\d{4}-\d{2}-\d{2}$/.test(query.toDate)
        ? new Date(`${query.toDate}T23:59:59.999Z`)
        : new Date(query.toDate);
      qb.andWhere('audit.createdAt <= :toDate', { toDate });
    }

    qb.orderBy('audit.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [logs, totalItems] = await qb.getManyAndCount();
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);

    return {
      data: logs.map(toAuditLogResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages,
      },
    };
  }
}
