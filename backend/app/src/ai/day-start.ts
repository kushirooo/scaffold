import { todayInTimeZone } from '../common/date.js';

/** Offset of `timeZone` from UTC, in ms, at the instant `at` (east is positive). */
function zoneOffsetMs(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);

  const value = (type: string): number =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);

  const asUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  );
  // Drop the milliseconds of `at`, which the formatter does not show.
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/**
 * The UTC instant at which today began in `timeZone`. The daily token ceiling
 * (Sprint 3 §5.7) counts the log rows created since then. Two passes of the
 * offset handle a day that has a daylight-saving change in it.
 */
export function startOfDayInTimeZone(
  timeZone: string,
  now: Date = new Date(),
): Date {
  const [year, month, day] = todayInTimeZone(timeZone, now)
    .split('-')
    .map(Number) as [number, number, number];
  const localMidnightAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0);

  const first =
    localMidnightAsUtc - zoneOffsetMs(timeZone, new Date(localMidnightAsUtc));
  const second = localMidnightAsUtc - zoneOffsetMs(timeZone, new Date(first));
  return new Date(second);
}
