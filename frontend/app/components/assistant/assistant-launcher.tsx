'use client';

import { AiNotice } from '@/components/ai/ai-notice';
import { useAiStatus } from '@/hooks/use-ai-status';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { apiAssistantService as service } from '@/services/assistantService';
import AssistantCitations from '@/components/assistant/assistant-citations';
import AssistantEscalationDialog from '@/components/assistant/assistant-escalation-dialog';
import { getAssistantConversationHref, getAssistantMessageMetadata } from '@/lib/assistant-ui';
import type { ChatMessage, Escalation } from '@/types/assistant';
import type { SystemRole } from '@/types/auth';

// Mount the shared status reader only while the popup is open.
function PopupAvailabilityNotice({ latest }: { latest?: ChatMessage }) {
  const { status, refresh } = useAiStatus();
  const previousId = useRef(latest?.id);

  useEffect(() => {
    if (!latest || latest.id === previousId.current) return;
    previousId.current = latest.id;
    if (latest.source === 'RULES' || latest.status === 'AI_DISABLED' || latest.status === 'UNAVAILABLE') {
      void refresh();
    }
  }, [latest, refresh]);

  return <AiNotice status={status} feature="ASSISTANT" />;
}

export default function AssistantLauncher({ role }: { role: SystemRole }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [escalationMessage, setEscalationMessage] = useState<ChatMessage | null>(null);
  const [escalationNotice, setEscalationNotice] = useState<string | null>(null);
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

  const handleEscalationSuccess = (escalation: Escalation) => {
    setMessages((current) => current.map((message) => message.id === escalation.messageId
      ? { ...message, escalation: { id: escalation.id, status: escalation.status } }
      : message));
    setEscalationMessage(null);
    setEscalationNotice('This answer was sent to an Admin.');
  };
  const refreshAfterAlreadyEscalated = async () => {
    if (!conversationId) return;
    try {
      setMessages((await service.getConversation(conversationId)).messages);
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : 'Conversation could not be refreshed.');
    }
  };

  const formatTime = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Time unavailable' : new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
  };

  return <>
    {open && <section ref={panelRef} role="dialog" aria-modal="false" aria-labelledby="mini-assistant-title" className="fixed inset-x-3 bottom-20 z-50 flex max-h-[min(42rem,calc(100dvh-6rem))] flex-col overflow-hidden rounded-2xl border border-border-default bg-white shadow-2xl sm:inset-x-auto sm:bottom-24 sm:right-6 sm:w-[25rem]">
      <header className="flex items-center justify-between bg-brand-navy px-4 py-3 text-white"><div><h2 id="mini-assistant-title" className="font-semibold">AI Assistant</h2><p className="text-xs text-white/75">Project support</p></div><button type="button" onClick={() => setOpen(false)} aria-label="Close AI Assistant" className="grid size-10 place-items-center rounded-lg text-xl hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">×</button></header>

      <div className="min-h-40 flex-1 space-y-3 overflow-y-auto bg-section-alt p-3" aria-live="polite">
        {messages.length === 0 && <p className="rounded-xl bg-white p-4 text-sm text-text-secondary">Ask a question about project work or published policies.</p>}
        {messages.map((message) => <article key={message.id} className={`max-w-[92%] rounded-xl p-3 text-sm shadow-sm ${message.role === 'USER' ? 'ml-auto bg-brand-navy text-white' : 'bg-white text-text-primary'}`}><div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold"><span>{message.role === 'USER' ? 'You' : message.role === 'ADMIN' ? message.authorName ?? 'Admin' : 'Assistant'}</span>{message.role === 'ASSISTANT' && getAssistantMessageMetadata(message).map((metadata) => <span key={metadata} className="rounded-full bg-section-alt px-1.5 py-0.5 text-text-secondary">{metadata}</span>)}<time className="font-normal opacity-70">{formatTime(message.createdAt)}</time></div><p className="whitespace-pre-wrap">{message.text}</p>{message.role === 'ASSISTANT' && <><AssistantCitations citations={message.citations} role={role} />{message.escalation ? <p className="mt-2 text-xs font-semibold text-amber-800" role="status">Already escalated · {message.escalation.status === 'OPEN' ? 'Waiting for an Admin' : 'Admin replied'}</p> : <button type="button" onClick={() => setEscalationMessage(message)} className="mt-2 inline-flex min-h-8 items-center rounded-lg border border-brand-navy/25 px-2.5 text-xs font-semibold text-brand-navy hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy">Escalate to Admin</button>}</>}</article>)}
        {loading && <p className="rounded-xl bg-white p-3 text-sm text-text-secondary" role="status">Assistant is responding…</p>}
        {error && <p className="rounded-lg border border-danger/30 bg-danger-subtle p-3 text-sm text-danger-text" role="alert">{error}</p>}
        {escalationNotice && <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900" role="status">{escalationNotice}</p>}
      </div>
      <PopupAvailabilityNotice latest={messages.at(-1)} />
      <form onSubmit={(event) => void send(event)} className="border-t border-border-default bg-white p-3"><label htmlFor="mini-assistant-question" className="sr-only">Your question</label><textarea ref={inputRef} id="mini-assistant-question" value={question} onChange={(event) => setQuestion(event.target.value.slice(0, 1000))} maxLength={1000} rows={2} placeholder="Ask a question…" className="w-full resize-none rounded-xl border border-border-default px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand-navy"/><div className="mt-2 flex items-center justify-between gap-2"><Link href={getAssistantConversationHref(conversationId)} onClick={() => setOpen(false)} className="text-xs font-semibold text-brand-navy underline underline-offset-2">Open full assistant</Link><button type="submit" disabled={loading || !question.trim()} className="min-h-10 rounded-lg bg-brand-navy px-4 text-sm font-semibold text-white disabled:opacity-50">{loading ? 'Sending…' : 'Send'}</button></div></form>
    </section>}
    {escalationMessage && <AssistantEscalationDialog message={escalationMessage} onClose={() => setEscalationMessage(null)} onSuccess={handleEscalationSuccess} onAlreadyEscalated={refreshAfterAlreadyEscalated} />}
    <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls="mini-assistant-title" aria-label={open ? 'Close AI Assistant' : 'Open AI Assistant'} className="fixed bottom-4 right-4 z-50 inline-flex min-h-12 items-center gap-2 rounded-full bg-brand-navy px-5 text-sm font-semibold text-white shadow-card transition hover:bg-brand-navy-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy sm:bottom-6 sm:right-6"><span aria-hidden="true">✦</span>AI Assistant</button>
  </>;
}
