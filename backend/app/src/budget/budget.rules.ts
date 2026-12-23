import { Prisma } from '../generated/prisma/client.js';

/**
 * Pure budget rules (Sprint 3 contract 4.1, 4.2). Every amount is a
 * `Prisma.Decimal`: nothing here adds or compares floating point numbers.
 * US09 builds on these functions.
 */

/** Alert levels from the lowest to the highest (contract 4.2). */
export const BUDGET_ALERT_LEVELS = [
  'NONE',
  'BELOW_25',
  'BELOW_10',
  'EXHAUSTED',
] as const;

export type BudgetAlertLevel = (typeof BUDGET_ALERT_LEVELS)[number];

/** 0 for `NONE` up to 3 for `EXHAUSTED`. A higher rank is a worse level. */
export function alertLevelRank(level: BudgetAlertLevel): number {
  return BUDGET_ALERT_LEVELS.indexOf(level);
}

export interface BudgetFigures {
  total: Prisma.Decimal;
  approved: Prisma.Decimal;
  pending: Prisma.Decimal;
  /** `approved + pending`. Rejected and deleted expenses never count. */
  spent: Prisma.Decimal;
  /** `total - spent`. Negative when the project is over budget. */
  remaining: Prisma.Decimal;
  /** Null when the budget is 0. Can be more than 100. */
  percentUsed: Prisma.Decimal | null;
  /** Null when the budget is 0. */
  remainingPercent: Prisma.Decimal | null;
  alertLevel: BudgetAlertLevel;
}

/**
 * The alert level. The first rule that matches wins, and every comparison is
 * exact, never on a rounded percentage.
 */
export function alertLevelFor(
  budget: Prisma.Decimal,
  spent: Prisma.Decimal,
): BudgetAlertLevel {
  const remaining = budget.minus(spent);
  if (budget.isZero() && spent.isZero()) {
    return 'NONE';
  }
  if (remaining.lte(0)) {
    return 'EXHAUSTED';
  }
  const scaledRemaining = remaining.times(100);
  if (scaledRemaining.lt(budget.times(10))) {
    return 'BELOW_10';
  }
  if (scaledRemaining.lt(budget.times(25))) {
    return 'BELOW_25';
  }
  return 'NONE';
}

export function budgetFigures(input: {
  budget: Prisma.Decimal;
  approved: Prisma.Decimal;
  pending: Prisma.Decimal;
}): BudgetFigures {
  const { budget, approved, pending } = input;
  const spent = approved.plus(pending);
  const remaining = budget.minus(spent);
  const hasBudget = !budget.isZero();

  return {
    total: budget,
    approved,
    pending,
    spent,
    remaining,
    percentUsed: hasBudget ? spent.div(budget).times(100) : null,
    remainingPercent: hasBudget ? remaining.div(budget).times(100) : null,
    alertLevel: alertLevelFor(budget, spent),
  };
}

/** Money for a response: half-up to 2 decimal places. */
export function toMoney(amount: Prisma.Decimal): number {
  return amount.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toNumber();
}

/** A percentage for display: half-up to 1 decimal place, or null. */
export function toPercent(percent: Prisma.Decimal | null): number | null {
  return percent === null
    ? null
    : percent.toDecimalPlaces(1, Prisma.Decimal.ROUND_HALF_UP).toNumber();
}

const RM_FORMAT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * An amount as text for a message: `4250` becomes `4,250.00` and a negative
 * amount reads `-1,000.00` (contract 15). Rounded half-up to 2 places first;
 * a rounded `-0` prints as `0.00`.
 */
export function formatRm(amount: Prisma.Decimal | number): string {
  const decimal =
    typeof amount === 'number' ? new Prisma.Decimal(amount) : amount;
  // `+ 0` turns a rounded `-0` into `0`.
  return RM_FORMAT.format(toMoney(decimal) + 0);
}
