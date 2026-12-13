export interface MonthlyMessOffCapResult {
  month: string;
  rawDays: number;
  previouslyUsedDays: number;
  cappedEligibleDays: number;
  remainingMonthlyAllowance: number;
}

function toZonedDateString(date: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getEligibleMessOffDates(
  departureAt: Date,
  effectiveReturnAt: Date,
  timeZone = 'Asia/Karachi',
): string[] {
  const departureDate = toZonedDateString(departureAt, timeZone);
  const effectiveReturnDate = toZonedDateString(effectiveReturnAt, timeZone);

  if (effectiveReturnDate <= departureDate) {
    return [];
  }

  const [depY, depM, depD] = departureDate.split('-').map(Number);
  const [retY, retM, retD] = effectiveReturnDate.split('-').map(Number);

  const cursor = new Date(Date.UTC(depY, depM - 1, depD + 1));
  const endExclusive = new Date(Date.UTC(retY, retM - 1, retD));

  const dates: string[] = [];
  while (cursor.getTime() < endExclusive.getTime()) {
    const y = cursor.getUTCFullYear();
    const m = String(cursor.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cursor.getUTCDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
}

export function groupMessOffDatesByMonth(
  dates: string[],
): Record<string, number> {
  const grouped: Record<string, number> = {};
  for (const dateStr of dates) {
    const monthKey = dateStr.slice(0, 7);
    grouped[monthKey] = (grouped[monthKey] ?? 0) + 1;
  }
  return grouped;
}

export function applyMonthlyMessOffCap(
  monthlyDays: Record<string, number>,
  alreadyUsedByMonth: Record<string, number>,
  maxDaysPerMonth = 12,
): MonthlyMessOffCapResult[] {
  const months = Object.keys(monthlyDays).sort();

  return months.map((month) => {
    const rawDays = Math.max(0, monthlyDays[month] ?? 0);
    const previouslyUsedDays = Math.max(0, alreadyUsedByMonth[month] ?? 0);
    const availableAllowance = Math.max(0, maxDaysPerMonth - previouslyUsedDays);
    const cappedEligibleDays = Math.min(rawDays, availableAllowance);
    const remainingMonthlyAllowance = Math.max(
      0,
      availableAllowance - cappedEligibleDays,
    );

    return {
      month,
      rawDays,
      previouslyUsedDays,
      cappedEligibleDays,
      remainingMonthlyAllowance,
    };
  });
}
