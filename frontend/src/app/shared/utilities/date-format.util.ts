/**
 * Pure date and time formatting utilities using Pakistan Standard Time (Asia/Karachi, PKT).
 * Never relies on hardcoded prototype dates or fabricated operational clocks.
 */

const PKT_TIME_ZONE = 'Asia/Karachi';

export function formatDisplayDate(
  isoDate: string | null | undefined,
  options: { weekday?: boolean; year?: boolean } = {},
): string {
  if (!isoDate) {
    return 'Not available';
  }
  const parsed = parseIsoDate(isoDate);
  if (!parsed) {
    return isoDate;
  }
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: PKT_TIME_ZONE,
    weekday: options.weekday ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
    year: options.year === false ? undefined : 'numeric',
  }).format(parsed);
}

export function formatDisplayDateTime(isoDateTime: string | null | undefined): string {
  if (!isoDateTime) {
    return 'Not available';
  }
  const parsed = new Date(isoDateTime);
  if (Number.isNaN(parsed.getTime())) {
    return isoDateTime;
  }
  const datePart = new Intl.DateTimeFormat('en-GB', {
    timeZone: PKT_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
  const timePart = new Intl.DateTimeFormat('en-US', {
    timeZone: PKT_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(parsed);
  return `${datePart}, ${timePart} PKT`;
}

export function formatDisplayTimePkt(isoDateTime: string | null | undefined): string {
  if (!isoDateTime) {
    return 'Not available';
  }
  const parsed = new Date(isoDateTime);
  if (Number.isNaN(parsed.getTime())) {
    return isoDateTime;
  }
  return `${new Intl.DateTimeFormat('en-US', {
    timeZone: PKT_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(parsed)} PKT`;
}

export function formatMonthLabel(period: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) {
    return period;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = new Date(Date.UTC(year, month - 1, 15));
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function getTodayPktIso(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: PKT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

export function getCurrentPeriodPkt(): string {
  return getTodayPktIso().slice(0, 7);
}

export function shiftMonthPeriod(period: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) {
    return getCurrentPeriodPkt();
  }
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + deltaMonths, 1));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function daysInMonthPeriod(period: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) {
    return 30;
  }
  return new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate();
}

export function firstDayOfWeekInPeriod(period: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) {
    return 0;
  }
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)).getUTCDay();
}

export function addDaysToIso(isoDate: string, days: number): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) {
    return isoDate;
  }
  const next = new Date(parsed.getTime() + days * 24 * 60 * 60 * 1000);
  return next.toISOString().slice(0, 10);
}

export function getWeekdayNamePkt(): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: PKT_TIME_ZONE,
    weekday: 'long',
  }).format(new Date());
}

function parseIsoDate(isoDate: string): Date | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m, d] = isoDate.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  }
  const date = new Date(isoDate);
  return Number.isNaN(date.getTime()) ? null : date;
}
