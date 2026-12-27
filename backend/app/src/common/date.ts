/**
 * Date-only helpers for the Sprint 2 rules. The database stores `date` columns,
 * so every comparison uses `YYYY-MM-DD` strings and the `APP_TIMEZONE` day.
 */

/** The current calendar date in `timeZone`, as `YYYY-MM-DD`. */
export function todayInTimeZone(
  timeZone: string,
  now: Date = new Date(),
): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const part = (type: string): string | undefined =>
    parts.find((item) => item.type === type)?.value;

  const year = part('year');
  const month = part('month');
  const day = part('day');

  if (!year || !month || !day) {
    throw new Error(`Unable to resolve today in time zone "${timeZone}"`);
  }

  return `${year}-${month}-${day}`;
}

/**
 * The instant the current `timeZone` day began, for "per day" counts such as
 * the email cap and the announcement limit. Handles zones with a daylight
 * saving change by refining the offset once.
 */
export function startOfDayInTimeZone(
  timeZone: string,
  now: Date = new Date(),
): Date {
  const day = todayInTimeZone(timeZone, now);
  const utcMidnight = Date.parse(`${day}T00:00:00.000Z`);
  const offsetAt = (instant: number): number => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(instant));
    const value = (type: string): number =>
      Number(parts.find((part) => part.type === type)?.value);
    const wallClock = Date.UTC(
      value('year'),
      value('month') - 1,
      value('day'),
      value('hour'),
      value('minute'),
      value('second'),
    );
    return wallClock - Math.floor(instant / 1000) * 1000;
  };
  const first = utcMidnight - offsetAt(utcMidnight);
  return new Date(utcMidnight - offsetAt(first));
}

/** A `@db.Date` value (UTC midnight) as `YYYY-MM-DD`. */
export function toDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** True when date `left` is before date `right`. Both are `YYYY-MM-DD`. */
export function isDateBefore(left: string, right: string): boolean {
  return left < right;
}

/** Add calendar days to a `YYYY-MM-DD` string. */
export function addDays(dateOnly: string, days: number): string {
  const date = new Date(`${dateOnly}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return toDateOnly(date);
}

const MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

/** A `YYYY-MM-DD` date as people read it, for example `14 Jan 2027`. */
export function formatDisplayDate(dateOnly: string): string {
  const [year, month, day] = dateOnly.split('-');
  return `${day} ${MONTH_LABELS[Number(month) - 1]} ${year}`;
}
