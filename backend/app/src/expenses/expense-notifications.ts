import { toMoney } from '../budget/budget.rules.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NOTIFICATION_TEXT_LIMIT } from './expense.types.js';

const MONEY_FORMAT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** `4250` becomes `4,250.00` (contract 15). */
export function formatAmount(amount: Prisma.Decimal): string {
  return MONEY_FORMAT.format(toMoney(amount));
}

/** Cut to `limit` characters, without splitting a character in two. */
export function cutText(
  text: string,
  limit: number = NOTIFICATION_TEXT_LIMIT,
): string {
  const characters = Array.from(text);
  return characters.length <= limit
    ? text
    : characters.slice(0, limit).join('');
}

export interface DecisionNotification {
  type: 'EXPENSE_APPROVED' | 'EXPENSE_REJECTED';
  title: string;
  message: string;
}

/** The notification the PM gets when a project expense is decided (contract 15). */
export function buildDecisionNotification(input: {
  decision: 'APPROVED' | 'REJECTED';
  description: string;
  amount: Prisma.Decimal;
  reason: string | null;
}): DecisionNotification {
  const subject = `"${cutText(input.description)}" (RM ${formatAmount(input.amount)})`;
  if (input.decision === 'APPROVED') {
    return {
      type: 'EXPENSE_APPROVED',
      title: 'Expense approved',
      message: `${subject} was approved.`,
    };
  }
  return {
    type: 'EXPENSE_REJECTED',
    title: 'Expense rejected',
    message: `${subject} was rejected: ${cutText(input.reason ?? '')}`,
  };
}
