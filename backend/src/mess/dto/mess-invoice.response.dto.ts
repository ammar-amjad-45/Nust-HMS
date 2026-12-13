import { getZonedDateAndMinutes } from '../../attendance/utils/attendance-time.util';
import {
  InvoiceStatus,
  LateFineMode,
  PaymentChannel,
  ResponsibleDepartment,
} from '../../common/constants/enums';
import { MessInvoiceAdjustment } from '../entities/mess-invoice-adjustment.entity';
import { MessInvoice } from '../entities/mess-invoice.entity';
import { MessPaymentVerification } from '../entities/mess-payment-verification.entity';
import {
  EvaluatedLateFineStage,
  evaluateLateFine,
  LateFineScheduleSnapshot,
  paisasToPkr,
  pkrToPaisas,
} from '../utils/money-billing.util';

export interface MessInvoiceStudentSummaryDto {
  id: string;
  cmsId: string;
  fullName: string;
  guardianName: string;
  school: string;
  department: string;
}

export interface MessInvoiceHostelSummaryDto {
  id: string;
  name: string;
  code: string;
}

export interface MessInvoiceAdjustmentDto {
  id: string;
  amountDelta: string;
  previousTotalPayable: string;
  newTotalPayable: string;
  reason: string;
  adjustedBy: {
    id: string;
    fullName: string;
    identifier: string;
  } | null;
  createdAt: string;
}

export interface MessPaymentVerificationDto {
  responsibleDepartment: ResponsibleDepartment;
  authorizedByName: string;
  recordedBy: {
    id: string;
    fullName: string;
    identifier: string;
  } | null;
  paymentChannel: PaymentChannel;
  bankTransactionRef: string;
  amountVerified: string;
  paidAt: string;
  verifiedAt: string;
  remarks: string | null;
}

export interface MessInvoiceResponseDto {
  id: string;
  challanNumber: string;
  oneBillReference: string;
  billingMonth: string;
  issueDate: string;
  dueDate: string;
  daysInMonth: number;
  status: InvoiceStatus;
  isOverdue: boolean;
  daysOverdue: number;
  student: MessInvoiceStudentSummaryDto;
  hostel: MessInvoiceHostelSummaryDto;
  roomNumberSnapshot: string | null;
  monthlyRateSnapshot: string;
  dailyRateSnapshot: string;
  eligibleMessOffDays: number;
  messOffDeduction: string;
  refundableSecurity: string;
  baseMessAmount: string;
  adjustmentsTotal: string;
  lateFineSchedule: {
    mode: LateFineMode;
    stages: EvaluatedLateFineStage[];
  };
  applicableLateFineStage: number | null;
  lateFineApplied: string;
  currentTotalPayable: string;
  hasAttendanceDiscrepancy: boolean;
  discrepancyCount: number;
  paymentChannels: PaymentChannel[];
  partialPaymentAllowed: boolean;
  paymentVerification: MessPaymentVerificationDto | null;
  adjustmentsCount: number;
  adjustments?: MessInvoiceAdjustmentDto[];
  createdAt: string;
  updatedAt: string;
}

export interface MessInvoicesGenerationSummaryDto {
  billingMonth: string;
  hostelId: string | null;
  generatedCount: number;
  skippedCount: number;
  invoices: MessInvoiceResponseDto[];
}

export interface MyMessInvoicesOverviewDto {
  totalInvoices: number;
  unpaidCount: number;
  pendingVerificationCount: number;
  paidCount: number;
  outstandingTotalPkr: string;
  nextDueDate: string | null;
}

function normalizeScheduleSnapshot(
  raw: Record<string, unknown>,
): LateFineScheduleSnapshot {
  const mode =
    raw.mode === LateFineMode.CUMULATIVE
      ? LateFineMode.CUMULATIVE
      : LateFineMode.REPLACEMENT;
  const rawStages = Array.isArray(raw.stages) ? raw.stages : [];
  const stages = rawStages.map((s: Record<string, unknown>, idx: number) => ({
    stage: Number(s.stage ?? idx + 1),
    daysAfterDueDate: Number(s.daysAfterDueDate ?? 0),
    percentage: Number(s.percentage ?? 0),
  }));
  return { mode, stages };
}

export function formatMoney(value: string | number): string {
  return paisasToPkr(pkrToPaisas(value));
}

export function toMessInvoiceResponseDto(params: {
  invoice: MessInvoice;
  asOfDatePkt: string;
  verification?: MessPaymentVerification | null;
  adjustments?: MessInvoiceAdjustment[];
  adjustmentsCount?: number;
  includeAdjustments?: boolean;
}): MessInvoiceResponseDto {
  const {
    invoice,
    asOfDatePkt,
    verification = null,
    adjustments = [],
    adjustmentsCount,
    includeAdjustments = false,
  } = params;

  const scheduleSnapshot = normalizeScheduleSnapshot(
    invoice.lateFineScheduleSnapshot ?? {},
  );

  const isPaid = invoice.status === InvoiceStatus.PAID;
  const evalDate =
    isPaid && verification?.paidAt
      ? getZonedDateAndMinutes('Asia/Karachi', verification.paidAt).dateStr
      : asOfDatePkt;

  const evaluated = evaluateLateFine({
    dueDate: invoice.dueDate,
    asOfDatePkt: evalDate,
    baseMessAmountPkr: invoice.baseMessAmount,
    adjustmentsTotalPkr: invoice.adjustmentsTotal,
    scheduleSnapshot,
  });

  const lateFineApplied = isPaid
    ? formatMoney(invoice.lateFineApplied)
    : evaluated.lateFinePkr;

  const currentTotalPayable = isPaid
    ? formatMoney(invoice.totalPayable)
    : paisasToPkr(
        Math.max(
          0,
          pkrToPaisas(invoice.baseMessAmount) +
            pkrToPaisas(invoice.adjustmentsTotal),
        ) +
          pkrToPaisas(invoice.refundableSecurity) +
          pkrToPaisas(evaluated.lateFinePkr),
      );

  const dto: MessInvoiceResponseDto = {
    id: invoice.id,
    challanNumber: invoice.challanNumber,
    oneBillReference: invoice.oneBillReference,
    billingMonth: invoice.billingMonth,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    daysInMonth: invoice.daysInMonth,
    status: invoice.status,
    isOverdue: isPaid ? false : evaluated.isOverdue,
    daysOverdue: evaluated.daysOverdue,
    student: {
      id: invoice.student.id,
      cmsId: invoice.student.cmsId,
      fullName: invoice.student.user?.fullName ?? '',
      guardianName: invoice.student.guardianName,
      school: invoice.student.school,
      department: invoice.student.department,
    },
    hostel: {
      id: invoice.hostel.id,
      name: invoice.hostel.name,
      code: invoice.hostel.code,
    },
    roomNumberSnapshot: invoice.roomNumberSnapshot,
    monthlyRateSnapshot: formatMoney(invoice.monthlyRateSnapshot),
    dailyRateSnapshot: formatMoney(invoice.dailyRateSnapshot),
    eligibleMessOffDays: invoice.eligibleMessOffDays,
    messOffDeduction: formatMoney(invoice.messOffDeduction),
    refundableSecurity: formatMoney(invoice.refundableSecurity),
    baseMessAmount: formatMoney(invoice.baseMessAmount),
    adjustmentsTotal: formatMoney(invoice.adjustmentsTotal),
    lateFineSchedule: {
      mode: scheduleSnapshot.mode,
      stages: evaluated.stagesWithDates,
    },
    applicableLateFineStage: evaluated.applicableStage,
    lateFineApplied,
    currentTotalPayable,
    hasAttendanceDiscrepancy: invoice.hasAttendanceDiscrepancy,
    discrepancyCount: invoice.discrepancyCount,
    paymentChannels: [PaymentChannel.ASKARI_BANK, PaymentChannel.ONE_BILL],
    partialPaymentAllowed: false,
    paymentVerification: verification
      ? {
          responsibleDepartment: verification.responsibleDepartment,
          authorizedByName: verification.authorizedByName,
          recordedBy: verification.recordedByUser
            ? {
                id: verification.recordedByUser.id,
                fullName: verification.recordedByUser.fullName,
                identifier: verification.recordedByUser.identifier,
              }
            : null,
          paymentChannel: verification.paymentChannel,
          bankTransactionRef: verification.bankTransactionRef,
          amountVerified: formatMoney(verification.amountVerified),
          paidAt: verification.paidAt.toISOString(),
          verifiedAt: verification.verifiedAt.toISOString(),
          remarks: verification.remarks,
        }
      : null,
    adjustmentsCount: adjustmentsCount ?? adjustments.length,
    createdAt: invoice.createdAt.toISOString(),
    updatedAt: invoice.updatedAt.toISOString(),
  };

  if (includeAdjustments) {
    dto.adjustments = adjustments.map((adj) => ({
      id: adj.id,
      amountDelta: formatMoney(adj.amountDelta),
      previousTotalPayable: formatMoney(adj.previousTotalPayable),
      newTotalPayable: formatMoney(adj.newTotalPayable),
      reason: adj.reason,
      adjustedBy: adj.adjustedByUser
        ? {
            id: adj.adjustedByUser.id,
            fullName: adj.adjustedByUser.fullName,
            identifier: adj.adjustedByUser.identifier,
          }
        : null,
      createdAt: adj.createdAt.toISOString(),
    }));
  }

  return dto;
}
