'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useSession } from '@/components/session-provider';
import AssistantCitations from '@/components/assistant/assistant-citations';
import { getAssistantService } from '@/services/us12ServiceMode';
import type { Escalation } from '@/types/assistant';

function formatDate(value: string | null): string {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export default function EscalationDetail() {
  const { escalationId } = useParams<{ escalationId: string }>();
  const { user } = useSession();
  const isAdmin = user?.role === 'ADMIN';
  const assistantService = useMemo(() => getAssistantService('ADMIN'), []);
  const [escalation, setEscalation] = useState<Escalation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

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
  }, [escalationId, isAdmin, assistantService]);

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
      const conversation = await assistantService.getConversation(updated.conversationId);
      if (conversation.messages.some((message) => message.role === 'ADMIN' && message.text === updated.reply)) {
        setEscalation(updated);
      }
      setReply('');
    } catch (failure: unknown) {
      if (failure && typeof failure === 'object' && 'code' in failure && failure.code === 'ESCALATION_CLOSED') {
        setError('This escalation was already answered. Refresh the inbox to see the latest reply.');
      } else {
        setError(failure instanceof Error ? failure.message : 'Reply could not be sent.');
      }
    } finally {
      setSending(false);
    }
  };

  if (!isAdmin) {
    return <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 text-center"><h1 className="text-2xl font-semibold text-text-primary">Admin access required</h1><p className="mt-3 text-sm text-text-secondary">Only Admins can open escalation details.</p><Link href="/assistant/escalations" className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-brand-navy px-5 text-sm font-semibold text-white">Back to inbox</Link></main>;
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-7 sm:px-6 lg:py-10">
      <Link href="/assistant/escalations" className="inline-flex min-h-10 items-center text-sm font-medium text-brand-navy hover:underline">← Escalation inbox</Link>
      {loading && <p className="mt-5 rounded-xl border border-border-default bg-white p-6 text-center text-sm text-text-secondary" role="status">Loading escalation…</p>}
      {!loading && error && !escalation && <p className="mt-5 rounded-xl border border-danger/30 bg-danger-subtle p-4 text-sm text-danger-text" role="alert">{error}</p>}
      {escalation && <article className="mt-5 space-y-5 rounded-3xl border border-border-default bg-white p-5 shadow-card sm:p-7"><header className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-medium text-brand-navy">User-submitted escalation</p><h1 className="mt-1 text-2xl font-semibold text-text-primary">{escalation.askedBy.name}</h1><p className="mt-1 text-sm text-text-secondary">{escalation.askedBy.role === 'PROJECT_MANAGER' ? 'Project Manager' : 'Worker'} · Submitted {formatDate(escalation.createdAt)}</p></div><span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${escalation.status === 'OPEN' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'}`}>{escalation.status === 'OPEN' ? 'Open' : 'Answered'}</span></header>
        <section className="rounded-2xl bg-section-alt p-4 sm:p-5"><h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Original question</h2><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-text-primary">{escalation.question}</p></section>
        <section className="rounded-2xl border border-border-default p-4 sm:p-5"><h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Assistant answer</h2><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-text-secondary">{escalation.answer}</p><span className="mt-3 inline-flex rounded-full bg-section-alt px-2.5 py-1 text-xs text-text-secondary">{escalation.answerStatus.replaceAll('_', ' ')}</span></section>
        {escalation.note && <section className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950"><h2 className="font-semibold">User note</h2><p className="mt-1 whitespace-pre-wrap">{escalation.note}</p></section>}
        {escalation.citations.length > 0 && <section><h2 className="mb-2 text-sm font-semibold text-text-primary">Supporting sources</h2><AssistantCitations citations={escalation.citations} role="ADMIN" /></section>}
        {error && escalation && <p className="rounded-xl border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-danger-text" role="alert">{error}</p>}
        {escalation.status === 'OPEN' ? <form onSubmit={(event) => void submitReply(event)} className="rounded-2xl border border-border-default bg-section-alt p-4 sm:p-5"><label htmlFor="escalation-reply" className="mb-2 block text-sm font-semibold text-text-primary">Admin reply <span className="font-normal text-text-muted">({reply.length}/2,000)</span></label><textarea id="escalation-reply" value={reply} onChange={(event) => setReply(event.target.value)} maxLength={2000} rows={5} required placeholder="Write a response for the user…" className="w-full resize-y rounded-xl border border-border-default bg-white px-3 py-2.5 text-sm leading-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy"/><div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-text-muted">The reply will appear in the original user conversation. No bell notification is sent.</p><button type="submit" disabled={sending || !reply.trim()} className="inline-flex min-h-11 items-center rounded-xl bg-brand-navy px-5 text-sm font-semibold text-white hover:bg-brand-navy-raised disabled:opacity-60">{sending ? 'Sending reply…' : 'Send reply'}</button></div></form> : <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5"><p className="text-xs font-semibold uppercase tracking-wide text-emerald-900">Admin reply · {escalation.repliedByName ?? 'Admin'} · {formatDate(escalation.repliedAt)}</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-emerald-950">{escalation.reply}</p><p className="mt-3 text-xs text-emerald-900">This reply is also in the user’s original conversation. No bell notification was sent.</p></section>}</article>}
    </main>
  );
}

