import {
  ProfileCorrectionCategory,
  ProfileCorrectionStatus,
} from '../../common/constants/enums';
import { ProfileCorrectionRequest } from '../entities/profile-correction-request.entity';

export interface ProfileCorrectionResponseDto {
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
  } | null;
  fieldKey: string;
  fieldLabel: string;
  fieldCategory: ProfileCorrectionCategory;
  currentValue: string | null;
  requestedValue: string;
  requestedChanges: Record<string, unknown>;
  reason: string;
  attachmentUrls: string[];
  status: ProfileCorrectionStatus;
  reviewedBy: {
    id: string;
    fullName: string;
    identifier: string;
  } | null;
  reviewRemarks: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toProfileCorrectionResponseDto(
  req: ProfileCorrectionRequest,
): ProfileCorrectionResponseDto {
  return {
    id: req.id,
    referenceCode: req.referenceCode,
    student: {
      id: req.student.id,
      cmsId: req.student.cmsId,
      fullName: req.student.user?.fullName ?? '',
    },
    hostel: req.hostel
      ? {
          id: req.hostel.id,
          name: req.hostel.name,
          code: req.hostel.code,
        }
      : null,
    fieldKey: req.fieldKey,
    fieldLabel: req.fieldLabel,
    fieldCategory: req.fieldCategory,
    currentValue: req.currentValue ?? null,
    requestedValue: req.requestedValue,
    requestedChanges: req.requestedChanges ?? {},
    reason: req.reason,
    attachmentUrls: Array.isArray(req.attachmentUrls) ? req.attachmentUrls : [],
    status: req.status,
    reviewedBy: req.reviewedByUser
      ? {
          id: req.reviewedByUser.id,
          fullName: req.reviewedByUser.fullName,
          identifier: req.reviewedByUser.identifier,
        }
      : null,
    reviewRemarks: req.reviewRemarks ?? null,
    reviewedAt: req.reviewedAt ? req.reviewedAt.toISOString() : null,
    createdAt: req.createdAt.toISOString(),
    updatedAt: req.updatedAt.toISOString(),
  };
}
