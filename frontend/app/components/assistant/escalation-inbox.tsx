'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from '@/components/session-provider';
import AssistantCitations from '@/components/assistant/assistant-citations';
import { getAssistantService, isUs12DemoMode } from '@/services/us12ServiceMode';
import type { Escalation, EscalationStatus } from '@/types/assistant';

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export default function EscalationInbox() {
  const { user } = useSession();
  const isAdmin = user?.role === 'ADMIN';
  const assistantService = useMemo(() => getAssistantService('ADMIN'), []);
  const [status, setStatus] = useState<EscalationStatus>('OPEN');
  const [openItems, setOpenItems] = useState<Escalation[]>([]);
  const [answeredItems, setAnsweredItems] = useState<Escalation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    void Promise.all([
      assistantService.listEscalations({ status: 'OPEN' }),
      assistantService.listEscalations({ status: 'ANSWERED' }),
    ]).then(([open, answered]) => {
      if (!active) return;
      setOpenItems(open);
      setAnsweredItems(answered);
      setError(null);
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : 'Escalations could not be loaded.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isAdmin, assistantService]);

  if (!isAdmin) {
    return <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 text-center"><h1 className="text-2xl font-semibold text-text-primary">Admin access required</h1><p className="mt-3 text-sm text-text-secondary">Only Admins can view the escalation inbox.</p><Link href="/assistant" className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-brand-navy px-5 text-sm font-semibold text-white">Back to Assistant</Link></main>;
  }

  const items = status === 'OPEN' ? openItems : answeredItems;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6 lg:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-brand-navy">Admin workspace</p><h1 className="mt-1 text-3xl font-semibold text-text-primary">Assistant escalations</h1><p className="mt-2 text-sm text-text-secondary">Review questions users chose to send for Admin help.</p></div><span className="rounded-full bg-section-alt px-3 py-1.5 text-xs font-semibold text-text-secondary">{openItems.length} open · {answeredItems.length} answered</span></header>
      {isUs12DemoMode() && <aside className="mt-4 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950"><span className="font-semibold">Demo data.</span> These escalation examples are predefined or submitted in this browser session.</aside>}
      <div className="mt-6 grid grid-cols-2 gap-2 rounded-2xl border border-border-default bg-white p-1.5 shadow-card sm:max-w-lg" role="tablist" aria-label="Escalation status">
        {(['OPEN', 'ANSWERED'] as const).map((nextStatus) => <button key={nextStatus} type="button" role="tab" aria-selected={status === nextStatus} onClick={() => setStatus(nextStatus)} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy ${status === nextStatus ? 'bg-brand-navy text-white' : 'text-text-secondary hover:bg-section-alt'}`}>{nextStatus === 'OPEN' ? 'Open' : 'Answered'}<span className={`rounded-full px-2 py-0.5 text-xs ${status === nextStatus ? 'bg-white/20' : 'bg-section-alt'}`}>{nextStatus === 'OPEN' ? openItems.length : answeredItems.length}</span></button>)}
      </div>
      {loading && <p className="mt-5 rounded-2xl border border-border-default bg-white p-7 text-center text-sm text-text-secondary" role="status">Loading escalations…</p>}
      {!loading && error && <p className="mt-5 rounded-xl border border-danger/30 bg-danger-subtle p-4 text-sm text-danger-text" role="alert">{error}</p>}
      {!loading && !error && items.length === 0 && <div className="mt-5 rounded-2xl border border-border-default bg-white p-8 text-center"><h2 className="font-semibold text-text-primary">No {status === 'OPEN' ? 'open' : 'answered'} escalations</h2><p className="mt-1 text-sm text-text-secondary">User-submitted escalations will appear here.</p></div>}
      {!loading && !error && items.length > 0 && <ul className="mt-5 space-y-4">{items.map((item) => <li key={item.id}><article className="rounded-2xl border border-border-default bg-white p-5 shadow-card sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold text-text-primary">{item.askedBy.name}</h2><span className="rounded-full bg-section-alt px-2.5 py-1 text-xs font-medium text-text-secondary">{item.askedBy.role === 'PROJECT_MANAGER' ? 'Project Manager' : 'Worker'}</span><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.status === 'OPEN' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'}`}>{item.status === 'OPEN' ? 'Open' : 'Answered'}</span></div><p className="mt-1 text-xs text-text-muted">Submitted {formatDate(item.createdAt)}</p></div><Link href={`/assistant/escalations/${encodeURIComponent(item.id)}`} className="inline-flex min-h-10 items-center rounded-xl bg-brand-navy px-4 text-sm font-semibold text-white hover:bg-brand-navy-raised">Open escalation <span className="ml-2" aria-hidden="true">→</span></Link></div><div className="mt-4 grid gap-3 lg:grid-cols-2"><section className="rounded-xl bg-section-alt p-4"><h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Original question</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-text-primary">{item.question}</p></section><section className="rounded-xl border border-border-default p-4"><h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Assistant answer</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-text-secondary">{item.answer}</p></section></div>{item.note && <p className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950"><span className="font-semibold">User note: </span>{item.note}</p>}{item.citations.length > 0 && <AssistantCitations citations={item.citations} role="ADMIN" />}{item.reply && <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"><span className="font-semibold">Admin reply: </span>{item.reply}</p>}</article></li>)}</ul>}
      <p className="mt-5 text-xs text-text-muted">The inbox only lists escalations submitted by users. Admin replies appear in the user’s conversation history; no bell notification is sent.</p>
    </main>
  );
}

