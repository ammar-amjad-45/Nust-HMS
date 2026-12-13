import {
  ClearanceStageStatus,
  ClearanceStatus,
  ResidencyStatus,
  SemesterFreezeStatus,
} from '../../common/constants/enums';
import { paisasToPkr, pkrToPaisas } from '../../mess/utils/money-billing.util';
import { ClearanceRequest } from '../entities/clearance-request.entity';
import { SemesterFreezeRequest } from '../entities/semester-freeze-request.entity';

export interface ClearanceUserSummaryDto {
  id: string;
  fullName: string;
  identifier: string;
}

export interface SemesterFreezeResponseDto {
  id: string;
  referenceCode: string;
  student: {
    id: string;
    cmsId: string;
    fullName: string;
    residencyStatus: ResidencyStatus;
  };
  hostel: {
    id: string;
    name: string;
    code: string;
  };
  leavingDate: string;
  expectedRejoinDate: string;
  reason: string;
  supportingDocumentUrl: string | null;
  status: SemesterFreezeStatus;
  managerReview: {
    reviewedBy: ClearanceUserSummaryDto | null;
    reviewedAt: string | null;
    remarks: string | null;
  };
  finalDecision: {
    responsibleDepartment: 'DD_HOSTELS';
    decidedBy: ClearanceUserSummaryDto | null;
    decidedAt: string | null;
    authorizedByName: string | null;
    remarks: string | null;
  };
  createdAt: string;
  updatedAt: string;
}

export interface UnpaidMessSummaryDto {
  unpaidInvoicesCount: number;
  unpaidTotalPkr: string;
}

export interface ClearanceRequestResponseDto {
  id: string;
  referenceCode: string;
  student: {
    id: string;
    cmsId: string;
    fullName: string;
    residencyStatus: ResidencyStatus;
  };
  hostel: {
    id: string;
    name: string;
    code: string;
  };
  plannedCheckoutDate: string;
  reason: string;
  status: ClearanceStatus;
  liveUnpaidMessSummary?: UnpaidMessSummaryDto;
  hostelStage: {
    stageStatus: ClearanceStageStatus;
    roomConditionOk: boolean | null;
    inventoryCheckedOk: boolean | null;
    keysAndCardReturned: boolean | null;
    damageChargesPkr: string;
    verifiedBy: ClearanceUserSummaryDto | null;
    verifiedAt: string | null;
    remarks: string | null;
  };
  messStage: {
    responsibleDepartment: 'MESS_DEPARTMENT';
    stageStatus: ClearanceStageStatus;
    unpaidMessDuesSnapshot: string;
    authorizedByName: string | null;
    verifiedBy: ClearanceUserSummaryDto | null;
    verifiedAt: string | null;
    remarks: string | null;
  };
  feeStage: {
    responsibleDepartment: 'ACCOUNTS_DEPARTMENT';
    stageStatus: ClearanceStageStatus;
    securityRefundAmountPkr: string;
    authorizedByName: string | null;
    verifiedBy: ClearanceUserSummaryDto | null;
    verifiedAt: string | null;
    remarks: string | null;
  };
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function mapUserSummary(
  user: { id: string; fullName: string; identifier: string } | null | undefined,
): ClearanceUserSummaryDto | null {
  if (!user) {
    return null;
  }
  return {
    id: user.id,
    fullName: user.fullName,
    identifier: user.identifier,
  };
}

function fmtMoney(val: string | number | null | undefined): string {
  return paisasToPkr(pkrToPaisas(val ?? '0.00'));
}

export function toSemesterFreezeResponseDto(
  req: SemesterFreezeRequest,
): SemesterFreezeResponseDto {
  return {
    id: req.id,
    referenceCode: req.referenceCode,
    student: {
      id: req.student.id,
      cmsId: req.student.cmsId,
      fullName: req.student.user?.fullName ?? '',
      residencyStatus: req.student.residencyStatus,
    },
    hostel: {
      id: req.hostel.id,
      name: req.hostel.name,
      code: req.hostel.code,
    },
    leavingDate: req.leavingDate,
    expectedRejoinDate: req.expectedRejoinDate,
    reason: req.reason,
    supportingDocumentUrl: req.supportingDocumentUrl,
    status: req.status,
    managerReview: {
      reviewedBy: mapUserSummary(req.managerReviewedByUser),
      reviewedAt: req.managerReviewedAt
        ? req.managerReviewedAt.toISOString()
        : null,
      remarks: req.managerRemarks,
    },
    finalDecision: {
      responsibleDepartment: 'DD_HOSTELS',
      decidedBy: mapUserSummary(req.finalDecidedByUser),
      decidedAt: req.finalDecidedAt ? req.finalDecidedAt.toISOString() : null,
      authorizedByName: req.finalAuthorizedByName,
      remarks: req.finalRemarks,
    },
    createdAt: req.createdAt.toISOString(),
    updatedAt: req.updatedAt.toISOString(),
  };
}

export function toClearanceRequestResponseDto(
  req: ClearanceRequest,
  liveUnpaidMessSummary?: UnpaidMessSummaryDto,
): ClearanceRequestResponseDto {
  const dto: ClearanceRequestResponseDto = {
    id: req.id,
    referenceCode: req.referenceCode,
    student: {
      id: req.student.id,
      cmsId: req.student.cmsId,
      fullName: req.student.user?.fullName ?? '',
      residencyStatus: req.student.residencyStatus,
    },
    hostel: {
      id: req.hostel.id,
      name: req.hostel.name,
      code: req.hostel.code,
    },
    plannedCheckoutDate: req.plannedCheckoutDate,
    reason: req.reason,
    status: req.status,
    hostelStage: {
      stageStatus: req.hostelStageStatus,
      roomConditionOk: req.roomConditionOk,
      inventoryCheckedOk: req.inventoryCheckedOk,
      keysAndCardReturned: req.keysAndCardReturned,
      damageChargesPkr: fmtMoney(req.damageChargesPkr),
      verifiedBy: mapUserSummary(req.hostelVerifiedByUser),
      verifiedAt: req.hostelVerifiedAt
        ? req.hostelVerifiedAt.toISOString()
        : null,
      remarks: req.hostelRemarks,
    },
    messStage: {
      responsibleDepartment: 'MESS_DEPARTMENT',
      stageStatus: req.messStageStatus,
      unpaidMessDuesSnapshot: fmtMoney(req.unpaidMessDuesSnapshot),
      authorizedByName: req.messAuthorizedByName,
      verifiedBy: mapUserSummary(req.messVerifiedByUser),
      verifiedAt: req.messVerifiedAt ? req.messVerifiedAt.toISOString() : null,
      remarks: req.messRemarks,
    },
    feeStage: {
      responsibleDepartment: 'ACCOUNTS_DEPARTMENT',
      stageStatus: req.feeStageStatus,
      securityRefundAmountPkr: fmtMoney(req.securityRefundAmountPkr),
      authorizedByName: req.feeAuthorizedByName,
      verifiedBy: mapUserSummary(req.feeVerifiedByUser),
      verifiedAt: req.feeVerifiedAt ? req.feeVerifiedAt.toISOString() : null,
      remarks: req.feeRemarks,
    },
    completedAt: req.completedAt ? req.completedAt.toISOString() : null,
    createdAt: req.createdAt.toISOString(),
    updatedAt: req.updatedAt.toISOString(),
  };

  if (liveUnpaidMessSummary !== undefined) {
    dto.liveUnpaidMessSummary = liveUnpaidMessSummary;
  }

  return dto;
}
