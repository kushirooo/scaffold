import {
  completionPercent,
  daysBetween,
  daysRemaining,
  elapsedPercent,
  isPastEndDate,
  milestoneCounts,
  trailingMonths,
} from './progress.rules.js';

describe('completionPercent', () => {
  it('is 0 when there are no tasks', () => {
    expect(completionPercent(0, 0)).toBe(0);
  });

  it('uses floor, not normal rounding', () => {
    expect(completionPercent(199, 200)).toBe(99);
    expect(completionPercent(200, 200)).toBe(100);
    expect(completionPercent(1, 3)).toBe(33);
    expect(completionPercent(2, 3)).toBe(66);
    expect(completionPercent(12, 25)).toBe(48);
    expect(completionPercent(0, 5)).toBe(0);
  });
});

describe('daysBetween and daysRemaining', () => {
  it('counts whole calendar days', () => {
    expect(daysBetween('2026-12-13', '2026-12-13')).toBe(0);
    expect(daysBetween('2026-12-13', '2026-12-14')).toBe(1);
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(1);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2026-12-14', '2026-12-13')).toBe(-1);
  });

  it('is negative after the end date', () => {
    expect(daysRemaining('2027-06-30', '2026-12-13')).toBe(199);
    expect(daysRemaining('2026-12-13', '2026-12-13')).toBe(0);
    expect(daysRemaining('2026-12-10', '2026-12-13')).toBe(-3);
  });
});

describe('elapsedPercent', () => {
  const start = '2026-01-01';
  const end = '2026-01-11';

  it('is 0 before and on the start date', () => {
    expect(elapsedPercent(start, end, '2025-12-25')).toBe(0);
    expect(elapsedPercent(start, end, start)).toBe(0);
  });

  it('floors between the dates', () => {
    expect(elapsedPercent(start, end, '2026-01-02')).toBe(10);
    expect(elapsedPercent(start, end, '2026-01-06')).toBe(50);
    expect(elapsedPercent(start, end, '2026-01-10')).toBe(90);
    expect(elapsedPercent('2026-01-01', '2026-01-04', '2026-01-02')).toBe(33);
  });

  it('is 100 on and after the end date', () => {
    expect(elapsedPercent(start, end, end)).toBe(100);
    expect(elapsedPercent(start, end, '2026-03-01')).toBe(100);
  });

  it('handles a one-day project', () => {
    expect(elapsedPercent('2026-01-01', '2026-01-01', '2026-01-01')).toBe(0);
    expect(elapsedPercent('2026-01-01', '2026-01-01', '2026-01-02')).toBe(100);
  });
});

describe('isPastEndDate', () => {
  it('needs today after the end date', () => {
    expect(isPastEndDate('2026-12-13', '2026-12-13', 'ACTIVE')).toBe(false);
    expect(isPastEndDate('2026-12-13', '2026-12-14', 'ACTIVE')).toBe(true);
    expect(isPastEndDate('2026-12-13', '2026-12-12', 'ACTIVE')).toBe(false);
  });

  it('is false for a COMPLETED project', () => {
    expect(isPastEndDate('2026-12-13', '2026-12-20', 'COMPLETED')).toBe(false);
    expect(isPastEndDate('2026-12-13', '2026-12-20', 'ON_HOLD')).toBe(true);
  });
});

describe('milestoneCounts', () => {
  it('adds up to the total', () => {
    expect(milestoneCounts([])).toEqual({
      total: 0,
      completed: 0,
      overdue: 0,
      onTrack: 0,
    });
    expect(
      milestoneCounts([
        { isCompleted: true, isOverdue: false },
        { isCompleted: false, isOverdue: true },
        { isCompleted: false, isOverdue: false },
        { isCompleted: false, isOverdue: false },
      ]),
    ).toEqual({ total: 4, completed: 1, overdue: 1, onTrack: 2 });
  });

  it('counts a milestone completed late only as completed', () => {
    const counts = milestoneCounts([
      { isCompleted: true, isOverdue: false },
      // Defensive: even if a caller marks it both, it is only completed.
      { isCompleted: true, isOverdue: true },
      { isCompleted: false, isOverdue: true },
    ]);
    expect(counts).toEqual({ total: 3, completed: 2, overdue: 1, onTrack: 0 });
    expect(counts.completed + counts.overdue + counts.onTrack).toBe(
      counts.total,
    );
  });
});

describe('trailingMonths', () => {
  it('lists 6 months, oldest first, ending with the current month', () => {
    expect(trailingMonths('2026-12', 6)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
  });

  it('crosses a year change', () => {
    expect(trailingMonths('2027-02', 6)).toEqual([
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
    expect(trailingMonths('2027-01', 6)[0]).toBe('2026-08');
  });
});
