'use client';

import { useState, type FormEvent, type ChangeEvent } from 'react';
import {
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_CATEGORY_OPTIONS,
  type Expense,
  type ExpenseCategory,
} from '@/types/expenses';
import {
  createGeneralExpense,
  createProjectExpense,
  deleteExpenseReceipt,
  updateExpense,
  uploadExpenseReceipt,
} from '@/services/expenseService';
import {
  expenseValuesUnchanged,
  formatFileSize,
  isConflictError,
  planExpenseSave,
  getTodayISO,
  validateExpenseForm,
  validateReceiptFile,
} from '@/lib/expenses';

interface ExpenseFormDialogProps {
  open: boolean;
  onClose: () => void;
  onSaved: (expense: Expense, message: string) => void;
  /** Called on a 409 (e.g. EXPENSE_LOCKED) so the list can reload the stale row. */
  onConflict?: () => void;
  projectId?: string | null; // null/undefined = Admin general expense
  expense?: Expense | null; // if provided, edit mode
}

export function ExpenseFormDialog({
  open,
  onClose,
  onSaved,
  onConflict,
  projectId = null,
  expense = null,
}: ExpenseFormDialogProps) {
  // The expense being edited. A create whose receipt upload failed also lands
  // here, so a retry never creates a second expense.
  const [current, setCurrent] = useState<Expense | null>(expense);
  const [receiptRetryOnly, setReceiptRetryOnly] = useState(false);
  const isEdit = current !== null;

  const [description, setDescription] = useState(expense?.description ?? '');
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
  const [expenseDate, setExpenseDate] = useState(
    expense?.expenseDate ?? getTodayISO(),
  );
  const [category, setCategory] = useState<ExpenseCategory>(
    expense?.category ?? 'MATERIALS',
  );
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    setReceiptError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setReceiptFile(null);
      return;
    }
    const err = validateReceiptFile(file);
    if (err) {
      setReceiptError(err);
      setReceiptFile(null);
      e.target.value = '';
      return;
    }
    setReceiptFile(file);
  }

  async function handleRemoveExistingReceipt() {
    if (!current || !current.receipt) return;
    setSubmitting(true);
    setReceiptError(null);
    try {
      const res = await deleteExpenseReceipt(current.id);
      onSaved(res.data, res.message);
      onClose();
    } catch (err) {
      if (isConflictError(err)) onConflict?.();
      setReceiptError(
        err instanceof Error ? err.message : 'Failed to remove receipt.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setReceiptError(null);

    const errors = validateExpenseForm({
      description,
      amount,
      expenseDate,
      category,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const payload = {
      description: description.trim(),
      amount: Number(amount.trim()),
      expenseDate: expenseDate.trim(),
      category,
    };

    setSubmitting(true);
    try {
      // After a failed receipt upload the expense already exists: a retry with
      // unchanged values only uploads the file (contract 10.1).
      const plan = planExpenseSave({
        receiptRetryOnly,
        valuesUnchanged:
          current !== null && expenseValuesUnchanged(payload, current),
        hasFile: receiptFile !== null,
      });
      const skipSave = !plan.save;

      let finalExpense: Expense;
      let finalMessage: string;
      if (skipSave && current) {
        finalExpense = current;
        finalMessage = '';
      } else {
        const res = current
          ? await updateExpense(current.id, payload)
          : projectId
            ? await createProjectExpense(projectId, payload)
            : await createGeneralExpense(payload);
        finalExpense = res.data;
        finalMessage = res.message;
        setCurrent(res.data);
      }

      // Multi-step receipt upload: Expense saved first, then upload file.
      if (plan.upload && receiptFile) {
        try {
          const uploadRes = await uploadExpenseReceipt(
            finalExpense.id,
            receiptFile,
          );
          finalExpense = uploadRes.data;
          finalMessage = finalMessage
            ? `${finalMessage} ${uploadRes.message}`
            : uploadRes.message;
        } catch (uploadErr) {
          const msg =
            uploadErr instanceof Error
              ? uploadErr.message
              : 'Receipt upload failed.';
          if (isConflictError(uploadErr)) onConflict?.();
          // Keep the saved expense, stay in edit mode for it, show the error.
          setCurrent(finalExpense);
          setReceiptRetryOnly(true);
          setReceiptError(
            `The expense was saved without a receipt. ${msg} Press Save Changes to retry the upload.`,
          );
          if (!skipSave) onSaved(finalExpense, finalMessage);
          setSubmitting(false);
          return;
        }
      }

      onSaved(finalExpense, finalMessage);
      onClose();
    } catch (err) {
      if (isConflictError(err)) onConflict?.();
      setSubmitError(
        err instanceof Error ? err.message : 'Could not save expense.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="expense-dialog-title"
        className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2
            id="expense-dialog-title"
            className="text-lg font-semibold text-gray-900"
          >
            {isEdit
              ? 'Edit Expense'
              : projectId
                ? 'Record Project Expense'
                : 'Record General Expense'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>

        {isEdit && current?.status === 'REJECTED' && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Editing this rejected expense will send it back for approval.
          </div>
        )}

        {submitError && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {submitError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="exp-desc"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
              Description *
            </label>
            <input
              id="exp-desc"
              type="text"
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Cement, 200 bags (Grade 42.5)"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-navy focus:outline-none focus:ring-1 focus:ring-brand-navy"
            />
            {fieldErrors.description && (
              <p className="mt-1 text-xs text-red-600">
                {fieldErrors.description}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="exp-amount"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                Amount (RM) *
              </label>
              <input
                id="exp-amount"
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-navy focus:outline-none focus:ring-1 focus:ring-brand-navy"
              />
              {fieldErrors.amount && (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.amount}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="exp-date"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                Expense Date *
              </label>
              <input
                id="exp-date"
                type="date"
                max={getTodayISO()}
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-navy focus:outline-none focus:ring-1 focus:ring-brand-navy"
              />
              {fieldErrors.expenseDate && (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.expenseDate}
                </p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="exp-cat"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
              Category *
            </label>
            <select
              id="exp-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-brand-navy focus:outline-none focus:ring-1 focus:ring-brand-navy"
            >
              {EXPENSE_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {EXPENSE_CATEGORY_LABELS[opt]}
                </option>
              ))}
            </select>
            {fieldErrors.category && (
              <p className="mt-1 text-xs text-red-600">
                {fieldErrors.category}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="exp-receipt"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
              Receipt (optional — JPEG, PNG, WebP, or PDF, max 5 MB)
            </label>

            {current?.receipt && !receiptFile && (
              <div className="mb-2 flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">
                <span className="truncate">
                  Current: {current.receipt.fileName} (
                  {formatFileSize(current.receipt.sizeBytes)})
                </span>
                <button
                  type="button"
                  onClick={handleRemoveExistingReceipt}
                  disabled={submitting}
                  className="ml-2 shrink-0 font-medium text-red-600 hover:underline"
                >
                  Remove
                </button>
              </div>
            )}

            <input
              id="exp-receipt"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleFileChange}
              className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-md file:border-0 file:bg-[#E4E9FF] file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand-navy hover:file:bg-[#D3DBFF]"
            />
            {receiptFile && (
              <p className="mt-1 text-xs text-gray-500">
                Selected: {receiptFile.name} ({formatFileSize(receiptFile.size)}
                )
              </p>
            )}
            {receiptError && (
              <p className="mt-1 text-xs text-red-600">{receiptError}</p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-navy px-4 py-2 text-sm font-medium text-white hover:bg-brand-navy-raised disabled:opacity-60"
            >
              {submitting
                ? 'Saving...'
                : isEdit
                  ? 'Save Changes'
                  : 'Record Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
