import {
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceStatus,
} from '../../common/constants/enums';
import { MaintenanceRequest } from '../entities/maintenance-request.entity';
import { MaintenanceStatusHistory } from '../entities/maintenance-status-history.entity';

export interface MaintenanceUserSummaryDto {
  id: string;
  fullName: string;
  identifier: string;
}

export interface MaintenanceStatusHistoryItemDto {
  id: string;
  previousStatus: MaintenanceStatus | null;
  newStatus: MaintenanceStatus;
  remarks: string | null;
  changedBy: MaintenanceUserSummaryDto | null;
  createdAt: string;
}

export interface MaintenanceRequestResponseDto {
  id: string;
  referenceCode: string;
  student: {
    id: string;
    cmsId: string;
    fullName: string;
  };
  hostel: {
    id: string;
    name: string;
    code: string;
  };
  room: {
    id: string;
    roomNumber: string;
  } | null;
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  locationDescription: string;
  description: string;
  photoUrls: string[];
  status: MaintenanceStatus;
  assignedToName: string | null;
  assignedToContact: string | null;
  assignedBy: MaintenanceUserSummaryDto | null;
  assignedAt: string | null;
  completedBy: MaintenanceUserSummaryDto | null;
  completedAt: string | null;
  completionRemarks: string | null;
  completionEvidenceUrl: string | null;
  studentResolutionConfirmed: boolean;
  studentConfirmedAt: string | null;
  studentConfirmationRemarks: string | null;
  reopenCount: number;
  history?: MaintenanceStatusHistoryItemDto[];
  createdAt: string;
  updatedAt: string;
}

function mapUserSummary(
  user: { id: string; fullName: string; identifier: string } | null | undefined,
): MaintenanceUserSummaryDto | null {
  if (!user) {
    return null;
  }
  return {
    id: user.id,
    fullName: user.fullName,
    identifier: user.identifier,
  };
}

export function toMaintenanceRequestResponseDto(
  request: MaintenanceRequest,
  history?: MaintenanceStatusHistory[],
): MaintenanceRequestResponseDto {
  const dto: MaintenanceRequestResponseDto = {
    id: request.id,
    referenceCode: request.referenceCode,
    student: {
      id: request.student.id,
      cmsId: request.student.cmsId,
      fullName: request.student.user?.fullName ?? '',
    },
    hostel: {
      id: request.hostel.id,
      name: request.hostel.name,
      code: request.hostel.code,
    },
    room: request.room
      ? {
          id: request.room.id,
          roomNumber: request.room.roomNumber,
        }
      : null,
    category: request.category,
    priority: request.priority,
    locationDescription: request.locationDescription,
    description: request.description,
    photoUrls: Array.isArray(request.photoUrls) ? request.photoUrls : [],
    status: request.status,
    assignedToName: request.assignedToName,
    assignedToContact: request.assignedToContact,
    assignedBy: mapUserSummary(request.assignedByUser),
    assignedAt: request.assignedAt ? request.assignedAt.toISOString() : null,
    completedBy: mapUserSummary(request.completedByUser),
    completedAt: request.completedAt ? request.completedAt.toISOString() : null,
    completionRemarks: request.completionRemarks,
    completionEvidenceUrl: request.completionEvidenceUrl,
    studentResolutionConfirmed: request.studentResolutionConfirmed,
    studentConfirmedAt: request.studentConfirmedAt
      ? request.studentConfirmedAt.toISOString()
      : null,
    studentConfirmationRemarks: request.studentConfirmationRemarks,
    reopenCount: request.reopenCount,
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
  };

  if (history !== undefined) {
    dto.history = history.map((item) => ({
      id: item.id,
      previousStatus: item.previousStatus,
      newStatus: item.newStatus,
      remarks: item.remarks,
      changedBy: mapUserSummary(item.changedByUser),
      createdAt: item.createdAt.toISOString(),
    }));
  }

  return dto;
}
