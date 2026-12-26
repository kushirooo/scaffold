'use client';

import { AiNotice } from '@/components/ai/ai-notice';
import { useAiStatus } from '@/hooks/use-ai-status';
import { getAiNotice } from '@/types/ai';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { apiAssistantService as service } from '@/services/assistantService';
import AssistantCitations from '@/components/assistant/assistant-citations';
import AssistantEscalationDialog from '@/components/assistant/assistant-escalation-dialog';
import { getAssistantConversationHref, getAssistantMessageMetadata } from '@/lib/assistant-ui';
import type { ChatMessage, Escalation } from '@/types/assistant';
import type { SystemRole } from '@/types/auth';
import { Sparkles, X } from 'lucide-react';
import { cx } from '@/lib/cx';
import { TONE_TEXT } from '@/lib/tones';
import { Badge, Button, IconButton, Message, SkeletonBlock, buttonClasses, dialogClasses, linkClasses, tileClasses } from '@/components/ui';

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

  if (!getAiNotice(status, 'ASSISTANT')) return null;
  return (
    <div className="mb-3">
      <AiNotice status={status} feature="ASSISTANT" />
    </div>
  );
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
    {open && (
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby="mini-assistant-title"
        className="fixed inset-x-3 bottom-20 z-20 flex max-h-[min(42rem,calc(100dvh-6rem))] flex-col overflow-hidden rounded-tile border border-edge bg-surface shadow-modal sm:inset-x-auto sm:right-6 sm:bottom-24 sm:w-96"
      >
        <header className="flex items-start justify-between gap-4 border-b border-divider px-6 pt-4 pb-3">
          <div className="min-w-0">
            <h2 id="mini-assistant-title" className={dialogClasses.title}>AI Assistant</h2>
            <p className="text-sm text-muted">Project support</p>
          </div>
          <IconButton label="Close AI Assistant" onClick={() => setOpen(false)} className="-mr-2">
            <X aria-hidden="true" />
          </IconButton>
        </header>

        <div className="min-h-40 flex-1 space-y-3 overflow-y-auto bg-canvas p-4" aria-live="polite">
          {messages.length === 0 && (
            <p className={tileClasses({ padded: false, className: 'px-4 py-3 text-sm text-muted' })}>
              Ask a question about project work or published policies.
            </p>
          )}
          {messages.map((message) => (
            <article
              key={message.id}
              className={cx(
                'max-w-[92%] rounded-tile px-4 py-3 text-sm',
                message.role === 'USER' ? 'ml-auto bg-brand-navy text-white' : 'border border-edge bg-surface text-ink',
              )}
            >
              <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                <span>{message.role === 'USER' ? 'You' : message.role === 'ADMIN' ? message.authorName ?? 'Admin' : 'Assistant'}</span>
                {message.role === 'ASSISTANT' && getAssistantMessageMetadata(message).map((metadata) => (
                  <Badge key={metadata} tone="neutral" dot={false} className="px-2 py-0.5">{metadata}</Badge>
                ))}
                <time className="font-mono font-normal opacity-80">{formatTime(message.createdAt)}</time>
              </div>
              <p className="whitespace-pre-wrap">{message.text}</p>
              {message.role === 'ASSISTANT' && (
                <>
                  <AssistantCitations citations={message.citations} role={role} />
                  {message.escalation ? (
                    <p className={cx('mt-2 text-xs font-semibold', TONE_TEXT.warning)} role="status">
                      Already escalated · {message.escalation.status === 'OPEN' ? 'Waiting for an Admin' : 'Admin replied'}
                    </p>
                  ) : (
                    <Button variant="secondary" size="compact" className="mt-2" onClick={() => setEscalationMessage(message)}>
                      Escalate to Admin
                    </Button>
                  )}
                </>
              )}
            </article>
          ))}
          {loading && (
            <div className={tileClasses({ padded: false, className: 'max-w-[92%] px-4 py-3' })}>
              <SkeletonBlock label="Assistant is responding…" lines={2} />
            </div>
          )}
          {error && <Message tone="error">{error}</Message>}
          {escalationNotice && <Message tone="success">{escalationNotice}</Message>}
        </div>
        <form onSubmit={(event) => void send(event)} className="border-t border-divider bg-surface p-4">
          <PopupAvailabilityNotice latest={messages.at(-1)} />
          <label htmlFor="mini-assistant-question" className="sr-only">Your question</label>
          <textarea
            ref={inputRef}
            id="mini-assistant-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value.slice(0, 1000))}
            maxLength={1000}
            rows={2}
            placeholder="Ask a question…"
            className="block w-full resize-none rounded-field-area border border-field bg-surface px-4 py-3 text-base text-ink transition-colors placeholder:text-placeholder"
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <Link href={getAssistantConversationHref(conversationId)} onClick={() => setOpen(false)} className={cx('text-sm', linkClasses)}>
              Open Full Assistant
            </Link>
            <Button type="submit" size="compact" disabled={!question.trim()} loading={loading}>
              {loading ? 'Sending…' : 'Send'}
            </Button>
          </div>
        </form>
      </section>
    )}
    {escalationMessage && <AssistantEscalationDialog message={escalationMessage} onClose={() => setEscalationMessage(null)} onSuccess={handleEscalationSuccess} onAlreadyEscalated={refreshAfterAlreadyEscalated} />}
    <button
      type="button"
      onClick={() => setOpen((value) => !value)}
      aria-expanded={open}
      aria-controls="mini-assistant-title"
      aria-label={open ? 'Close AI Assistant' : 'Open AI Assistant'}
      className={buttonClasses({ className: 'fixed right-4 bottom-4 z-20 shadow-card sm:right-6 sm:bottom-6' })}
    >
      <Sparkles aria-hidden="true" />
      AI Assistant
    </button>
  </>;
}
