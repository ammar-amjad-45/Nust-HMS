import { LateFineMode } from '../../common/constants/enums';

export interface LateFineStagePolicy {
  stage: number;
  daysAfterDueDate: number;
  percentage: number;
}

export interface LateFineScheduleSnapshot {
  mode: LateFineMode;
  stages: LateFineStagePolicy[];
}

export interface EvaluatedLateFineStage extends LateFineStagePolicy {
  applicableFromDate: string;
}

export interface InvoiceAmountsInput {
  monthlyRatePkr: string;
  referenceDaysPerMonth: number;
  eligibleMessOffDays: number;
  refundableSecurityPkr?: string;
}

export interface InvoiceAmountsResult {
  monthlyRatePkr: string;
  dailyRatePkr: string;
  messOffDeductionPkr: string;
  refundableSecurityPkr: string;
  baseMessAmountPkr: string;
  totalPayablePkr: string;
}

export interface EvaluateLateFineInput {
  dueDate: string;
  asOfDatePkt: string;
  baseMessAmountPkr: string;
  adjustmentsTotalPkr?: string;
  scheduleSnapshot: LateFineScheduleSnapshot;
}

export interface EvaluateLateFineResult {
  daysOverdue: number;
  isOverdue: boolean;
  applicableStage: number | null;
  effectivePercentage: number;
  lateFinePkr: string;
  stagesWithDates: EvaluatedLateFineStage[];
}

const PKR_MONEY_REGEX = /^-?\d+(?:\.\d{1,2})?$/;

export function pkrToPaisas(value: string | number): number {
  const normalized =
    typeof value === 'number' ? value.toFixed(2) : String(value).trim();
  if (!PKR_MONEY_REGEX.test(normalized)) {
    throw new Error(`Invalid PKR monetary value: "${value}"`);
  }

  const isNegative = normalized.startsWith('-');
  const unsigned = isNegative ? normalized.slice(1) : normalized;
  const [wholePart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = (fracPart + '00').slice(0, 2);
  const paisas = Number(wholePart) * 100 + Number(paddedFrac);

  if (!Number.isSafeInteger(paisas)) {
    throw new Error(`Monetary value exceeds safe integer range: "${value}"`);
  }

  return isNegative ? -paisas : paisas;
}

export function paisasToPkr(paisas: number): string {
  if (!Number.isSafeInteger(paisas)) {
    throw new Error(`Invalid integer paisa value: ${paisas}`);
  }
  const sign = paisas < 0 ? '-' : '';
  const abs = Math.abs(paisas);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

export function getDaysInCalendarMonth(billingMonth: string): number {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(billingMonth);
  if (!match) {
    throw new Error(`Invalid billingMonth "${billingMonth}". Expected YYYY-MM`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDaysToCalendarDate(dateStr: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid calendar date "${dateStr}". Expected YYYY-MM-DD`);
  }
  const utcMs = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]) + days,
  );
  const d = new Date(utcMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function diffCalendarDays(laterDate: string, earlierDate: string): number {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(laterDate);
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(earlierDate);
  if (!m1 || !m2) {
    throw new Error(
      `Invalid calendar dates for diff: "${laterDate}", "${earlierDate}"`,
    );
  }
  const utc1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const utc2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.round((utc1 - utc2) / 86_400_000);
}

export function calculateInvoiceAmounts(
  input: InvoiceAmountsInput,
): InvoiceAmountsResult {
  if (
    !Number.isInteger(input.referenceDaysPerMonth) ||
    input.referenceDaysPerMonth <= 0
  ) {
    throw new Error('referenceDaysPerMonth must be a positive integer');
  }
  if (
    !Number.isInteger(input.eligibleMessOffDays) ||
    input.eligibleMessOffDays < 0
  ) {
    throw new Error('eligibleMessOffDays must be a non-negative integer');
  }

  const monthlyRatePaisas = pkrToPaisas(input.monthlyRatePkr);
  const refundableSecurityPaisas = pkrToPaisas(
    input.refundableSecurityPkr ?? '0.00',
  );
  if (monthlyRatePaisas < 0 || refundableSecurityPaisas < 0) {
    throw new Error('Monthly rate and refundable security cannot be negative');
  }

  const dailyRatePaisas = Math.round(
    monthlyRatePaisas / input.referenceDaysPerMonth,
  );
  const messOffDeductionPaisas = Math.min(
    monthlyRatePaisas,
    dailyRatePaisas * input.eligibleMessOffDays,
  );
  const baseMessAmountPaisas = Math.max(
    0,
    monthlyRatePaisas - messOffDeductionPaisas,
  );
  const totalPayablePaisas = baseMessAmountPaisas + refundableSecurityPaisas;

  return {
    monthlyRatePkr: paisasToPkr(monthlyRatePaisas),
    dailyRatePkr: paisasToPkr(dailyRatePaisas),
    messOffDeductionPkr: paisasToPkr(messOffDeductionPaisas),
    refundableSecurityPkr: paisasToPkr(refundableSecurityPaisas),
    baseMessAmountPkr: paisasToPkr(baseMessAmountPaisas),
    totalPayablePkr: paisasToPkr(totalPayablePaisas),
  };
}

export function evaluateLateFine(
  input: EvaluateLateFineInput,
): EvaluateLateFineResult {
  const daysOverdue = Math.max(
    0,
    diffCalendarDays(input.asOfDatePkt, input.dueDate),
  );
  const sortedStages = [...(input.scheduleSnapshot.stages ?? [])].sort(
    (a, b) => a.daysAfterDueDate - b.daysAfterDueDate || a.stage - b.stage,
  );

  const stagesWithDates: EvaluatedLateFineStage[] = sortedStages.map((s) => ({
    stage: s.stage,
    daysAfterDueDate: s.daysAfterDueDate,
    percentage: s.percentage,
    applicableFromDate: addDaysToCalendarDate(input.dueDate, s.daysAfterDueDate),
  }));

  const triggeredStages = sortedStages.filter(
    (s) => daysOverdue > 0 && daysOverdue >= s.daysAfterDueDate,
  );

  let applicableStage: number | null = null;
  let effectivePercentage = 0;

  if (triggeredStages.length > 0) {
    const highest = triggeredStages[triggeredStages.length - 1];
    applicableStage = highest.stage;
    if (input.scheduleSnapshot.mode === LateFineMode.CUMULATIVE) {
      effectivePercentage = triggeredStages.reduce(
        (sum, s) => sum + s.percentage,
        0,
      );
    } else {
      effectivePercentage = highest.percentage;
    }
  }

  const baseMessPaisas = pkrToPaisas(input.baseMessAmountPkr);
  const adjustmentsPaisas = pkrToPaisas(input.adjustmentsTotalPkr ?? '0.00');
  const principalPaisas = Math.max(0, baseMessPaisas + adjustmentsPaisas);
  const lateFinePaisas = Math.round(
    (principalPaisas * effectivePercentage) / 100,
  );

  return {
    daysOverdue,
    isOverdue: daysOverdue > 0,
    applicableStage,
    effectivePercentage,
    lateFinePkr: paisasToPkr(lateFinePaisas),
    stagesWithDates,
  };
}
