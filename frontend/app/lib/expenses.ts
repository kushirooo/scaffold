import type { Expense, ExpenseCategory, ExpenseStatus } from '@/types/expenses';

export const ALLOWED_RECEIPT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const MAX_RECEIPT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const VALID_EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'MATERIALS',
  'LABOUR',
  'EQUIPMENT',
  'SUBCONTRACTOR',
  'TRANSPORT',
  'PERMITS_FEES',
  'PROFESSIONAL_SERVICES',
  'OTHER',
] as const;

export function formatRM(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `RM ${safe.toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Today's date (YYYY-MM-DD) in Malaysia time, as the backend counts it (contract §1.1). */
export function getTodayISO(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
  }).format(now);
}

export function canEditExpense(
  expense: Pick<Expense, 'status' | 'isLocked'>,
): boolean {
  return !expense.isLocked && expense.status !== 'APPROVED';
}

export interface ExpenseFormValues {
  description: string;
  amount: string;
  expenseDate: string;
  category: string;
}

export function validateExpenseForm(
  values: ExpenseFormValues,
  todayISO: string = getTodayISO(),
): Record<string, string> {
  const errors: Record<string, string> = {};

  const desc = values.description.trim();
  if (!desc) {
    errors.description = 'Enter a description.';
  } else if (desc.length > 300) {
    errors.description = 'Description must be 300 characters or fewer.';
  }

  const rawAmount = values.amount.trim();
  const amountNum = Number(rawAmount);
  if (!rawAmount || !Number.isFinite(amountNum) || amountNum <= 0) {
    errors.amount =
      'Enter an amount greater than 0 with no more than 2 decimal places.';
  } else if (!/^\d+(\.\d{1,2})?$/.test(rawAmount)) {
    errors.amount =
      'Enter an amount greater than 0 with no more than 2 decimal places.';
  } else if (amountNum > 999_999_999_999.99) {
    errors.amount = 'Amount exceeds the maximum allowed limit.';
  }

  const date = values.expenseDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    errors.expenseDate = 'Enter a valid expense date.';
  } else if (date > todayISO) {
    errors.expenseDate = 'The expense date cannot be in the future.';
  }

  if (!VALID_EXPENSE_CATEGORIES.includes(values.category as ExpenseCategory)) {
    errors.category = 'Select a valid expense category.';
  }

  return errors;
}

export function validateReceiptFile(file: {
  type: string;
  size: number;
}): string | null {
  if (
    !ALLOWED_RECEIPT_MIME_TYPES.includes(
      file.type as (typeof ALLOWED_RECEIPT_MIME_TYPES)[number],
    )
  ) {
    return 'Upload a JPEG, PNG, WebP or PDF file.';
  }
  if (file.size <= 0) {
    return 'Choose a file to upload.';
  }
  if (file.size > MAX_RECEIPT_SIZE_BYTES) {
    return 'The file must be 5 MB or smaller.';
  }
  return null;
}

export function validateRejectionReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (!trimmed) {
    return 'Enter a reason for rejecting this expense.';
  }
  if (trimmed.length > 500) {
    return 'Rejection reason must be 500 characters or fewer.';
  }
  return null;
}

/** Title Case badge / option labels for expense statuses (W1). */
export const EXPENSE_STATUS_DISPLAY: Record<ExpenseStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

/** Title Case badge / option labels for expense categories (W1). */
export const EXPENSE_CATEGORY_DISPLAY: Record<ExpenseCategory, string> = {
  MATERIALS: 'Materials',
  LABOUR: 'Labour',
  EQUIPMENT: 'Equipment',
  SUBCONTRACTOR: 'Subcontractor',
  TRANSPORT: 'Transport',
  PERMITS_FEES: 'Permits & Fees',
  PROFESSIONAL_SERVICES: 'Professional Services',
  OTHER: 'Other',
};

/**
 * Stable index into `CATEGORY_BADGE` (lib/tones.ts, six hues) per category, so
 * a category keeps its colour on every screen. Eight categories share six
 * hues; the pairs that share one never sit next to each other in the list.
 */
export const EXPENSE_CATEGORY_BADGE_INDEX: Record<ExpenseCategory, number> = {
  MATERIALS: 0,
  LABOUR: 1,
  EQUIPMENT: 2,
  SUBCONTRACTOR: 4,
  TRANSPORT: 0,
  PERMITS_FEES: 1,
  PROFESSIONAL_SERVICES: 2,
  OTHER: 5,
};

/**
 * True for an API error with HTTP 409 (EXPENSE_LOCKED, EXPENSE_CHANGED,
 * EXPENSE_NOT_PENDING). Duck-typed so it works without importing the API client.
 */
export function isConflictError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { status?: unknown }).status === 409
  );
}

export interface ExpenseValues {
  description: string;
  amount: number;
  expenseDate: string;
  category: string;
}

export function expenseValuesUnchanged(
  next: ExpenseValues,
  saved: ExpenseValues,
): boolean {
  return (
    next.description === saved.description &&
    next.amount === saved.amount &&
    next.expenseDate === saved.expenseDate &&
    next.category === saved.category
  );
}

export interface ExpenseSavePlan {
  /** Call create or PATCH before anything else. */
  save: boolean;
  /** Then call POST /expenses/:id/receipt. */
  upload: boolean;
}

/**
 * What the dialog sends on submit (contract 10.1: a failed upload leaves the
 * expense without a receipt, so a retry must not create or change it again).
 * - retry after a failed upload, values unchanged, file chosen: upload only;
 * - values changed (or first submit): save, then upload when a file is chosen;
 * - no file: save only.
 */
export function planExpenseSave(input: {
  receiptRetryOnly: boolean;
  valuesUnchanged: boolean;
  hasFile: boolean;
}): ExpenseSavePlan {
  const uploadOnly =
    input.receiptRetryOnly && input.valuesUnchanged && input.hasFile;
  return { save: !uploadOnly, upload: input.hasFile };
}

/**
 * Banner state for a list screen. A load error belongs to the fetch and is
 * cleared when a load succeeds; an action error (including a 409 conflict
 * message) is cleared only by a new user action or Dismiss, so the reload that
 * follows a conflict cannot wipe it.
 */
export interface ExpenseFeedback {
  loadError: string | null;
  actionError: string | null;
}

export type ExpenseFeedbackEvent =
  | { type: 'action-started' }
  | { type: 'action-failed'; message: string }
  | { type: 'dismiss' }
  | { type: 'load-succeeded' }
  | { type: 'load-failed'; message: string };

export const INITIAL_EXPENSE_FEEDBACK: ExpenseFeedback = {
  loadError: null,
  actionError: null,
};

export function expenseFeedbackReducer(
  state: ExpenseFeedback,
  event: ExpenseFeedbackEvent,
): ExpenseFeedback {
  switch (event.type) {
    case 'action-started':
    case 'dismiss':
      return { ...state, actionError: null };
    case 'action-failed':
      return { ...state, actionError: event.message };
    case 'load-succeeded':
      return { ...state, loadError: null };
    case 'load-failed':
      return { ...state, loadError: event.message };
  }
}
