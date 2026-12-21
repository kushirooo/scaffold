'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getAssistantService, isUs12DemoMode } from '@/services/us12ServiceMode';
import AssistantCitations from '@/components/assistant/assistant-citations';
import type { ChatMessage } from '@/types/assistant';
import type { SystemRole } from '@/types/auth';

export default function AssistantLauncher({ role }: { role: SystemRole }) {
  const pathname = usePathname();
  const service = useMemo(() => getAssistantService(role), [role]);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if ((role !== 'PROJECT_MANAGER' && role !== 'WORKER') || pathname === '/assistant' || pathname.startsWith('/assistant/')) return null;

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || !question.trim() || question.length > 1000) return;
    setLoading(true); setError(null);
    const text = question.trim();
    try {
      const result = await service.ask({ question: text, conversationId });
      setConversationId(result.conversation.id);
      setMessages((current) => [...current, result.question, result.answer]);
      setQuestion('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The assistant could not respond.');
    } finally { setLoading(false); }
  };

  return <>
    {open && <section ref={panelRef} role="dialog" aria-modal="false" aria-labelledby="mini-assistant-title" className="fixed inset-x-3 bottom-20 z-50 flex max-h-[min(42rem,calc(100dvh-6rem))] flex-col overflow-hidden rounded-2xl border border-border-default bg-white shadow-2xl sm:inset-x-auto sm:bottom-24 sm:right-6 sm:w-[25rem]">
      <header className="flex items-center justify-between bg-brand-navy px-4 py-3 text-white"><div><h2 id="mini-assistant-title" className="font-semibold">AI Assistant</h2><p className="text-xs text-white/75">Project support</p></div><button type="button" onClick={() => setOpen(false)} aria-label="Close AI Assistant" className="grid size-10 place-items-center rounded-lg text-xl hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">×</button></header>
      {isUs12DemoMode() && <p className="border-b border-sky-200 bg-sky-50 px-4 py-2 text-xs text-sky-950"><strong>Demo Data.</strong> Sample responses; no real AI provider is contacted.</p>}
      <div className="min-h-40 flex-1 space-y-3 overflow-y-auto bg-section-alt p-3" aria-live="polite">
        {messages.length === 0 && <p className="rounded-xl bg-white p-4 text-sm text-text-secondary">Ask a question about project work or published policies.</p>}
        {messages.map((message) => <article key={message.id} className={`max-w-[92%] rounded-xl p-3 text-sm shadow-sm ${message.role === 'USER' ? 'ml-auto bg-brand-navy text-white' : 'bg-white text-text-primary'}`}><p className="mb-1 text-[11px] font-semibold opacity-70">{message.role === 'USER' ? 'You' : message.role === 'ADMIN' ? message.authorName ?? 'Admin' : message.status?.replaceAll('_', ' ') ?? 'Assistant'}</p><p className="whitespace-pre-wrap">{message.text}</p>{message.role === 'ASSISTANT' && <AssistantCitations citations={message.citations} role={role} />}</article>)}
        {loading && <p className="rounded-xl bg-white p-3 text-sm text-text-secondary" role="status">Assistant is responding…</p>}
        {error && <p className="rounded-lg border border-danger/30 bg-danger-subtle p-3 text-sm text-danger-text" role="alert">{error}</p>}
      </div>
      <form onSubmit={(event) => void send(event)} className="border-t border-border-default bg-white p-3"><label htmlFor="mini-assistant-question" className="sr-only">Your question</label><textarea ref={inputRef} id="mini-assistant-question" value={question} onChange={(event) => setQuestion(event.target.value.slice(0, 1000))} maxLength={1000} rows={2} placeholder="Ask a question…" className="w-full resize-none rounded-xl border border-border-default px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand-navy"/><div className="mt-2 flex items-center justify-between gap-2"><Link href="/assistant" onClick={() => setOpen(false)} className="text-xs font-semibold text-brand-navy underline underline-offset-2">Open full assistant</Link><button type="submit" disabled={loading || !question.trim()} className="min-h-10 rounded-lg bg-brand-navy px-4 text-sm font-semibold text-white disabled:opacity-50">{loading ? 'Sending…' : 'Send'}</button></div></form>
    </section>}
    <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls="mini-assistant-title" aria-label={open ? 'Close AI Assistant' : 'Open AI Assistant'} className="fixed bottom-4 right-4 z-50 inline-flex min-h-12 items-center gap-2 rounded-full bg-brand-navy px-5 text-sm font-semibold text-white shadow-card transition hover:bg-brand-navy-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy sm:bottom-6 sm:right-6"><span aria-hidden="true">✦</span>AI Assistant</button>
  </>;
}
