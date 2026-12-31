'use client';

import { useCallback, useEffect, useReducer, useState } from 'react';
import { ArrowDown, ArrowUp, Lock, Paperclip, Plus } from 'lucide-react';
import {
  Badge,
  Button,
  ListPanel,
  CategoryBadge,
  Dialog,
  EmptyState,
  Message,
  Select,
  SkeletonRows,
  linkClasses,
  tableClasses,
  tileClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDate } from '@/lib/format';
import { CATEGORY_BADGE, EXPENSE_STATUS_TONE, TONE_TEXT } from '@/lib/tones';
import {
  EXPENSE_CATEGORY_OPTIONS,
  type Expense,
  type ExpenseCategory,
  type ExpenseStatus,
} from '@/types/expenses';
import {
  deleteExpense,
  fetchAttachmentBlob,
  fetchGeneralExpenses,
  fetchProjectExpenses,
} from '@/services/expenseService';
import {
  canEditExpense,
  expenseFeedbackReducer,
  INITIAL_EXPENSE_FEEDBACK,
  isConflictError,
  formatRM,
  EXPENSE_CATEGORY_BADGE_INDEX,
  EXPENSE_CATEGORY_DISPLAY,
  EXPENSE_STATUS_DISPLAY,
} from '@/lib/expenses';
import { ExpenseFormDialog } from './expense-form-dialog';

const EXPENSE_STATUS_ORDER: readonly ExpenseStatus[] = [
  'PENDING',
  'APPROVED',
  'REJECTED',
];

/** Category label in its stable categorical colour (CATEGORY_BADGE). */
export function ExpenseCategoryBadge({
  category,
}: {
  category: ExpenseCategory;
}) {
  return (
    <CategoryBadge
      classes={CATEGORY_BADGE[EXPENSE_CATEGORY_BADGE_INDEX[category]]}
    >
      {EXPENSE_CATEGORY_DISPLAY[category]}
    </CategoryBadge>
  );
}

/** Inline "Receipt" link that opens the receipt preview. */
export function ReceiptLink({
  fileName,
  onClick,
}: {
  fileName: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={fileName}
      className={cx('inline-flex items-center gap-1 text-xs', linkClasses)}
    >
      <Paperclip aria-hidden="true" className="size-4" />
      Receipt<span className="sr-only"> {fileName}</span>
    </button>
  );
}

export interface ReceiptPreview {
  url: string;
  mimeType: string;
  fileName: string;
}

/** Image or PDF receipt in a wide dialog. */
export function ReceiptPreviewDialog({
  preview,
  onClose,
}: {
  preview: ReceiptPreview | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={preview !== null}
      onClose={onClose}
      title={<span className="block truncate">{preview?.fileName}</span>}
      titleId="receipt-preview-title"
      size="lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {preview ? (
        preview.mimeType.startsWith('image/') ? (
          // eslint-disable-next-line @next/next/no-img-element -- blob: URL from the API; next/image cannot optimise it
          <img
            src={preview.url}
            alt={preview.fileName}
            className="max-h-[70vh] w-full rounded-tile object-contain"
          />
        ) : (
          <iframe
            src={preview.url}
            title={preview.fileName}
            className="h-[70vh] w-full rounded-tile border border-edge"
          />
        )
      ) : null}
    </Dialog>
  );
}

interface ProjectExpensesSectionProps {
  projectId?: string | null; // null/undefined = Admin general expenses mode
  title?: string;
  /** Called after every successful create, edit, delete, receipt upload or receipt removal. */
  onChanged?: () => void;
}

export function ProjectExpensesSection({
  projectId = null,
  title = 'Expenses',
  onChanged,
}: ProjectExpensesSectionProps) {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  // The key of the request whose result is in `expenses`; any mismatch means loading.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [feedback, dispatch] = useReducer(
    expenseFeedbackReducer,
    INITIAL_EXPENSE_FEEDBACK,
  );
  const [toast, setToast] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<ExpenseStatus | ''>('');
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | ''>(
    '',
  );
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const [reloadTick, setReloadTick] = useState(0);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [receiptPreview, setReceiptPreview] = useState<ReceiptPreview | null>(
    null,
  );

  const loadExpenses = useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  const requestKey = JSON.stringify([
    projectId,
    statusFilter,
    categoryFilter,
    order,
    reloadTick,
  ]);
  // Loading from the first render of a new filter, so an old list never shows under it.
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    const filters = {
      status: statusFilter || undefined,
      category: categoryFilter || undefined,
      order,
    };

    const request = projectId
      ? fetchProjectExpenses(projectId, filters)
      : fetchGeneralExpenses(filters);

    request
      .then((data) => {
        if (!active) return;
        setExpenses(data);
        dispatch({ type: 'load-succeeded' });
        setLoadedKey(requestKey);
      })
      .catch((err) => {
        if (!active) return;
        dispatch({
          type: 'load-failed',
          message:
            err instanceof Error ? err.message : 'Failed to load expenses.',
        });
        setExpenses([]);
        setLoadedKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [projectId, statusFilter, categoryFilter, order, reloadTick, requestKey]);

  useEffect(() => {
    return () => {
      if (receiptPreview?.url) URL.revokeObjectURL(receiptPreview.url);
    };
  }, [receiptPreview]);

  function handleSaved(_expense: Expense, message: string) {
    setToast(message);
    loadExpenses();
    onChanged?.();
  }

  async function handleDelete(expense: Expense) {
    dispatch({ type: 'action-started' });
    setToast(null);
    setDeleting(true);
    try {
      const res = await deleteExpense(expense.id);
      setToast(res.message);
      loadExpenses();
      onChanged?.();
    } catch (err) {
      dispatch({
        type: 'action-failed',
        message:
          err instanceof Error ? err.message : 'Failed to delete expense.',
      });
      // 409 (e.g. EXPENSE_LOCKED): the row is stale, reload so it loses Edit and Delete.
      if (isConflictError(err)) {
        loadExpenses();
        onChanged?.();
      }
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  }

  async function handleViewReceipt(expense: Expense) {
    if (!expense.receipt) return;
    try {
      const { blob, mimeType } = await fetchAttachmentBlob(expense.receipt.id);
      const url = URL.createObjectURL(blob);
      setReceiptPreview({
        url,
        mimeType,
        fileName: expense.receipt.fileName,
      });
    } catch (err) {
      dispatch({
        type: 'action-failed',
        message: err instanceof Error ? err.message : 'Could not load receipt.',
      });
    }
  }

  function closeReceiptPreview() {
    if (receiptPreview?.url) URL.revokeObjectURL(receiptPreview.url);
    setReceiptPreview(null);
  }

  function openCreate() {
    setEditingExpense(null);
    setDialogOpen(true);
  }

  function openEdit(expense: Expense) {
    setEditingExpense(expense);
    setDialogOpen(true);
  }

  const hasFilters = statusFilter !== '' || categoryFilter !== '';
  const headingId = `expenses-heading-${projectId ?? 'general'}`;

  return (
    <ListPanel
      title={title}
      headingId={headingId}
      description={
        loading
          ? 'Loading expenses…'
          : `${expenses.length} ${expenses.length === 1 ? 'expense' : 'expenses'}${hasFilters ? ' match your filters.' : ' recorded.'}`
      }
      toolbar={
        <>
          <Select
            fieldSize="compact"
            wrapperClassName="w-full sm:w-44"
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as ExpenseStatus | '')
            }
          >
            <option value="">All Statuses</option>
            {EXPENSE_STATUS_ORDER.map((status) => (
              <option key={status} value={status}>
                {EXPENSE_STATUS_DISPLAY[status]}
              </option>
            ))}
          </Select>

          <Select
            fieldSize="compact"
            wrapperClassName="w-full sm:w-56"
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as ExpenseCategory | '')
            }
          >
            <option value="">All Categories</option>
            {EXPENSE_CATEGORY_OPTIONS.map((cat) => (
              <option key={cat} value={cat}>
                {EXPENSE_CATEGORY_DISPLAY[cat]}
              </option>
            ))}
          </Select>

          <Button
            variant="secondary"
            size="compact"
            icon={
              order === 'desc' ? (
                <ArrowDown aria-hidden="true" />
              ) : (
                <ArrowUp aria-hidden="true" />
              )
            }
            onClick={() =>
              setOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))
            }
          >
            Date: {order === 'desc' ? 'Newest First' : 'Oldest First'}
          </Button>

          <Button icon={<Plus aria-hidden="true" />} onClick={openCreate}>
            New Expense
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {toast && (
          <Message
            tone="success"
            action={
              <Button
                variant="ghost"
                size="compact"
                className="-my-2"
                onClick={() => setToast(null)}
              >
                Dismiss
              </Button>
            }
          >
            {toast}
          </Message>
        )}

        {feedback.loadError && (
          <Message
            tone="error"
            action={
              <Button
                variant="secondary"
                size="compact"
                className="-my-2"
                onClick={loadExpenses}
              >
                Try Again
              </Button>
            }
          >
            {feedback.loadError}
          </Message>
        )}

        {feedback.actionError && (
          <Message
            tone="error"
            action={
              <Button
                variant="ghost"
                size="compact"
                className="-my-2"
                onClick={() => dispatch({ type: 'dismiss' })}
              >
                Dismiss
              </Button>
            }
          >
            {feedback.actionError}
          </Message>
        )}

        {loading ? (
          <SkeletonRows label="Loading expenses…" rows={4} />
        ) : expenses.length === 0 ? (
          hasFilters ? (
            <EmptyState
              title="No Matching Expenses"
              description="No expenses match these filters."
            />
          ) : (
            <EmptyState
              title="No Expenses Yet"
              description="No expenses recorded yet."
              action={
                <Button icon={<Plus aria-hidden="true" />} onClick={openCreate}>
                  New Expense
                </Button>
              }
            />
          )
        ) : (
          <>
            {/* Desktop Table */}
            <div className={cx(tableClasses.bleed, 'hidden md:block')}>
              <table className={tableClasses.table}>
                <thead>
                  <tr className={tableClasses.headRow}>
                    <th scope="col" className={cx(tableClasses.th, 'pl-6')}>
                      Date
                    </th>
                    <th scope="col" className={tableClasses.th}>
                      Expense
                    </th>
                    <th
                      scope="col"
                      className={cx(tableClasses.th, 'text-right')}
                    >
                      Amount
                    </th>
                    <th scope="col" className={tableClasses.th}>
                      Status
                    </th>
                    <th
                      scope="col"
                      className={cx(tableClasses.th, 'pr-6 text-right')}
                    >
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((exp) => {
                    const editable = canEditExpense(exp);
                    return (
                      <tr key={exp.id} className={tableClasses.row}>
                        <td
                          className={cx(
                            tableClasses.td,
                            'whitespace-nowrap pl-6 font-mono',
                          )}
                        >
                          {formatDate(exp.expenseDate)}
                        </td>
                        <td className={cx(tableClasses.td, 'min-w-64')}>
                          <div className="font-medium text-ink">
                            {exp.description}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                            <ExpenseCategoryBadge category={exp.category} />
                            {exp.receipt && (
                              <ReceiptLink
                                fileName={exp.receipt.fileName}
                                onClick={() => handleViewReceipt(exp)}
                              />
                            )}
                          </div>
                          {exp.status === 'REJECTED' &&
                            exp.rejectionReason && (
                              <div
                                className={cx(
                                  'mt-1.5 text-xs',
                                  TONE_TEXT.danger,
                                )}
                              >
                                Reason: {exp.rejectionReason}
                              </div>
                            )}
                        </td>
                        <td
                          className={cx(
                            tableClasses.td,
                            tableClasses.numeric,
                            'whitespace-nowrap font-medium text-ink',
                          )}
                        >
                          {formatRM(exp.amount)}
                        </td>
                        <td className={tableClasses.td}>
                          <Badge tone={EXPENSE_STATUS_TONE[exp.status]}>
                            {EXPENSE_STATUS_DISPLAY[exp.status]}
                          </Badge>
                        </td>
                        <td
                          className={cx(
                            tableClasses.td,
                            'whitespace-nowrap pr-6 text-right',
                          )}
                        >
                          {editable ? (
                            <div className="inline-flex gap-2">
                              <Button
                                variant="secondary"
                                size="compact"
                                onClick={() => openEdit(exp)}
                              >
                                Edit
                              </Button>
                              <Button
                                variant="danger-soft"
                                size="compact"
                                onClick={() => setDeleteTarget(exp)}
                              >
                                Delete
                              </Button>
                            </div>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1.5 text-xs text-muted"
                              title="Approved expenses are locked"
                            >
                              <Lock aria-hidden="true" className="size-4" />
                              Locked
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <ul className="space-y-3 md:hidden">
              {expenses.map((exp) => {
                const editable = canEditExpense(exp);
                return (
                  <li
                    key={exp.id}
                    className={tileClasses()}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-ink">
                          {exp.description}
                        </p>
                        <p className="mt-1 font-mono text-xs text-muted">
                          {formatDate(exp.expenseDate)}
                        </p>
                      </div>
                      <p className="shrink-0 font-mono font-semibold tabular-nums text-ink">
                        {formatRM(exp.amount)}
                      </p>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Badge tone={EXPENSE_STATUS_TONE[exp.status]}>
                        {EXPENSE_STATUS_DISPLAY[exp.status]}
                      </Badge>
                      <ExpenseCategoryBadge category={exp.category} />
                    </div>
                    {exp.status === 'REJECTED' && exp.rejectionReason && (
                      <p className={cx('mt-2 text-xs', TONE_TEXT.danger)}>
                        Reason: {exp.rejectionReason}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                      {exp.receipt && (
                        <Button
                          variant="ghost"
                          size="compact"
                          onClick={() => handleViewReceipt(exp)}
                        >
                          Receipt
                        </Button>
                      )}
                      {editable ? (
                        <>
                          <Button
                            variant="secondary"
                            size="compact"
                            onClick={() => openEdit(exp)}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="danger-soft"
                            size="compact"
                            onClick={() => setDeleteTarget(exp)}
                          >
                            Delete
                          </Button>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                          <Lock aria-hidden="true" className="size-4" />
                          Locked
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      <ExpenseFormDialog
        key={`${dialogOpen}-${editingExpense?.id ?? 'new'}`}
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSaved={handleSaved}
        onConflict={() => {
          loadExpenses();
          onChanged?.();
        }}
        projectId={projectId}
        expense={editingExpense}
      />

      <Dialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="Delete Expense?"
        titleId="delete-expense-title"
        description={
          deleteTarget
            ? `“${deleteTarget.description}” will be removed. This can’t be undone.`
            : undefined
        }
        size="sm"
        role="alertdialog"
        closeDisabled={deleting}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={() => {
                if (deleteTarget) void handleDelete(deleteTarget);
              }}
            >
              {deleting ? 'Deleting…' : 'Delete Expense'}
            </Button>
          </>
        }
      />

      <ReceiptPreviewDialog
        preview={receiptPreview}
        onClose={closeReceiptPreview}
      />
    </ListPanel>
  );
}
