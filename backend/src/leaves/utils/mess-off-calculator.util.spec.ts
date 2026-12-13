import {
  applyMonthlyMessOffCap,
  getEligibleMessOffDates,
  groupMessOffDatesByMonth,
} from './mess-off-calculator.util';

describe('mess-off-calculator.util', () => {
  it('excludes departure and return dates (Dec 15 -> Dec 20 yields 4 complete days)', () => {
    const dep = new Date('2026-12-15T10:00:00+05:00');
    const ret = new Date('2026-12-20T18:00:00+05:00');

    const dates = getEligibleMessOffDates(dep, ret, 'Asia/Karachi');
    expect(dates).toEqual([
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
    ]);
    expect(dates).toHaveLength(4);
  });

  it('returns empty array for same-day or next-day return', () => {
    const dep = new Date('2026-12-15T09:00:00+05:00');
    const sameDayRet = new Date('2026-12-15T20:00:00+05:00');
    const nextDayRet = new Date('2026-12-16T12:00:00+05:00');

    expect(getEligibleMessOffDates(dep, sameDayRet, 'Asia/Karachi')).toEqual(
      [],
    );
    expect(getEligibleMessOffDates(dep, nextDayRet, 'Asia/Karachi')).toEqual(
      [],
    );
  });

  it('evaluates dates in Asia/Karachi rather than UTC (late-night PKT timestamps)', () => {
    // 2026-12-15T20:00:00Z is 2026-12-16 01:00 PKT
    // 2026-12-18T19:30:00Z is 2026-12-19 00:30 PKT
    const dep = new Date('2026-12-15T20:00:00.000Z');
    const ret = new Date('2026-12-18T19:30:00.000Z');

    // Complete days strictly between 2026-12-16 and 2026-12-19 PKT -> Dec 17, Dec 18
    expect(getEligibleMessOffDates(dep, ret, 'Asia/Karachi')).toEqual([
      '2026-12-17',
      '2026-12-18',
    ]);
  });

  it('splits eligible mess-off dates across calendar months (Dec 28 -> Jan 4)', () => {
    const dep = new Date('2026-12-28T10:00:00+05:00');
    const ret = new Date('2027-01-04T18:00:00+05:00');

    const dates = getEligibleMessOffDates(dep, ret, 'Asia/Karachi');
    expect(dates).toEqual([
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);

    const grouped = groupMessOffDatesByMonth(dates);
    expect(grouped).toEqual({
      '2026-12': 3,
      '2027-01': 3,
    });
  });

  it('applies the 12-day cumulative monthly cap accurately per month', () => {
    const breakdown = applyMonthlyMessOffCap(
      { '2026-12': 6, '2027-01': 5 },
      { '2026-12': 9, '2027-01': 0 },
      12,
    );

    expect(breakdown).toEqual([
      {
        month: '2026-12',
        rawDays: 6,
        previouslyUsedDays: 9,
        cappedEligibleDays: 3,
        remainingMonthlyAllowance: 0,
      },
      {
        month: '2027-01',
        rawDays: 5,
        previouslyUsedDays: 0,
        cappedEligibleDays: 5,
        remainingMonthlyAllowance: 7,
      },
    ]);

    const alreadyMaxed = applyMonthlyMessOffCap(
      { '2026-12': 4 },
      { '2026-12': 14 },
      12,
    );
    expect(alreadyMaxed[0]).toEqual({
      month: '2026-12',
      rawDays: 4,
      previouslyUsedDays: 14,
      cappedEligibleDays: 0,
      remainingMonthlyAllowance: 0,
    });
  });
});
