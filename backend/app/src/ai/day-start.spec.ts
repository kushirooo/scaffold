import { startOfDayInTimeZone } from './day-start.js';

function iso(date: Date): string {
  return date.toISOString();
}

describe('startOfDayInTimeZone', () => {
  it('is 16:00 UTC the day before for Asia/Kuala_Lumpur (UTC+8)', () => {
    expect(
      iso(
        startOfDayInTimeZone(
          'Asia/Kuala_Lumpur',
          new Date('2026-12-23T02:46:31Z'),
        ),
      ),
    ).toBe('2026-12-22T16:00:00.000Z');
  });

  it('switches at local midnight: 15:59 UTC is still the old day, 16:00 UTC is the new one', () => {
    expect(
      iso(
        startOfDayInTimeZone(
          'Asia/Kuala_Lumpur',
          new Date('2026-12-22T15:59:59Z'),
        ),
      ),
    ).toBe('2026-12-21T16:00:00.000Z');
    expect(
      iso(
        startOfDayInTimeZone(
          'Asia/Kuala_Lumpur',
          new Date('2026-12-22T16:00:00Z'),
        ),
      ),
    ).toBe('2026-12-22T16:00:00.000Z');
  });

  it('handles a zone with a half-hour offset (Asia/Kolkata, UTC+5:30)', () => {
    expect(
      iso(
        startOfDayInTimeZone('Asia/Kolkata', new Date('2026-12-23T10:00:00Z')),
      ),
    ).toBe('2026-12-22T18:30:00.000Z');
  });

  it('is midnight UTC for UTC', () => {
    expect(
      iso(startOfDayInTimeZone('UTC', new Date('2026-12-23T23:59:59Z'))),
    ).toBe('2026-12-23T00:00:00.000Z');
  });

  it('handles a zone west of UTC (America/New_York, winter UTC-5)', () => {
    expect(
      iso(
        startOfDayInTimeZone(
          'America/New_York',
          new Date('2026-12-23T03:00:00Z'),
        ),
      ),
    ).toBe('2026-12-22T05:00:00.000Z');
  });

  it('follows daylight saving time (America/New_York)', () => {
    // 2026-07-01 is in summer time, UTC-4.
    expect(
      iso(
        startOfDayInTimeZone(
          'America/New_York',
          new Date('2026-07-01T12:00:00Z'),
        ),
      ),
    ).toBe('2026-07-01T04:00:00.000Z');
    // The day the clocks go forward (2026-03-08): midnight is still UTC-5.
    expect(
      iso(
        startOfDayInTimeZone(
          'America/New_York',
          new Date('2026-03-08T18:00:00Z'),
        ),
      ),
    ).toBe('2026-03-08T05:00:00.000Z');
    // The day the clocks go back (2026-11-01): midnight is still UTC-4.
    expect(
      iso(
        startOfDayInTimeZone(
          'America/New_York',
          new Date('2026-11-01T18:00:00Z'),
        ),
      ),
    ).toBe('2026-11-01T04:00:00.000Z');
  });

  it('never returns an instant after now, and is less than 25 hours before it', () => {
    for (const zone of [
      'Asia/Kuala_Lumpur',
      'America/New_York',
      'Asia/Kolkata',
    ]) {
      for (let hour = 0; hour < 24; hour += 3) {
        const now = new Date(Date.UTC(2026, 5, 15, hour, 7, 9));
        const start = startOfDayInTimeZone(zone, now);
        expect(start.getTime()).toBeLessThanOrEqual(now.getTime());
        expect(now.getTime() - start.getTime()).toBeLessThan(25 * 3600 * 1000);
      }
    }
  });
});
