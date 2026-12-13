export interface ZonedDateTimeInfo {
  dateStr: string;
  year: number;
  month: number;
  day: number;
  minutesSinceMidnight: number;
}

export function getZonedDateAndMinutes(
  timezone = 'Asia/Karachi',
  now: Date = new Date(),
): ZonedDateTimeInfo {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(now);
  const getPart = (type: Intl.DateTimeFormatPartTypes): number => {
    const val = parts.find((p) => p.type === type)?.value;
    return Number(val ?? '0');
  };

  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const hour = getPart('hour') % 24;
  const minute = getPart('minute');

  const pad = (n: number) => String(n).padStart(2, '0');

  return {
    dateStr: `${year}-${pad(month)}-${pad(day)}`,
    year,
    month,
    day,
    minutesSinceMidnight: hour * 60 + minute,
  };
}

export function parseTimeToMinutes(hhmm: string): number {
  const [hoursStr, minutesStr] = hhmm.split(':');
  return Number(hoursStr) * 60 + Number(minutesStr);
}

export function isWithinAttendanceWindow(
  nowMinutes: number,
  windowStartTime: string,
  windowEndTime: string,
): boolean {
  const startMinutes = parseTimeToMinutes(windowStartTime);
  const endMinutes = parseTimeToMinutes(windowEndTime);

  if (startMinutes <= endMinutes) {
    return nowMinutes >= startMinutes && nowMinutes <= endMinutes;
  }

  // Overnight wrap-around window (e.g., 23:30 - 00:30)
  return nowMinutes >= startMinutes || nowMinutes <= endMinutes;
}

export function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() + 1 === m &&
    dt.getUTCDate() === d
  );
}

export function isFutureDate(
  dateStr: string,
  timezone = 'Asia/Karachi',
  now: Date = new Date(),
): boolean {
  const { dateStr: todayDateStr } = getZonedDateAndMinutes(timezone, now);
  return dateStr > todayDateStr;
}

export function countDerivedUnrecordedPastDays(params: {
  year: number;
  month: number;
  todayDateStr: string;
  joiningDate: string | null;
  recordedDates: Set<string>;
}): number {
  const { year, month, todayDateStr, joiningDate, recordedDates } = params;
  if (!joiningDate) {
    return 0;
  }

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  let count = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${pad(month)}-${pad(day)}`;
    if (dateStr >= todayDateStr) {
      break;
    }
    if (dateStr < joiningDate) {
      continue;
    }
    if (!recordedDates.has(dateStr)) {
      count += 1;
    }
  }

  return count;
}
