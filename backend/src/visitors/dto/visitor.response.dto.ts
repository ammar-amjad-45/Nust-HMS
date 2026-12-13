import { VisitorRequestStatus } from '../../common/constants/enums';
import { VisitorRequest } from '../entities/visitor-request.entity';

export interface VisitorRequestResponseDto {
  id: string;
  referenceCode: string;
  entryScope: 'NUST_CAMPUS_ONLY';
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
  visitorName: string;
  visitorCnic: string;
  visitorPhone: string;
  relationship: string;
  visitDate: string;
  expectedArrivalTime: string;
  purpose: string;
  status: VisitorRequestStatus;
  decidedBy: {
    id: string;
    fullName: string;
    identifier: string;
  } | null;
  decidedAt: string | null;
  managerRemarks: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toVisitorRequestResponseDto(
  req: VisitorRequest,
): VisitorRequestResponseDto {
  return {
    id: req.id,
    referenceCode: req.referenceCode,
    entryScope: 'NUST_CAMPUS_ONLY',
    student: {
      id: req.student.id,
      cmsId: req.student.cmsId,
      fullName: req.student.user?.fullName ?? '',
    },
    hostel: {
      id: req.hostel.id,
      name: req.hostel.name,
      code: req.hostel.code,
    },
    visitorName: req.visitorName,
    visitorCnic: req.visitorCnic,
    visitorPhone: req.visitorPhone,
    relationship: req.relationship,
    visitDate: req.visitDate,
    expectedArrivalTime: req.expectedArrivalTime,
    purpose: req.purpose,
    status: req.status,
    decidedBy: req.decidedByUser
      ? {
          id: req.decidedByUser.id,
          fullName: req.decidedByUser.fullName,
          identifier: req.decidedByUser.identifier,
        }
      : null,
    decidedAt: req.decidedAt ? req.decidedAt.toISOString() : null,
    managerRemarks: req.managerRemarks,
    createdAt: req.createdAt.toISOString(),
    updatedAt: req.updatedAt.toISOString(),
  };
}
