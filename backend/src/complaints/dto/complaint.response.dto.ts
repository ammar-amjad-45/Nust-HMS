import {
  ComplaintCategory,
  ComplaintStatus,
} from '../../common/constants/enums';
import { Complaint } from '../entities/complaint.entity';

export interface ComplaintResponseDto {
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
  category: ComplaintCategory;
  isConfidentialAgainstManager: boolean;
  subject: string;
  description: string;
  attachmentUrls: string[];
  status: ComplaintStatus;
  handledBy: {
    id: string;
    fullName: string;
    identifier: string;
  } | null;
  handledAt: string | null;
  resolutionRemarks: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toComplaintResponseDto(
  complaint: Complaint,
): ComplaintResponseDto {
  return {
    id: complaint.id,
    referenceCode: complaint.referenceCode,
    student: {
      id: complaint.student.id,
      cmsId: complaint.student.cmsId,
      fullName: complaint.student.user?.fullName ?? '',
    },
    hostel: {
      id: complaint.hostel.id,
      name: complaint.hostel.name,
      code: complaint.hostel.code,
    },
    category: complaint.category,
    isConfidentialAgainstManager: complaint.isConfidentialAgainstManager,
    subject: complaint.subject,
    description: complaint.description,
    attachmentUrls: Array.isArray(complaint.attachmentUrls)
      ? complaint.attachmentUrls
      : [],
    status: complaint.status,
    handledBy: complaint.handledByUser
      ? {
          id: complaint.handledByUser.id,
          fullName: complaint.handledByUser.fullName,
          identifier: complaint.handledByUser.identifier,
        }
      : null,
    handledAt: complaint.handledAt ? complaint.handledAt.toISOString() : null,
    resolutionRemarks: complaint.resolutionRemarks,
    createdAt: complaint.createdAt.toISOString(),
    updatedAt: complaint.updatedAt.toISOString(),
  };
}
