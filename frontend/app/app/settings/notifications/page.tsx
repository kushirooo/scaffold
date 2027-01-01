'use client';

import { useState, type FormEvent } from 'react';
import { Bell, Mail } from 'lucide-react';
import { useSession } from '@/components/session-provider';
import { Badge, Button, Card, Message, PageHeader, SkeletonRows, pageContainerClasses } from '@/components/ui';
import { useEmailData } from '@/hooks/use-email-data';
import { defaultChoices, preferenceChanges, visibleTopics, type PreferenceDraft } from '@/lib/email-notifications';
import { fetchEmailPreferences, saveEmailPreferences } from '@/services/emailNotificationService';
import type { SystemRole } from '@/types/auth';

export default function NotificationSettingsPage() {
  const { user } = useSession();
  return (
    <main className={pageContainerClasses}>
      <div className="mx-auto max-w-3xl pb-16">
        <PageHeader title="Notification settings" />
        {user && <Preferences key={user.id} role={user.role} />}
      </div>
    </main>
  );
}

function Preferences({ role }: { role: SystemRole }) {
  const { data, setData, error, reload } = useEmailData(fetchEmailPreferences);
  const [draft, setDraft] = useState<PreferenceDraft>({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; failed: boolean } | null>(null);

  if (error) {
    return (
      <Message action={<Button size="compact" variant="secondary" onClick={reload}>Try again</Button>}>
        {error.message}
      </Message>
    );
  }
  if (!data) return <SkeletonRows label="Loading notification settings…" />;

  const topics = visibleTopics(data.topics, role);
  const changes = preferenceChanges(topics, draft);
  const dirty = Object.keys(changes).length > 0;
  const count = topics.filter(({ topic, enabled }) => draft[topic] ?? enabled).length;
  const atDefaults = topics.every((item) => (draft[item.topic] ?? item.enabled) === item.defaultEnabled);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !dirty) return;
    setSaving(true);
    setFeedback(null);
    try {
      const response = await saveEmailPreferences(changes);
      setData(response.data);
      setDraft({});
      setFeedback({ text: response.message, failed: false });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Could not save your settings.', failed: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card padded={false}>
      <form onSubmit={save}>
        <div className="space-y-3 border-b border-edge p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xl font-semibold">
              <Mail aria-hidden="true" className="size-5 text-brand-navy" /> Email notifications
            </h2>
            <Badge tone="info" dot={false}>{count} of {topics.length} on</Badge>
          </div>
          <p className="flex items-start gap-2 text-sm text-muted">
            <Bell aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span className="wrap-anywhere">
              The bell always shows every notification. These settings only choose which ones are also emailed to{' '}
              <strong className="font-medium text-ink">{data.email}</strong>.
            </span>
          </p>
        </div>
        <div className="divide-y divide-edge px-4 sm:px-6">
          {topics.map(({ topic, label, description, enabled }) => (
            <label key={topic} className="flex cursor-pointer items-center justify-between gap-4 py-4">
              <span className="min-w-0">
                <span className="block font-semibold text-ink">{label}</span>
                <span id={topic} className="mt-1 block text-sm text-muted">{description}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                aria-label={label}
                aria-describedby={topic}
                checked={draft[topic] ?? enabled}
                disabled={saving}
                onChange={(event) => {
                  setFeedback(null);
                  setDraft({ ...draft, [topic]: event.target.checked });
                }}
                className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-control bg-muted p-1 transition-colors before:block before:size-4 before:rounded-full before:bg-surface before:transition-transform checked:bg-brand-navy checked:before:translate-x-5 disabled:opacity-50 motion-reduce:before:transition-none"
              />
            </label>
          ))}
        </div>
        {feedback && <Message className="mx-4 mb-4 sm:mx-6" tone={feedback.failed ? 'error' : 'success'}>{feedback.text}</Message>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-edge p-4 sm:px-6">
          <Button
            variant="ghost"
            disabled={saving || atDefaults}
            onClick={() => {
              setDraft(defaultChoices(topics));
              setFeedback(null);
            }}
          >
            Restore defaults
          </Button>
          <Button type="submit" disabled={!dirty} loading={saving}>Save changes</Button>
        </div>
      </form>
    </Card>
  );
}
