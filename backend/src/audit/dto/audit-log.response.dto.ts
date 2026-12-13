import {
  AuditAction,
  AuditResult,
  UserRole,
} from '../../common/constants/enums';
import { AuditLog } from '../entities/audit-log.entity';

export interface AuditLogResponseDto {
  id: string;
  actorUserId: string | null;
  actorName: string | null;
  actorIdentifier: string | null;
  actorRole: UserRole | string | null;
  action: AuditAction | string;
  entityType: string;
  entityId: string | null;
  hostelId: string | null;
  hostelName: string | null;
  previousValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  reason: string | null;
  result: AuditResult;
  createdAt: string;
}

export function toAuditLogResponseDto(log: AuditLog): AuditLogResponseDto {
  return {
    id: log.id,
    actorUserId: log.actorUserId ?? null,
    actorName: log.actorUser?.fullName ?? null,
    actorIdentifier: log.actorUser?.identifier ?? null,
    actorRole: log.actorRole ?? null,
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId ?? null,
    hostelId: log.hostelId ?? null,
    hostelName: log.hostel?.name ?? null,
    previousValues: log.previousValues ?? null,
    newValues: log.newValues ?? null,
    reason: log.reason ?? null,
    result: log.result,
    createdAt: log.createdAt.toISOString(),
  };
}
