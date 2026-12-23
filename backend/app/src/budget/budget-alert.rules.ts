import type { Prisma } from '../generated/prisma/client.js';
import {
  alertLevelRank,
  formatRm,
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

/** The `BUDGET_ALERT` message for the NEW level only (contract 15). */
export function budgetAlertMessage(
  level: AlertingLevel,
  input: {
    projectName: string;
    remaining: Prisma.Decimal;
    budget: Prisma.Decimal;
  },
): string {
  const remaining = `RM ${formatRm(input.remaining)}`;
  const budget = `RM ${formatRm(input.budget)}`;
  switch (level) {
    case 'BELOW_25':
      return `${input.projectName}: less than 25% of the budget is left (${remaining} of ${budget}).`;
    case 'BELOW_10':
      return `${input.projectName}: less than 10% of the budget is left (${remaining} of ${budget}).`;
    case 'EXHAUSTED':
      return `${input.projectName}: the budget is used up (${remaining} left of ${budget}).`;
  }
}
