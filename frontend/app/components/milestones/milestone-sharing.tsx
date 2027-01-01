'use client';

import { useState, type FormEvent } from 'react';
import { Globe } from 'lucide-react';
import { Badge, Button, Dialog, Field, Message, Select, Textarea } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { containsContactOrId } from '@/lib/stakeholder-updates';
import { shareMilestone, withdrawShare } from '@/services/stakeholderUpdateService';
import { SHARE_LABELS, type MilestoneShare } from '@/types/stakeholder-updates';
import type { Milestone } from '@/types/milestone';
import type { ProjectMember } from '@/types/project';

interface Props {
  milestone: Milestone;
  members: ProjectMember[];
  share?: MilestoneShare;
  onChanged: (updated: MilestoneShare | null) => void;
}

const SHARE_TONE = { APPROVED: 'success', PENDING: 'warning', REJECTED: 'danger' } as const;

export default function MilestoneSharing({ milestone, members, share, onChanged }: Props) {
  const [dialog, setDialog] = useState<'share' | 'withdraw' | null>(null);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [nextAction, setNextAction] = useState('');
  const [responsibleId, setResponsibleId] = useState('');
  const withdraw = dialog === 'withdraw';
  const editing = share && share.status !== 'REJECTED';
  const label = editing ? 'Edit sharing details' : 'Share on public page';

  function open(mode: 'share' | 'withdraw') {
    setError('');
    setSuccess('');
    setNextAction(share?.nextAction ?? '');
    const selected = members.find((member) => member.userId === share?.responsibleId);
    setResponsibleId(selected?.userId ?? '');
    setDialog(mode);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!withdraw && containsContactOrId(nextAction)) {
      setError('Remove email addresses and identifiers from the public next action.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      if (withdraw) {
        const result = await withdrawShare(milestone.id);
        onChanged(null);
        setSuccess(result.message);
      } else {
        const result = await shareMilestone(milestone.id, { nextAction, responsibleId });
        onChanged(result.data);
        setSuccess(result.message);
      }
      setDialog(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save sharing changes. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-3 border-t border-edge pt-3 print:hidden">
      {share && (
        <div className="space-y-1 text-sm wrap-anywhere">
          <Badge tone={SHARE_TONE[share.status]}>{SHARE_LABELS[share.status]}</Badge>
          {share.rejectionReason && <p className="text-danger-text">Rejected: {share.rejectionReason}</p>}
          <p>{share.resolvedNextAction}</p>
          <p className="text-muted">Responsible person: {share.responsibleName}</p>
        </div>
      )}
      {success && <Message tone="success">{success}</Message>}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="compact" variant="secondary" icon={<Globe aria-hidden="true" />} onClick={() => open('share')}>
          {label}
        </Button>
        {share && (
          <Button size="compact" variant="danger-soft" onClick={() => open('withdraw')}>Withdraw</Button>
        )}
      </div>
      <Dialog
        open={dialog !== null}
        titleId={`sharing-${milestone.id}`}
        title={withdraw ? 'Withdraw milestone?' : label}
        description={milestone.name}
        size={withdraw ? 'sm' : 'md'}
        onClose={() => { if (!busy) setDialog(null); }}
        closeDisabled={busy}
      >
        <form className="space-y-4 text-sm" onSubmit={submit}>
          {withdraw ? (
            <p>This removes the share request, hides the milestone and its updates, and clears any pins.</p>
          ) : (
            <>
              <p>
                {share?.status === 'APPROVED'
                  ? 'Changes are published immediately.'
                  : 'An admin must approve this milestone before it appears publicly.'}
                {' '}Only include information suitable for the public page.
              </p>
              <Field
                label="Next action (optional)"
                htmlFor="share-next-action"
                hint={`Leave blank for an automatic next step. ${nextAction.length}/200`}
                hintId="share-next-hint"
              >
                <Textarea
                  id="share-next-action"
                  aria-describedby="share-next-hint"
                  value={nextAction}
                  onChange={(event) => setNextAction(event.target.value)}
                  maxLength={200}
                  disabled={busy}
                />
              </Field>
              <Field label="Responsible person (optional)" htmlFor="share-responsible">
                <Select
                  id="share-responsible"
                  value={responsibleId}
                  disabled={busy}
                  onChange={(event) => setResponsibleId(event.target.value)}
                >
                  <option value="">Project owner (default)</option>
                  {members.map((member) => (
                    <option key={member.userId} value={member.userId}>{member.name}</option>
                  ))}
                </Select>
              </Field>
            </>
          )}
          {error && <Message>{error}</Message>}
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" disabled={busy} onClick={() => setDialog(null)}>Cancel</Button>
            <Button type="submit" variant={withdraw ? 'danger' : 'primary'} loading={busy}>
              {withdraw ? 'Withdraw' : editing ? 'Save changes' : 'Send for approval'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
