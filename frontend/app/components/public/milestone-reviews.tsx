'use client';

import { useCallback, useState, type FormEvent } from 'react';
import { Button, Card, Dialog, EmptyState, Field, Message, Select, SkeletonRows, Textarea } from '@/components/ui';
import { useStakeholderList } from '@/hooks/use-stakeholder-list';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { decideShare, fetchShareQueue } from '@/services/stakeholderUpdateService';
import {
  SHARE_LABELS,
  type MilestoneShareReview,
  type MilestoneShareStatus,
} from '@/types/stakeholder-updates';
import { MilestoneDetails } from './progress-details';

export default function MilestoneReviews() {
  const [status, setStatus] = useState<MilestoneShareStatus>('PENDING');
  return (
    <section aria-label="Milestone reviews" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Milestones</h2>
        <Select
          fieldSize="compact"
          aria-label="Share status"
          value={status}
          onChange={(event) => setStatus(event.target.value as MilestoneShareStatus)}
        >
          {Object.entries(SHARE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </Select>
      </div>
      <ReviewQueue key={status} status={status} />
    </section>
  );
}

function ReviewQueue({ status }: { status: MilestoneShareStatus }) {
  const load = useCallback(() => fetchShareQueue(status), [status]);
  const { rows, error, reload } = useStakeholderList(load);
  const [decision, setDecision] = useState<{
    share: MilestoneShareReview;
    approve: boolean;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);
  const removing = status === 'APPROVED';
  const rejectLabel = removing ? 'Remove from public page' : 'Reject';

  function review(share: MilestoneShareReview, approve: boolean) {
    setNotice(null);
    setReason('');
    setFormError('');
    setDecision({ share, approve });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision || busy) return;
    if (!decision.approve && !reason.trim()) {
      setFormError('Enter a reason.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const result = await decideShare(decision.share,
        decision.approve ? { action: 'approve' } : { action: 'reject', reason });
      setDecision(null);
      setNotice({ text: result.message, failed: false });
      reload();
    } catch (err) {
      if (err instanceof ApiError && (err.status === 409 || err.status === 404)) {
        // A second admin decided or the PM changed/withdrew the share.
        setDecision(null);
        setNotice({ text: err.message, failed: true });
        reload();
      } else {
        setFormError(err instanceof ApiError ? err.message : 'Unable to save your decision. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {notice && <Message tone={notice.failed ? 'error' : 'success'}>{notice.text}</Message>}
      {error ? (
        <Message action={<Button size="compact" variant="secondary" onClick={reload}>Try Again</Button>}>
          {error}
        </Message>
      ) : rows === null ? (
        <SkeletonRows label="Loading milestone shares…" />
      ) : !rows.length ? (
        <EmptyState title="No milestones with this status." />
      ) : rows.map((share) => (
        <Card as="article" key={share.milestoneId} className="space-y-4 wrap-anywhere">
          <header className="flex flex-wrap justify-between gap-3 border-b border-edge pb-4">
            <div>
              <h3 className="font-semibold text-brand-navy">{share.projectName}</h3>
              <p className="mt-1 text-sm text-muted">
                Project manager: {share.ownerName} · Requested {formatDateTime(share.requestedAt)}
              </p>
            </div>
            {status !== 'REJECTED' && (
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="danger-soft" onClick={() => review(share, false)}>{rejectLabel}</Button>
                {!removing && <Button onClick={() => review(share, true)}>Approve</Button>}
              </div>
            )}
          </header>
          <MilestoneDetails
            name={share.milestoneName}
            details={{
              status: share.publicStatus,
              targetDate: share.targetDate,
              completionPercent: share.completionPercent,
              nextAction: share.resolvedNextAction,
              responsibleName: share.responsibleName,
            }}
          />
          {share.decidedAt && (
            <p className="text-sm text-muted">
              {removing ? 'Approved' : 'Rejected'} by {share.decidedByName} · {formatDateTime(share.decidedAt)}
            </p>
          )}
          {share.rejectionReason && <p className="text-sm text-danger-text">Reason: {share.rejectionReason}</p>}
        </Card>
      ))}
      {decision && (
        <Dialog
          open
          title={decision.approve ? 'Approve milestone?' : rejectLabel}
          titleId="milestone-decision"
          description={`${decision.share.projectName} · ${decision.share.milestoneName}`}
          onClose={() => { if (!busy) setDecision(null); }}
          closeDisabled={busy}
        >
          <form onSubmit={submit} className="space-y-4">
            {decision.approve ? (
              <p className="text-sm">This publishes the milestone and its first update for anyone to see.</p>
            ) : (
              <>
                {removing && <p className="text-sm">This hides the milestone and all its updates and removes their pins.</p>}
                <Field
                  label="Reason"
                  htmlFor="milestone-reason"
                  required
                  hint={`Visible to the project manager. ${reason.length}/500`}
                  hintId="reason-hint"
                >
                  <Textarea
                    id="milestone-reason"
                    aria-describedby="reason-hint"
                    required
                    maxLength={500}
                    disabled={busy}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </Field>
              </>
            )}
            {formError && <Message>{formError}</Message>}
            <div className="flex flex-wrap justify-end gap-3">
              <Button variant="secondary" onClick={() => setDecision(null)} disabled={busy}>Cancel</Button>
              <Button type="submit" variant={decision.approve ? 'primary' : 'danger'} loading={busy}>
                {decision.approve ? 'Approve' : removing ? 'Remove' : 'Reject'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
