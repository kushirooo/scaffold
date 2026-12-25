/** Emitted after an expense change has been committed. */
export const EXPENSE_CHANGED = 'expense.changed' as const;

export type ExpenseChange =
  | 'CREATED'
  | 'UPDATED'
  | 'DELETED'
  | 'RECEIPT_ADDED'
  | 'RECEIPT_REMOVED'
  | 'APPROVED'
  | 'REJECTED';

/**
 * Payload of `EXPENSE_CHANGED`. Listeners must not throw: the emitter awaits
 * them, and the service only logs a failure. US09 uses the event for budget
 * alerts, US12 for receipt passages.
 */
export interface ExpenseChangedPayload {
  expenseId: string;
  /** Null for a general expense. */
  projectId: string | null;
  change: ExpenseChange;
}
