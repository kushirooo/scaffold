'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { SendHorizontal } from 'lucide-react';
import { useSession } from '@/components/session-provider';
import AssistantCitations from '@/components/assistant/assistant-citations';
import {
  BackLink,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Message,
  PageHeader,
  SkeletonBlock,
  Textarea,
  buttonClasses,
  pageContainerClasses,
} from '@/components/ui';
import { ANSWER_STATUS_LABELS, describeReplyFailure } from '@/lib/assistant-ui';
import { formatDateTime } from '@/lib/format';
import { ANSWER_STATUS_TONE, ESCALATION_STATUS_TONE } from '@/lib/tones';
import { apiAssistantService as assistantService } from '@/services/assistantService';
import type { Escalation } from '@/types/assistant';

export default function EscalationDetail() {
  const { escalationId } = useParams<{ escalationId: string }>();
  const { user } = useSession();
  const isAdmin = user?.role === 'ADMIN';
  const [escalation, setEscalation] = useState<Escalation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    void Promise.all([
      assistantService.listEscalations({ status: 'OPEN' }),
      assistantService.listEscalations({ status: 'ANSWERED' }),
    ]).then(([open, answered]) => {
      if (!active) return;
      const found = [...open, ...answered].find((item) => item.id === escalationId) ?? null;
      setEscalation(found);
      if (!found) setError('Escalation not found.');
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : 'Escalation could not be loaded.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [escalationId, isAdmin, reloadKey]);

  const submitReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!escalation || sending) return;
    if (!reply.trim() || reply.length > 2000) {
      setError('Reply must be between 1 and 2,000 characters.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const updated = await assistantService.replyToEscalation(escalation.id, { reply });
      setEscalation(updated);
      setReply('');
    } catch (failure: unknown) {
      const outcome = describeReplyFailure(failure);
      setError(outcome.message);
      // Someone else replied first: load the escalation again to show the reply.
      if (outcome.closed) setReloadKey((key) => key + 1);
    } finally {
      setSending(false);
    }
  };

  if (!isAdmin) {
    return (
      <main className={pageContainerClasses}>
        <EmptyState
          className="mx-auto mt-12 max-w-xl"
          title="Admin Access Required"
          description="Only Admins can open escalation details."
          action={<Link href="/assistant/escalations" className={buttonClasses()}>Back to Escalations</Link>}
        />
      </main>
    );
  }

  const backLink = <BackLink href="/assistant/escalations">Back to Escalations</BackLink>;

  return (
    <main className={pageContainerClasses}>
      <div className="mx-auto max-w-4xl space-y-6">
        {!escalation && <div>{backLink}</div>}
        {loading && (
          <Card>
            <SkeletonBlock label="Loading escalation…" lines={6} />
          </Card>
        )}
        {!loading && error && !escalation && <Message tone="error">{error}</Message>}
        {escalation && (
          <article className="space-y-6">
            <PageHeader
              back={backLink}
              title={escalation.askedBy.name}
              description={<>{escalation.askedBy.role === 'PROJECT_MANAGER' ? 'Project Manager' : 'Worker'} · Submitted <span className="font-mono">{formatDateTime(escalation.createdAt, 'Not available')}</span></>}
              actions={<Badge tone={ESCALATION_STATUS_TONE[escalation.status]}>{escalation.status === 'OPEN' ? 'Open' : 'Answered'}</Badge>}
            />
            <Card className="space-y-6">
              <section className="rounded-card bg-canvas p-4">
                <h2 className="text-xs uppercase tracking-caps text-muted">Original Question</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-normal text-ink">{escalation.question}</p>
              </section>
              <section className="rounded-card border border-outline p-4">
                <h2 className="text-xs uppercase tracking-caps text-muted">Assistant Answer</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-normal text-body">{escalation.answer}</p>
                <Badge tone={ANSWER_STATUS_TONE[escalation.answerStatus]} className="mt-3">{ANSWER_STATUS_LABELS[escalation.answerStatus]}</Badge>
              </section>
              {escalation.note && (
                <Message tone="info" title="User Note">
                  <p className="whitespace-pre-wrap">{escalation.note}</p>
                </Message>
              )}
              {escalation.citations.length > 0 && (
                <section>
                  <h2 className="text-sm font-semibold text-ink">Supporting Sources</h2>
                  <AssistantCitations citations={escalation.citations} role="ADMIN" />
                </section>
              )}
            </Card>
            {error && escalation && <Message tone="error">{error}</Message>}
            {escalation.status === 'OPEN' ? (
              <Card>
                <form onSubmit={(event) => void submitReply(event)}>
                  <Field
                    label={<>Admin Reply <span className="font-normal text-muted">(<span className="font-mono">{reply.length}/2,000</span>)</span></>}
                    htmlFor="escalation-reply"
                    required
                    hint="The reply will appear in the original user conversation. No bell notification is sent."
                    hintId="escalation-reply-hint"
                  >
                    <Textarea
                      id="escalation-reply"
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                      maxLength={2000}
                      rows={5}
                      required
                      aria-describedby="escalation-reply-hint"
                      placeholder="Write a response for the user…"
                      className="resize-y"
                    />
                  </Field>
                  <div className="mt-4 flex justify-end">
                    <Button type="submit" loading={sending} disabled={!reply.trim()} icon={<SendHorizontal aria-hidden="true" />}>
                      {sending ? 'Sending…' : 'Send Reply'}
                    </Button>
                  </div>
                </form>
              </Card>
            ) : (
              <Message
                tone="success"
                title={<>Admin Reply · {escalation.repliedByName ?? 'Admin'} · <span className="font-mono font-normal">{formatDateTime(escalation.repliedAt, 'Not available')}</span></>}
              >
                <p className="whitespace-pre-wrap">{escalation.reply}</p>
                <p className="mt-2 text-xs">This reply is also in the user’s original conversation. No bell notification was sent.</p>
              </Message>
            )}
          </article>
        )}
      </div>
    </main>
  );
}
