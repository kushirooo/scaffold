'use client';

import { useCallback, useEffect, useReducer, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Badge,
  Button,
  ListPanel,
  Dialog,
  EmptyState,
  Field,
  Message,
  Segmented,
  SkeletonRows,
  Textarea,
  tableClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDate, formatDateTime } from '@/lib/format';
import {
  BUDGET_ALERT_TONE,
  EXPENSE_STATUS_TONE,
  TONE_TEXT,
} from '@/lib/tones';
import {
  BUDGET_ALERT_LEVEL_LABELS,
  type ExpenseApprovalItem,
  type ExpenseStatus,
} from '@/types/expenses';
import {
  approveExpense,
  fetchApprovalQueue,
  fetchAttachmentBlob,
  rejectExpense,
} from '@/services/expenseService';
import {
  expenseFeedbackReducer,
  INITIAL_EXPENSE_FEEDBACK,
  isConflictError,
  formatRM,
  EXPENSE_STATUS_DISPLAY,
  validateRejectionReason,
} from '@/lib/expenses';
import {
  ExpenseCategoryBadge,
  ReceiptLink,
  ReceiptPreviewDialog,
  type ReceiptPreview,
} from './project-expenses-section';

const QUEUE_STATUSES: ExpenseStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];

export function AdminApprovalQueue() {
  const [items, setItems] = useState<ExpenseApprovalItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<ExpenseStatus>('PENDING');
  // The key of the request whose result is in `items`; any mismatch means loading.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [feedback, dispatch] = useReducer(
    expenseFeedbackReducer,
    INITIAL_EXPENSE_FEEDBACK,
  );
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [rejectTarget, setRejectTarget] = useState<ExpenseApprovalItem | null>(
    null,
  );
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const [receiptPreview, setReceiptPreview] = useState<ReceiptPreview | null>(
    null,
  );

  const loadQueue = useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  const requestKey = `${statusFilter}:${reloadTick}`;
  // Loading from the first render of a new filter, so an old list never shows under it.
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    fetchApprovalQueue({ status: statusFilter })
      .then((data) => {
        if (!active) return;
        setItems(data);
        dispatch({ type: 'load-succeeded' });
        setLoadedKey(requestKey);
      })
      .catch((err) => {
        if (!active) return;
        dispatch({
          type: 'load-failed',
          message:
            err instanceof Error
              ? err.message
              : 'Failed to load approval queue.',
        });
        setItems([]);
        setLoadedKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [statusFilter, reloadTick, requestKey]);

  useEffect(() => {
    return () => {
      if (receiptPreview?.url) URL.revokeObjectURL(receiptPreview.url);
    };
  }, [receiptPreview]);

  async function handleApprove(item: ExpenseApprovalItem) {
    setBusyId(item.id);
    dispatch({ type: 'action-started' });
    setToast(null);
    try {
      const res = await approveExpense(item.id, {
        expectedUpdatedAt: item.updatedAt,
      });
      setToast(res.message);
      loadQueue();
    } catch (err) {
      dispatch({
        type: 'action-failed',
        message:
          err instanceof Error
            ? err.message
            : 'Could not approve expense. It may have changed—please reload.',
      });
      // On 409 the cached updatedAt is stale; reload the queue either way.
      loadQueue();
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmReject() {
    if (!rejectTarget) return;
    const validationErr = validateRejectionReason(rejectReason);
    if (validationErr) {
      setRejectError(validationErr);
      return;
    }

    setBusyId(rejectTarget.id);
    setRejectError(null);
    dispatch({ type: 'action-started' });
    setToast(null);
    try {
      const res = await rejectExpense(rejectTarget.id, {
        expectedUpdatedAt: rejectTarget.updatedAt,
        reason: rejectReason.trim(),
      });
      setToast(res.message);
      setRejectTarget(null);
      setRejectReason('');
      loadQueue();
    } catch (err) {
      if (isConflictError(err)) {
        // Another admin decided it, or the PM edited it: drop the stale modal,
        // show the backend message on the page and reload the queue.
        setRejectTarget(null);
        setRejectReason('');
        dispatch({
          type: 'action-failed',
          message: err instanceof Error ? err.message : 'Expense changed.',
        });
      } else {
        setRejectError(
          err instanceof Error
            ? err.message
            : 'Could not reject expense. It may have changed—please reload.',
        );
      }
      loadQueue();
    } finally {
      setBusyId(null);
    }
  }

  async function handleViewReceipt(item: ExpenseApprovalItem) {
    if (!item.receipt) return;
    try {
      const { blob, mimeType } = await fetchAttachmentBlob(item.receipt.id);
      const url = URL.createObjectURL(blob);
      setReceiptPreview({
        url,
        mimeType,
        fileName: item.receipt.fileName,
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

  function closeRejectDialog() {
    if (rejectTarget && busyId === rejectTarget.id) return;
    setRejectTarget(null);
  }

  const rejecting = rejectTarget !== null && busyId === rejectTarget.id;

  return (
    <ListPanel
      title="Expense Approvals"
      headingId="expense-approvals-heading"
      description={
        loading
          ? 'Loading approval queue…'
          : `${items.length} ${EXPENSE_STATUS_DISPLAY[statusFilter].toLowerCase()} ${items.length === 1 ? 'expense' : 'expenses'}.`
      }
      toolbar={
        <>
          <Segmented
            label="Filter approvals by status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={QUEUE_STATUSES.map((st) => ({
              value: st,
              label: EXPENSE_STATUS_DISPLAY[st],
            }))}
          />
          <Button
            variant="secondary"
            size="compact"
            icon={<RefreshCw aria-hidden="true" />}
            onClick={loadQueue}
            disabled={loading}
          >
            Refresh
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
                onClick={loadQueue}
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
          <SkeletonRows label="Loading approval queue…" rows={4} />
        ) : items.length === 0 ? (
          <EmptyState
            title={`No ${EXPENSE_STATUS_DISPLAY[statusFilter]} Expenses`}
            description={`No ${EXPENSE_STATUS_DISPLAY[statusFilter].toLowerCase()} expenses found.`}
          />
        ) : (
          <div className={tableClasses.bleed}>
            <table className={tableClasses.table}>
              <thead>
                <tr className={tableClasses.headRow}>
                  <th scope="col" className={cx(tableClasses.th, 'pl-6')}>
                    Date
                  </th>
                  <th scope="col" className={tableClasses.th}>
                    Expense
                  </th>
                  <th scope="col" className={tableClasses.th}>
                    Project
                  </th>
                  <th scope="col" className={cx(tableClasses.th, 'text-right')}>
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
                {items.map((item) => {
                  const isBusy = busyId === item.id;
                  return (
                    <tr key={item.id} className={tableClasses.row}>
                      <td
                        className={cx(
                          tableClasses.td,
                          'whitespace-nowrap pl-6 font-mono',
                        )}
                      >
                        {formatDate(item.expenseDate)}
                      </td>
                      <td className={cx(tableClasses.td, 'min-w-64 max-w-sm')}>
                        <p className="font-medium text-ink">
                          {item.description}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Submitted by {item.submittedByName}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <ExpenseCategoryBadge category={item.category} />
                          {item.receipt ? (
                            <ReceiptLink
                              fileName={item.receipt.fileName}
                              onClick={() => handleViewReceipt(item)}
                            />
                          ) : (
                            <span className="text-xs text-muted">
                              No receipt attached
                            </span>
                          )}
                        </div>
                        {item.status === 'REJECTED' && item.rejectionReason && (
                          <p className={cx('mt-1 text-xs', TONE_TEXT.danger)}>
                            Rejection reason: {item.rejectionReason}
                          </p>
                        )}
                        {item.decidedByName && item.decidedAt && (
                          <p className="mt-1 text-xs text-muted">
                            Decided by {item.decidedByName} on{' '}
                            {formatDateTime(item.decidedAt)}
                          </p>
                        )}
                      </td>
                      <td className={tableClasses.td}>
                        {item.project ? (
                          <div className="min-w-56">
                            <p className="font-medium text-ink">
                              {item.project.name}
                            </p>
                            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 text-xs">
                              <dt className="text-muted">Budget</dt>
                              <dd className="text-right font-mono tabular-nums">
                                {formatRM(item.project.budget)}
                              </dd>
                              <dt className="text-muted">Spent</dt>
                              <dd className="text-right font-mono tabular-nums">
                                {formatRM(item.project.spent)}
                              </dd>
                              <dt className="text-muted">Remaining</dt>
                              <dd className="text-right font-mono tabular-nums">
                                {formatRM(item.project.remaining)}
                              </dd>
                              <dt className="text-muted">Alert</dt>
                              <dd
                                className={cx(
                                  'text-right font-medium',
                                  TONE_TEXT[
                                    BUDGET_ALERT_TONE[item.project.alertLevel]
                                  ],
                                )}
                              >
                                {
                                  BUDGET_ALERT_LEVEL_LABELS[
                                    item.project.alertLevel
                                  ]
                                }
                              </dd>
                            </dl>
                          </div>
                        ) : (
                          <span className="text-muted">
                            General Expense (Admin)
                          </span>
                        )}
                      </td>
                      <td
                        className={cx(
                          tableClasses.td,
                          tableClasses.numeric,
                          'whitespace-nowrap font-semibold text-ink',
                        )}
                      >
                        {formatRM(item.amount)}
                      </td>
                      <td className={tableClasses.td}>
                        <Badge tone={EXPENSE_STATUS_TONE[item.status]}>
                          {EXPENSE_STATUS_DISPLAY[item.status]}
                        </Badge>
                      </td>
                      <td
                        className={cx(
                          tableClasses.td,
                          'whitespace-nowrap pr-6 text-right',
                        )}
                      >
                        {item.status === 'PENDING' ? (
                          <div className="inline-flex gap-2">
                            <Button
                              variant="danger-soft"
                              size="compact"
                              disabled={isBusy}
                              onClick={() => {
                                setRejectTarget(item);
                                setRejectReason('');
                                setRejectError(null);
                              }}
                            >
                              Reject
                            </Button>
                            <Button
                              size="compact"
                              loading={isBusy && !rejecting}
                              disabled={isBusy}
                              onClick={() => handleApprove(item)}
                            >
                              {isBusy && !rejecting ? 'Approving…' : 'Approve'}
                            </Button>
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Reject Reason Modal */}
      <Dialog
        open={rejectTarget !== null}
        onClose={closeRejectDialog}
        title="Reject Expense"
        titleId="reject-expense-title"
        description={
          rejectTarget
            ? `${rejectTarget.description} (${formatRM(rejectTarget.amount)})`
            : undefined
        }
        size="sm"
        closeDisabled={rejecting}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={rejecting}
              onClick={closeRejectDialog}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={rejecting}
              onClick={handleConfirmReject}
            >
              {rejecting ? 'Rejecting…' : 'Reject Expense'}
            </Button>
          </>
        }
      >
        <Field
          label="Reason for Rejection"
          htmlFor="reject-reason"
          required
          error={rejectError}
          errorId="reject-reason-error"
        >
          <Textarea
            id="reject-reason"
            rows={3}
            maxLength={500}
            required
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Explain why this expense is rejected…"
            invalid={Boolean(rejectError)}
            aria-describedby={rejectError ? 'reject-reason-error' : undefined}
          />
        </Field>
      </Dialog>

      <ReceiptPreviewDialog
        preview={receiptPreview}
        onClose={closeReceiptPreview}
      />
    </ListPanel>
  );
}
