/**
 * Pure progress and timeline rules (Sprint 3 contract 4.4). Dates are
 * `YYYY-MM-DD` strings in `APP_TIMEZONE`; nothing here reads the clock.
 */

const MS_PER_DAY = 86_400_000;

/** 0 when there are no tasks; `floor`, never normal rounding (199/200 is 99). */
export function completionPercent(completed: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.floor((100 * completed) / total);
}

function dayNumber(dateOnly: string): number {
  return Date.parse(`${dateOnly}T00:00:00.000Z`) / MS_PER_DAY;
}

/** Whole days from `from` to `to`. Negative when `to` is before `from`. */
export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

/** Days from today to the end date. Negative after the end date. */
export function daysRemaining(endDate: string, today: string): number {
  return daysBetween(today, endDate);
}

/** 0 up to the start date, 100 from the end date, `floor` in between. */
export function elapsedPercent(
  startDate: string,
  endDate: string,
  today: string,
): number {
  if (today <= startDate) {
    return 0;
  }
  if (today >= endDate) {
    return 100;
  }
  const total = daysBetween(startDate, endDate);
  return Math.floor((100 * daysBetween(startDate, today)) / total);
}

/** Today is after the end date and the stored status is not `COMPLETED`. */
export function isPastEndDate(
  endDate: string,
  today: string,
  storedStatus: string,
): boolean {
  return today > endDate && storedStatus !== 'COMPLETED';
}

export interface MilestoneCounts {
  total: number;
  completed: number;
  overdue: number;
  /** `total - completed - overdue`. */
  onTrack: number;
}

/**
 * The three counts add up to `total`. A completed milestone is never overdue
 * (Sprint 2 3.2), so one that finished late counts only as completed.
 */
export function milestoneCounts(
  items: ReadonlyArray<{ isCompleted: boolean; isOverdue: boolean }>,
): MilestoneCounts {
  const total = items.length;
  const completed = items.filter((item) => item.isCompleted).length;
  const overdue = items.filter(
    (item) => item.isOverdue && !item.isCompleted,
  ).length;
  return { total, completed, overdue, onTrack: total - completed - overdue };
}

/** The last `count` months ending at `currentMonth` (`YYYY-MM`), oldest first. */
export function trailingMonths(currentMonth: string, count: number): string[] {
  const [year, month] = currentMonth.split('-').map(Number);
  const months: string[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const index = year * 12 + (month - 1) - offset;
    const y = Math.floor(index / 12);
    const m = (index % 12) + 1;
    months.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return months;
}
