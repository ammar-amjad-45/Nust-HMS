import {
  LeaveCancellationStatus,
  LeaveExtensionStatus,
  LeaveReturnStatus,
  LeaveStatus,
  StaffTitle,
} from '../../common/constants/enums';
import { LeaveExtension } from '../entities/leave-extension.entity';
import { LeaveRequest } from '../entities/leave-request.entity';
import { MonthlyMessOffCapResult } from '../utils/mess-off-calculator.util';

export interface LeaveActorSummaryDto {
  id: string;
  fullName: string;
  staffTitle: StaffTitle | null;
}

export interface LeaveExtensionResponseDto {
  id: string;
  previousExpectedReturnAt: string;
  requestedReturnAt: string;
  reason: string;
  status: LeaveExtensionStatus;
  decidedBy: LeaveActorSummaryDto | null;
  decidedAt: string | null;
  managerRemarks: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeaveMessOffSummaryDto {
  eligibleDates: string[];
  rawDays: number;
  monthlyBreakdown: MonthlyMessOffCapResult[];
  totalCappedEligibleDays: number;
}

export interface LeaveRequestResponseDto {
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
  departureAt: string;
  expectedReturnAt: string;
  actualReturnAt: string | null;
  destination: string;
  reason: string;
  supportingDocumentUrl: string | null;
  status: LeaveStatus;
  returnStatus: LeaveReturnStatus;
  isOverdue: boolean;
  decidedBy: LeaveActorSummaryDto | null;
  decidedAt: string | null;
  managerRemarks: string | null;
  cancellationStatus: LeaveCancellationStatus;
  cancellationReason: string | null;
  cancellationRequestedAt: string | null;
  cancellationDecidedBy: LeaveActorSummaryDto | null;
  cancellationDecidedAt: string | null;
  cancellationDecisionRemarks: string | null;
  returnRecordedBy: LeaveActorSummaryDto | null;
  returnRecordedAt: string | null;
  returnRemarks: string | null;
  messOffSummary: LeaveMessOffSummaryDto;
  hasAttendanceDiscrepancy: boolean;
  attendanceDiscrepancyDates: string[];
  extensions: LeaveExtensionResponseDto[];
  createdAt: string;
  updatedAt: string;
}

function mapActor(
  user:
    | { id: string; fullName: string; staffTitle?: StaffTitle | null }
    | null
    | undefined,
): LeaveActorSummaryDto | null {
  if (!user) return null;
  return {
    id: user.id,
    fullName: user.fullName,
    staffTitle: user.staffTitle ?? null,
  };
}

export function toLeaveExtensionResponseDto(
  ext: LeaveExtension,
): LeaveExtensionResponseDto {
  return {
    id: ext.id,
    previousExpectedReturnAt: ext.previousExpectedReturnAt.toISOString(),
    requestedReturnAt: ext.requestedReturnAt.toISOString(),
    reason: ext.reason,
    status: ext.status,
    decidedBy: mapActor(ext.decidedByUser),
    decidedAt: ext.decidedAt ? ext.decidedAt.toISOString() : null,
    managerRemarks: ext.managerRemarks ?? null,
    createdAt: ext.createdAt.toISOString(),
    updatedAt: ext.updatedAt.toISOString(),
  };
}

export function toLeaveRequestResponseDto(params: {
  leave: LeaveRequest;
  messOffSummary: LeaveMessOffSummaryDto;
  attendanceDiscrepancyDates: string[];
  now?: Date;
}): LeaveRequestResponseDto {
  const { leave, messOffSummary, attendanceDiscrepancyDates } = params;
  const now = params.now ?? new Date();

  const isOverdue =
    leave.status === LeaveStatus.APPROVED &&
    leave.returnStatus === LeaveReturnStatus.AWAITING_RETURN &&
    now.getTime() > leave.expectedReturnAt.getTime();

  const orderedExtensions = [...(leave.extensions ?? [])]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map(toLeaveExtensionResponseDto);

  return {
    id: leave.id,
    referenceCode: leave.referenceCode,
    student: {
      id: leave.student?.id ?? leave.studentId,
      cmsId: leave.student?.cmsId ?? '',
      fullName: leave.student?.user?.fullName ?? '',
    },
    hostel: {
      id: leave.hostel?.id ?? leave.hostelId,
      name: leave.hostel?.name ?? '',
      code: leave.hostel?.code ?? '',
    },
    departureAt: leave.departureAt.toISOString(),
    expectedReturnAt: leave.expectedReturnAt.toISOString(),
    actualReturnAt: leave.actualReturnAt
      ? leave.actualReturnAt.toISOString()
      : null,
    destination: leave.destination,
    reason: leave.reason,
    supportingDocumentUrl: leave.supportingDocumentUrl ?? null,
    status: leave.status,
    returnStatus: leave.returnStatus,
    isOverdue,
    decidedBy: mapActor(leave.decidedByUser),
    decidedAt: leave.decidedAt ? leave.decidedAt.toISOString() : null,
    managerRemarks: leave.managerRemarks ?? null,
    cancellationStatus: leave.cancellationStatus,
    cancellationReason: leave.cancellationReason ?? null,
    cancellationRequestedAt: leave.cancellationRequestedAt
      ? leave.cancellationRequestedAt.toISOString()
      : null,
    cancellationDecidedBy: mapActor(leave.cancellationDecidedByUser),
    cancellationDecidedAt: leave.cancellationDecidedAt
      ? leave.cancellationDecidedAt.toISOString()
      : null,
    cancellationDecisionRemarks: leave.cancellationDecisionRemarks ?? null,
    returnRecordedBy: mapActor(leave.returnRecordedByUser),
    returnRecordedAt: leave.returnRecordedAt
      ? leave.returnRecordedAt.toISOString()
      : null,
    returnRemarks: leave.returnRemarks ?? null,
    messOffSummary,
    hasAttendanceDiscrepancy: attendanceDiscrepancyDates.length > 0,
    attendanceDiscrepancyDates,
    extensions: orderedExtensions,
    createdAt: leave.createdAt.toISOString(),
    updatedAt: leave.updatedAt.toISOString(),
  };
}
