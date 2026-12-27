import {
  addDays,
  formatDisplayDate,
  isDateBefore,
  startOfDayInTimeZone,
  toDateOnly,
  todayInTimeZone,
} from './date.js';

describe('date helpers', () => {
  it('uses the APP_TIMEZONE calendar day, not UTC', () => {
    expect(
      todayInTimeZone(
        'Asia/Kuala_Lumpur',
        new Date('2026-11-25T15:59:59.000Z'),
      ),
    ).toBe('2026-11-25');
    expect(
      todayInTimeZone(
        'Asia/Kuala_Lumpur',
        new Date('2026-11-25T16:00:00.000Z'),
      ),
    ).toBe('2026-11-26');
  });

  it('converts a date column to a date-only string', () => {
    expect(toDateOnly(new Date('2026-11-25T00:00:00.000Z'))).toBe(
      '2026-11-25',
    );
  });

  it('compares date-only strings', () => {
    expect(isDateBefore('2026-11-24', '2026-11-25')).toBe(true);
    expect(isDateBefore('2026-11-25', '2026-11-25')).toBe(false);
    expect(isDateBefore('2026-11-26', '2026-11-25')).toBe(false);
  });

  it('adds calendar days across month and year boundaries', () => {
    expect(addDays('2026-11-25', 3)).toBe('2026-11-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-11-01', -1)).toBe('2026-10-31');
  });

  it('writes a date the way people read it', () => {
    expect(formatDisplayDate('2027-01-14')).toBe('14 Jan 2027');
    expect(formatDisplayDate('2026-09-05')).toBe('05 Sep 2026');
    expect(formatDisplayDate('2026-12-31')).toBe('31 Dec 2026');
  });
});

describe('startOfDayInTimeZone', () => {
  it('returns local midnight of the APP_TIMEZONE day as an instant', () => {
    // Kuala Lumpur is UTC+8: 2026-11-26 00:00 there is 2026-11-25 16:00Z.
    expect(
      startOfDayInTimeZone(
        'Asia/Kuala_Lumpur',
        new Date('2026-11-25T16:00:00.000Z'),
      ).toISOString(),
    ).toBe('2026-11-25T16:00:00.000Z');
    expect(
      startOfDayInTimeZone(
        'Asia/Kuala_Lumpur',
        new Date('2026-11-26T15:59:59.000Z'),
      ).toISOString(),
    ).toBe('2026-11-25T16:00:00.000Z');
  });

  it('handles zones behind UTC and daylight saving', () => {
    expect(
      startOfDayInTimeZone(
        'America/New_York',
        new Date('2027-01-14T03:00:00.000Z'),
      ).toISOString(),
    ).toBe('2027-01-13T05:00:00.000Z');
    expect(
      startOfDayInTimeZone(
        'America/New_York',
        new Date('2027-07-14T12:00:00.000Z'),
      ).toISOString(),
    ).toBe('2027-07-14T04:00:00.000Z');
  });
});
