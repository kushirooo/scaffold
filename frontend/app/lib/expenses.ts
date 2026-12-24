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

export function getExpenseStatusBadgeClass(status: ExpenseStatus): string {
  switch (status) {
    case 'APPROVED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'REJECTED':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'PENDING':
    default:
      return 'bg-amber-50 text-amber-700 border-amber-200';
  }
}
