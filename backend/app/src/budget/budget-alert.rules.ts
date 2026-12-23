import type { Prisma } from '../generated/prisma/client.js';
import {
  alertLevelRank,
  toMoney,
  type BudgetAlertLevel,
} from './budget.rules.js';

/**
 * Pure rules of the budget alerts (Sprint 3 contract 4.3 and section 15).
 */

export type AlertTransition = 'raised' | 'lowered' | 'unchanged';

/** A level that sends a notification: every level except `NONE`. */
export type AlertingLevel = Exclude<BudgetAlertLevel, 'NONE'>;

export const BUDGET_ALERT_TITLE = 'Budget alert';

/**
 * What a new level means for the stored one. Higher sends one alert and
 * stores the new level; lower stores it silently, which re-arms the higher
 * levels; the same level does nothing.
 */
export function alertTransition(
  stored: BudgetAlertLevel,
  next: BudgetAlertLevel,
): AlertTransition {
  const difference = alertLevelRank(next) - alertLevelRank(stored);
  if (difference > 0) {
    return 'raised';
  }
  return difference < 0 ? 'lowered' : 'unchanged';
}

const MONEY_FORMAT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** `4250` becomes `4,250.00`; a negative amount reads `-1,000.00`. */
export function formatMoney(amount: Prisma.Decimal): string {
  // `+ 0` turns a rounded `-0` into `0`.
  return MONEY_FORMAT.format(toMoney(amount) + 0);
}

/** The `BUDGET_ALERT` message for the NEW level only (contract 15). */
export function budgetAlertMessage(
  level: AlertingLevel,
  input: {
    projectName: string;
    remaining: Prisma.Decimal;
    budget: Prisma.Decimal;
  },
): string {
  const remaining = `RM ${formatMoney(input.remaining)}`;
  const budget = `RM ${formatMoney(input.budget)}`;
  switch (level) {
    case 'BELOW_25':
      return `${input.projectName}: less than 25% of the budget is left (${remaining} of ${budget}).`;
    case 'BELOW_10':
      return `${input.projectName}: less than 10% of the budget is left (${remaining} of ${budget}).`;
    case 'EXHAUSTED':
      return `${input.projectName}: the budget is used up (${remaining} left of ${budget}).`;
  }
}
