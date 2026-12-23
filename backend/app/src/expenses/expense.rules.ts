import { HttpStatus } from '@nestjs/common';
import { apiError } from '../common/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import {
  EDITABLE_EXPENSE_STATUSES,
  EXPENSE_MESSAGES,
  type ExpenseStatusValue,
} from './expense.types.js';

/** True when `expenseDate` is after `today`. Both are `YYYY-MM-DD`. */
export function isFutureExpenseDate(
  expenseDate: string,
  today: string,
): boolean {
  return expenseDate > today;
}

/** Only a PENDING or REJECTED expense can be edited or deleted. */
export function canChangeExpense(status: ExpenseStatusValue): boolean {
  return EDITABLE_EXPENSE_STATUSES.includes(status);
}

/** Decimal for storage: the amount at exactly 2 places. */
export function toStoredAmount(amount: number): Prisma.Decimal {
  return new Prisma.Decimal(amount.toFixed(2));
}

/** JSON number for a response: half-up to 2 places, never float arithmetic. */
export function toAmountNumber(amount: Prisma.Decimal): number {
  return amount.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toNumber();
}

/** 409 `EXPENSE_LOCKED`. */
export function expenseLockedError() {
  return apiError(
    HttpStatus.CONFLICT,
    'EXPENSE_LOCKED',
    EXPENSE_MESSAGES.locked,
  );
}

/** 400 `EXPENSE_DATE_IN_FUTURE`. */
export function expenseDateInFutureError() {
  return apiError(
    HttpStatus.BAD_REQUEST,
    'EXPENSE_DATE_IN_FUTURE',
    EXPENSE_MESSAGES.dateInFuture,
  );
}

/** True for the database error the `expenses_lock_approved` trigger raises. */
export function isExpenseLockedDbError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('EXPENSE_LOCKED');
}

/**
 * Turn the trigger error into 409 `EXPENSE_LOCKED`; any other error is
 * returned unchanged so the caller can rethrow it.
 */
export function mapExpenseDbError(error: unknown): unknown {
  return isExpenseLockedDbError(error) ? expenseLockedError() : error;
}
