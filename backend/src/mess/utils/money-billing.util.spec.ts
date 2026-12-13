import { LateFineMode } from '../../common/constants/enums';
import {
  addDaysToCalendarDate,
  calculateInvoiceAmounts,
  diffCalendarDays,
  evaluateLateFine,
  getDaysInCalendarMonth,
  paisasToPkr,
  pkrToPaisas,
} from './money-billing.util';

describe('money-billing.util', () => {
  it('converts between PKR strings and exact integer paisas without float drift', () => {
    expect(pkrToPaisas('20700.00')).toBe(2070000);
    expect(pkrToPaisas('0.1')).toBe(10);
    expect(pkrToPaisas('-150.25')).toBe(-15025);
    expect(paisasToPkr(2070000)).toBe('20700.00');
    expect(paisasToPkr(-15025)).toBe('-150.25');
    expect(() => pkrToPaisas('12.345')).toThrow();
  });

  it('calculates calendar days per month including leap years', () => {
    expect(getDaysInCalendarMonth('2026-12')).toBe(31);
    expect(getDaysInCalendarMonth('2024-02')).toBe(29);
    expect(getDaysInCalendarMonth('2026-02')).toBe(28);
    expect(getDaysInCalendarMonth('2026-04')).toBe(30);
  });

  it('adds and diffs calendar dates safely in UTC', () => {
    expect(addDaysToCalendarDate('2026-12-10', 1)).toBe('2026-12-11');
    expect(addDaysToCalendarDate('2026-12-30', 5)).toBe('2027-01-04');
    expect(diffCalendarDays('2026-12-15', '2026-12-10')).toBe(5);
    expect(diffCalendarDays('2026-12-09', '2026-12-10')).toBe(-1);
  });

  it('computes exact daily rate, capped mess-off deduction, and base mess bill', () => {
    // 20700 / 30 = 690.00 per day; 4 eligible days => 2760.00 deduction => 17940.00
    const res = calculateInvoiceAmounts({
      monthlyRatePkr: '20700.00',
      referenceDaysPerMonth: 30,
      eligibleMessOffDays: 4,
      refundableSecurityPkr: '5000.00',
    });

    expect(res).toEqual({
      monthlyRatePkr: '20700.00',
      dailyRatePkr: '690.00',
      messOffDeductionPkr: '2760.00',
      refundableSecurityPkr: '5000.00',
      baseMessAmountPkr: '17940.00',
      totalPayablePkr: '22940.00',
    });

    // Non-divisible monthly rate rounds daily rate to nearest paisa
    const rounded = calculateInvoiceAmounts({
      monthlyRatePkr: '20000.00',
      referenceDaysPerMonth: 30,
      eligibleMessOffDays: 3,
    });
    expect(rounded.dailyRatePkr).toBe('666.67');
    expect(rounded.messOffDeductionPkr).toBe('2000.01');
    expect(rounded.baseMessAmountPkr).toBe('17999.99');
  });

  it('evaluates REPLACEMENT vs CUMULATIVE late fines with concrete stage dates', () => {
    const stages = [
      { stage: 1, daysAfterDueDate: 1, percentage: 5 },
      { stage: 2, daysAfterDueDate: 6, percentage: 10 },
      { stage: 3, daysAfterDueDate: 11, percentage: 15 },
    ];

    // On due date: 0 fine
    const onTime = evaluateLateFine({
      dueDate: '2026-12-10',
      asOfDatePkt: '2026-12-10',
      baseMessAmountPkr: '20000.00',
      scheduleSnapshot: { mode: LateFineMode.REPLACEMENT, stages },
    });
    expect(onTime.isOverdue).toBe(false);
    expect(onTime.daysOverdue).toBe(0);
    expect(onTime.applicableStage).toBeNull();
    expect(onTime.lateFinePkr).toBe('0.00');
    expect(onTime.stagesWithDates.map((s) => s.applicableFromDate)).toEqual([
      '2026-12-11',
      '2026-12-16',
      '2026-12-21',
    ]);

    // 7 days overdue => stage 2 triggered
    const replacementStage2 = evaluateLateFine({
      dueDate: '2026-12-10',
      asOfDatePkt: '2026-12-17',
      baseMessAmountPkr: '20000.00',
      adjustmentsTotalPkr: '-1000.00',
      scheduleSnapshot: { mode: LateFineMode.REPLACEMENT, stages },
    });
    expect(replacementStage2.isOverdue).toBe(true);
    expect(replacementStage2.daysOverdue).toBe(7);
    expect(replacementStage2.applicableStage).toBe(2);
    expect(replacementStage2.effectivePercentage).toBe(10);
    // Principal = 19000.00, 10% = 1900.00
    expect(replacementStage2.lateFinePkr).toBe('1900.00');

    // Cumulative stage 2 => 5% + 10% = 15%
    const cumulativeStage2 = evaluateLateFine({
      dueDate: '2026-12-10',
      asOfDatePkt: '2026-12-17',
      baseMessAmountPkr: '20000.00',
      adjustmentsTotalPkr: '-1000.00',
      scheduleSnapshot: { mode: LateFineMode.CUMULATIVE, stages },
    });
    expect(cumulativeStage2.applicableStage).toBe(2);
    expect(cumulativeStage2.effectivePercentage).toBe(15);
    expect(cumulativeStage2.lateFinePkr).toBe('2850.00');
  });
});
