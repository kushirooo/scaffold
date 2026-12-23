import { Prisma } from '../generated/prisma/client.js';
import {
  BUDGET_ALERT_LEVELS,
  alertLevelFor,
  alertLevelRank,
  budgetFigures,
  formatRm,
  toMoney,
  toPercent,
} from './budget.rules.js';

const D = (value: string) => new Prisma.Decimal(value);

function figures(budget: string, approved: string, pending = '0') {
  return budgetFigures({
    budget: D(budget),
    approved: D(approved),
    pending: D(pending),
  });
}

describe('alert level order', () => {
  it('ranks NONE < BELOW_25 < BELOW_10 < EXHAUSTED', () => {
    expect([...BUDGET_ALERT_LEVELS]).toEqual([
      'NONE',
      'BELOW_25',
      'BELOW_10',
      'EXHAUSTED',
    ]);
    expect(alertLevelRank('NONE')).toBeLessThan(alertLevelRank('BELOW_25'));
    expect(alertLevelRank('BELOW_25')).toBeLessThan(alertLevelRank('BELOW_10'));
    expect(alertLevelRank('BELOW_10')).toBeLessThan(
      alertLevelRank('EXHAUSTED'),
    );
  });
});

describe('budgetFigures: contract 4.2 examples (budget 100,000.00)', () => {
  it.each([
    ['25000.00', '75000.00', 'NONE'],
    ['24999.99', '75000.01', 'BELOW_25'],
    ['10000.00', '90000.00', 'BELOW_25'],
    ['9999.99', '90000.01', 'BELOW_10'],
    ['0.00', '100000.00', 'EXHAUSTED'],
    ['-1.00', '100001.00', 'EXHAUSTED'],
  ])('remaining %s gives %s', (remaining, spent, level) => {
    const result = figures('100000.00', spent);
    expect(result.remaining.toFixed(2)).toBe(
      new Prisma.Decimal(remaining).toFixed(2),
    );
    expect(result.alertLevel).toBe(level);
  });

  it('gives NONE for a project with nothing spent', () => {
    expect(figures('100000.00', '0').alertLevel).toBe('NONE');
  });
});

describe('budgetFigures', () => {
  it('counts approved and pending, and subtracts from the budget', () => {
    const result = figures('1000.00', '250.10', '100.20');
    expect(result.total.toFixed(2)).toBe('1000.00');
    expect(result.spent.toFixed(2)).toBe('350.30');
    expect(result.remaining.toFixed(2)).toBe('649.70');
    expect(toPercent(result.percentUsed)).toBe(35);
    expect(toPercent(result.remainingPercent)).toBe(65);
  });

  it('does not accumulate floating point error', () => {
    const result = figures('1.00', '0.10', '0.20');
    expect(result.spent.toFixed(2)).toBe('0.30');
    expect(result.remaining.toFixed(2)).toBe('0.70');
  });

  it('uses the exact remaining, not the rounded percentage', () => {
    // 9.9999% left rounds to 10.0, but it is still below 10%.
    const result = figures('1000000.00', '900000.10');
    expect(toPercent(result.remainingPercent)).toBe(10);
    expect(result.alertLevel).toBe('BELOW_10');
    // 25.0001% left rounds to 25.0 and is not below 25%.
    expect(figures('1000000.00', '749999.90').alertLevel).toBe('NONE');
  });

  it('gives null percentages and NONE for a zero budget with no spending', () => {
    const result = figures('0', '0');
    expect(result.percentUsed).toBeNull();
    expect(result.remainingPercent).toBeNull();
    expect(result.alertLevel).toBe('NONE');
  });

  it('gives EXHAUSTED for a zero budget with any spending', () => {
    const result = figures('0', '0', '0.01');
    expect(result.percentUsed).toBeNull();
    expect(result.alertLevel).toBe('EXHAUSTED');
  });

  it('allows a percentage over 100 when over budget', () => {
    const result = figures('1000.00', '1500.00');
    expect(toPercent(result.percentUsed)).toBe(150);
    expect(toPercent(result.remainingPercent)).toBe(-50);
    expect(result.alertLevel).toBe('EXHAUSTED');
  });
});

describe('alertLevelFor boundaries', () => {
  it.each([
    ['100', '75', 'NONE'],
    ['100', '75.01', 'BELOW_25'],
    ['100', '90', 'BELOW_25'],
    ['100', '90.01', 'BELOW_10'],
    ['100', '100', 'EXHAUSTED'],
  ])('budget %s spent %s gives %s', (budget, spent, level) => {
    expect(alertLevelFor(D(budget), D(spent))).toBe(level);
  });
});

describe('rounding', () => {
  it('rounds money half-up to 2 places', () => {
    expect(toMoney(D('4250'))).toBe(4250);
    expect(toMoney(D('1.005'))).toBe(1.01);
    expect(toMoney(D('1.004'))).toBe(1);
    expect(toMoney(D('-2.675'))).toBe(-2.68);
    expect(toMoney(D('512300.5'))).toBe(512300.5);
  });

  it('rounds a percentage half-up to 1 place', () => {
    expect(toPercent(D('65.00005'))).toBe(65);
    expect(toPercent(D('12.25'))).toBe(12.3);
    expect(toPercent(D('12.24'))).toBe(12.2);
    expect(toPercent(D('0.05'))).toBe(0.1);
    expect(toPercent(D('150'))).toBe(150);
  });

  it('keeps a missing percentage as null', () => {
    expect(toPercent(null)).toBeNull();
  });
});

describe('formatRm', () => {
  it.each([
    ['4250', '4,250.00'],
    ['0', '0.00'],
    ['24999.99', '24,999.99'],
    ['1234567.5', '1,234,567.50'],
    ['-1', '-1.00'],
    ['-1000', '-1,000.00'],
    ['12.005', '12.01'],
  ])('formats %s as %s', (amount, text) => {
    expect(formatRm(D(amount))).toBe(text);
  });
});

describe('formatRm with a number', () => {
  it('formats and rounds a plain number', () => {
    expect(formatRm(4250)).toBe('4,250.00');
    expect(formatRm(1.005)).toBe('1.01');
    expect(formatRm(-1000)).toBe('-1,000.00');
  });

  it('prints a rounded negative zero as 0.00', () => {
    expect(formatRm(D('-0.004'))).toBe('0.00');
    expect(formatRm(-0)).toBe('0.00');
  });
});
