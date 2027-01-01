'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, RefreshCw, Send } from 'lucide-react';
import {
  Badge, Button, Card, CardHeader, Dialog, EmptyState, Field, Input, Message, SkeletonRows, Textarea,
} from '@/components/ui';
import { useEmailData } from '@/hooks/use-email-data';
import { ApiError } from '@/lib/api';
import {
  ANNOUNCEMENT_LIMIT, BODY_LIMIT, RECIPIENT_ROLES, SUBJECT_LIMIT,
  announcementInput, announcementsToday,
} from '@/lib/email-notifications';
import { formatDateTime } from '@/lib/format';
import { getTodayKualaLumpur } from '@/lib/tasks';
import { roleLabel } from '@/lib/user-admin';
import { fetchAnnouncements, sendAnnouncement } from '@/services/emailNotificationService';
import type { Announcement, AnnouncementInput } from '@/types/email-notifications';

type Draft = Required<AnnouncementInput>;

function audience(roles?: Draft['roles']) {
  return !roles || roles.length === RECIPIENT_ROLES.length ? 'All roles' : roles.map(roleLabel).join(', ');
}

export default function Announcements({ draft, onChange }: { draft: Draft; onChange: (next: Draft) => void }) {
  const { data: history, setData, error, reload } = useEmailData(fetchAnnouncements);
  const [today, setToday] = useState(() => getTodayKualaLumpur());
  const [limitDay, setLimitDay] = useState('');
  const [preview, setPreview] = useState<AnnouncementInput | null>(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState('');
  const [success, setSuccess] = useState('');

  // History counts are an indication. A concurrent send may use the last slot.
  const count = limitDay === today ? ANNOUNCEMENT_LIMIT : announcementsToday(history ?? [], today);
  const full = count >= ANNOUNCEMENT_LIMIT;

  useEffect(() => {
    const checkDay = () => setToday(getTodayKualaLumpur());
    const timer = window.setInterval(checkDay, 60_000);
    window.addEventListener('focus', checkDay);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checkDay);
    };
  }, []);

  function edit(change: Partial<Draft>) {
    setSuccess('');
    setFailure('');
    onChange({ ...draft, ...change });
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || full) return;
    setSuccess('');
    setFailure('');
    try {
      setPreview(announcementInput(draft.subject, draft.body, draft.roles));
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'Check the announcement and try again.');
    }
  }

  async function send() {
    if (!preview || sending || full) return;
    setSending(true);
    try {
      const result = await sendAnnouncement(preview);
      setData((items) => [result.data, ...(items ?? [])].slice(0, 50));
      setSuccess(result.message);
      onChange({ subject: '', body: '', roles: [...RECIPIENT_ROLES] });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ANNOUNCEMENT_LIMIT') {
        setLimitDay(getTodayKualaLumpur());
        reload();
      }
      setFailure(err instanceof Error ? err.message : 'Could not queue the announcement.');
    } finally {
      setSending(false);
      setPreview(null);
    }
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card className="min-w-0">
        <CardHeader
          title="New announcement"
          description="Only active users who have announcements turned on will receive this email."
          actions={
            <Badge tone={full ? 'warning' : 'info'} dot={false}>
              {history || full ? `${count} of ${ANNOUNCEMENT_LIMIT} today` : `Limit: ${ANNOUNCEMENT_LIMIT} per day`}
            </Badge>
          }
        />
        <form className="space-y-5" onSubmit={review}>
          <Field label="Subject" htmlFor="announcement-subject" required>
            <Input
              id="announcement-subject"
              value={draft.subject}
              onChange={(event) => edit({ subject: event.target.value })}
              maxLength={SUBJECT_LIMIT}
              required
            />
          </Field>
          <Field
            label="Message"
            htmlFor="announcement-body"
            required
            hint={`Plain text. Leave a blank line between paragraphs. ${draft.body.length}/5,000`}
            hintId="announcement-body-hint"
          >
            <Textarea
              id="announcement-body"
              aria-describedby="announcement-body-hint"
              value={draft.body}
              onChange={(event) => edit({ body: event.target.value })}
              maxLength={BODY_LIMIT}
              rows={6}
              required
            />
          </Field>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Recipient roles</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {RECIPIENT_ROLES.map((role) => (
                <label
                  key={role}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-tile border border-edge px-3 text-sm has-checked:border-outline has-checked:bg-canvas"
                >
                  <input
                    type="checkbox"
                    checked={draft.roles.includes(role)}
                    onChange={(event) => edit({
                      roles: event.target.checked
                        ? [...draft.roles, role]
                        : draft.roles.filter((selected) => selected !== role),
                    })}
                    className="size-4 accent-brand-navy"
                  />
                  {roleLabel(role)}
                </label>
              ))}
            </div>
          </fieldset>
          {failure && <Message>{failure}</Message>}
          {success && <Message tone="success">{success}</Message>}
          {full && !failure && <Message tone="warning">The daily limit has been reached. Try again tomorrow.</Message>}
          <div className="flex justify-end">
            <Button type="submit" icon={<Send aria-hidden="true" />} disabled={full || sending || !history}>
              Review announcement
            </Button>
          </div>
        </form>
      </Card>
      <Card className="min-w-0">
        <CardHeader
          title="Send history"
          actions={
            <Button variant="secondary" size="compact" onClick={reload} disabled={(!history && !error) || sending}
              icon={<RefreshCw aria-hidden="true" />}>Refresh</Button>
          }
        />
        {error ? (
          <Message>{error.message}</Message>
        ) : !history ? (
          <SkeletonRows label="Loading announcement history…" />
        ) : history.length === 0 ? (
          <EmptyState title="No announcements yet." />
        ) : (
          <ol className="divide-y divide-edge">
            {history.map((item) => <HistoryItem key={item.id} item={item} />)}
          </ol>
        )}
      </Card>
      {preview && (
        <Dialog
          open
          title="Review announcement"
          titleId="announcement-review"
          description={`Recipients: ${audience(preview.roles)}`}
          onClose={() => { if (!sending) setPreview(null); }}
          closeDisabled={sending}
          footer={(
            <>
              <Button variant="secondary" onClick={() => setPreview(null)} disabled={sending}>Edit</Button>
              <Button icon={<Send aria-hidden="true" />} loading={sending} onClick={() => void send()}>Send announcement</Button>
            </>
          )}
        >
          <p className="font-semibold wrap-anywhere text-ink">{preview.subject}</p>
          <p className="mt-3 text-sm wrap-anywhere whitespace-pre-wrap">{preview.body}</p>
        </Dialog>
      )}
    </div>
  );
}

function HistoryItem({ item }: { item: Announcement }) {
  return (
    <li className="py-4 wrap-anywhere first:pt-0 last:pb-0">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
          <span>
            <span className="block font-semibold text-ink">{item.subject}</span>
            <span className="mt-1 block text-xs text-muted">
              {item.sentByName} · <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
            </span>
          </span>
          <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-brand-navy group-open:rotate-180" />
        </summary>
        <p className="mt-3 rounded-tile bg-canvas p-3 text-sm whitespace-pre-wrap">{item.body}</p>
      </details>
      <p className="mt-3 text-sm">{audience(item.roles)} · {item.recipientCount} {item.recipientCount === 1 ? 'recipient' : 'recipients'}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Badge tone="info">{item.delivery.queued} queued</Badge>
        <Badge tone="success">{item.delivery.sent} sent</Badge>
        <Badge tone={item.delivery.failed ? 'danger' : 'neutral'}>{item.delivery.failed} failed</Badge>
      </div>
    </li>
  );
}
