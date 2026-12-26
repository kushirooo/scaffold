'use client';

import { useState, type FormEvent, type ChangeEvent } from 'react';
import { Paperclip } from 'lucide-react';
import {
  Button,
  Dialog,
  Field,
  FieldError,
  FieldHint,
  Input,
  Label,
  Message,
  Select,
  dialogClasses,
} from '@/components/ui';
import {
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
  EXPENSE_CATEGORY_DISPLAY,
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

  const close = () => {
    if (!submitting) onClose();
  };
  const receiptDescribedBy =
    [
      'exp-receipt-hint',
      receiptFile ? 'exp-receipt-selected' : null,
      receiptError ? 'exp-receipt-error' : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <Dialog
      open
      onClose={close}
      title={
        isEdit
          ? 'Edit Expense'
          : projectId
            ? 'New Project Expense'
            : 'New General Expense'
      }
      titleId="expense-dialog-title"
      size="md"
      closeDisabled={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {isEdit && current?.status === 'REJECTED' && (
          <Message tone="warning" role="status">
            Editing this rejected expense will send it back for approval.
          </Message>
        )}

        {submitError && <Message tone="error">{submitError}</Message>}

        <Field
          label="Description"
          htmlFor="exp-desc"
          required
          error={fieldErrors.description}
          errorId="exp-desc-error"
        >
          <Input
            id="exp-desc"
            type="text"
            maxLength={300}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Cement, 200 bags (Grade 42.5)"
            invalid={Boolean(fieldErrors.description)}
            aria-describedby={
              fieldErrors.description ? 'exp-desc-error' : undefined
            }
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Amount (RM)"
            htmlFor="exp-amount"
            required
            error={fieldErrors.amount}
            errorId="exp-amount-error"
          >
            <Input
              id="exp-amount"
              type="text"
              inputMode="decimal"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="font-mono tabular-nums"
              invalid={Boolean(fieldErrors.amount)}
              aria-describedby={fieldErrors.amount ? 'exp-amount-error' : undefined}
            />
          </Field>

          <Field
            label="Expense Date"
            htmlFor="exp-date"
            required
            error={fieldErrors.expenseDate}
            errorId="exp-date-error"
          >
            <Input
              id="exp-date"
              type="date"
              required
              max={getTodayISO()}
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              invalid={Boolean(fieldErrors.expenseDate)}
              aria-describedby={
                fieldErrors.expenseDate ? 'exp-date-error' : undefined
              }
            />
          </Field>
        </div>

        <Field
          label="Category"
          htmlFor="exp-cat"
          required
          error={fieldErrors.category}
          errorId="exp-cat-error"
        >
          <Select
            id="exp-cat"
            required
            value={category}
            onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
            invalid={Boolean(fieldErrors.category)}
            aria-describedby={fieldErrors.category ? 'exp-cat-error' : undefined}
          >
            {EXPENSE_CATEGORY_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {EXPENSE_CATEGORY_DISPLAY[opt]}
              </option>
            ))}
          </Select>
        </Field>

        <div>
          <Label htmlFor="exp-receipt" className="mb-2">
            Receipt
          </Label>

          {current?.receipt && !receiptFile && (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-card border border-outline bg-canvas py-2 pr-2 pl-4 text-sm text-body">
              <span className="flex min-w-0 items-center gap-2">
                <Paperclip aria-hidden="true" className="size-4 shrink-0 text-muted" />
                <span className="truncate">
                  Current: {current.receipt.fileName} (
                  {formatFileSize(current.receipt.sizeBytes)})
                </span>
              </span>
              <Button
                variant="danger-soft"
                size="compact"
                onClick={handleRemoveExistingReceipt}
                disabled={submitting}
              >
                Remove
              </Button>
            </div>
          )}

          <input
            id="exp-receipt"
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={handleFileChange}
            aria-invalid={receiptError ? true : undefined}
            aria-describedby={receiptDescribedBy}
            className="block w-full text-sm text-body file:mr-3 file:h-9 file:cursor-pointer file:rounded-control file:border file:border-outline file:bg-surface file:px-4 file:text-sm file:font-semibold file:text-brand-navy file:transition-colors hover:file:bg-canvas"
          />
          <FieldHint id="exp-receipt-hint">
            Optional. JPEG, PNG, WebP or PDF, max 5 MB.
          </FieldHint>
          {receiptFile && (
            <p id="exp-receipt-selected" className="mt-1 text-xs text-muted">
              Selected: {receiptFile.name} ({formatFileSize(receiptFile.size)})
            </p>
          )}
          <FieldError id="exp-receipt-error">{receiptError}</FieldError>
        </div>

        <div className={dialogClasses.footer}>
          <Button variant="secondary" onClick={close} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {submitting
              ? 'Saving…'
              : isEdit
                ? 'Save Changes'
                : 'Create Expense'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
