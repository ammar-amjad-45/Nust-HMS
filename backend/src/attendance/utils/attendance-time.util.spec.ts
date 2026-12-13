import {
  countDerivedUnrecordedPastDays,
  getZonedDateAndMinutes,
  isFutureDate,
  isValidCalendarDate,
  isWithinAttendanceWindow,
} from './attendance-time.util';

describe('attendance-time.util', () => {
  it('resolves local date and minutes in Asia/Karachi (UTC+5)', () => {
    // 2026-12-13T17:45:00Z === 2026-12-13 22:45 PKT
    const utcDate = new Date('2026-12-13T17:45:00.000Z');
    const info = getZonedDateAndMinutes('Asia/Karachi', utcDate);

    expect(info).toEqual({
      dateStr: '2026-12-13',
      year: 2026,
      month: 12,
      day: 13,
      minutesSinceMidnight: 22 * 60 + 45,
    });

    // 2026-12-13T19:15:00Z === 2026-12-14 00:15 PKT (next day in PKT)
    const nextDayPkt = new Date('2026-12-13T19:15:00.000Z');
    const nextInfo = getZonedDateAndMinutes('Asia/Karachi', nextDayPkt);
    expect(nextInfo.dateStr).toBe('2026-12-14');
    expect(nextInfo.minutesSinceMidnight).toBe(15);
  });

  it('evaluates standard same-day windows inclusively', () => {
    expect(isWithinAttendanceWindow(22 * 60 + 30, '22:30', '23:30')).toBe(true);
    expect(isWithinAttendanceWindow(23 * 60 + 0, '22:30', '23:30')).toBe(true);
    expect(isWithinAttendanceWindow(23 * 60 + 30, '22:30', '23:30')).toBe(true);
    expect(isWithinAttendanceWindow(22 * 60 + 29, '22:30', '23:30')).toBe(
      false,
    );
    expect(isWithinAttendanceWindow(23 * 60 + 31, '22:30', '23:30')).toBe(
      false,
    );
  });

  it('evaluates overnight wrap-around windows correctly', () => {
    expect(isWithinAttendanceWindow(23 * 60 + 30, '23:30', '00:30')).toBe(true);
    expect(isWithinAttendanceWindow(23 * 60 + 59, '23:30', '00:30')).toBe(true);
    expect(isWithinAttendanceWindow(0, '23:30', '00:30')).toBe(true);
    expect(isWithinAttendanceWindow(30, '23:30', '00:30')).toBe(true);
    expect(isWithinAttendanceWindow(31, '23:30', '00:30')).toBe(false);
    expect(isWithinAttendanceWindow(23 * 60 + 29, '23:30', '00:30')).toBe(
      false,
    );
  });

  it('validates calendar dates and future date checks', () => {
    expect(isValidCalendarDate('2026-12-13')).toBe(true);
    expect(isValidCalendarDate('2026-02-30')).toBe(false);

    const now = new Date('2026-12-13T17:45:00.000Z'); // 2026-12-13 in PKT
    expect(isFutureDate('2026-12-13', 'Asia/Karachi', now)).toBe(false);
    expect(isFutureDate('2026-12-14', 'Asia/Karachi', now)).toBe(true);
  });

  it('counts derived unrecorded past days after joiningDate up to yesterday', () => {
    const count = countDerivedUnrecordedPastDays({
      year: 2026,
      month: 12,
      todayDateStr: '2026-12-06',
      joiningDate: '2026-12-02',
      recordedDates: new Set(['2026-12-02', '2026-12-04']),
    });
    // Eligible past dates: Dec 2..5 (Dec 6 is today -> excluded). Dec 2 & 4 recorded -> Dec 3 & 5 unrecorded = 2
    expect(count).toBe(2);
  });
});
