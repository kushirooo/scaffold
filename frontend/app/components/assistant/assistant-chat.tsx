'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useSession } from '@/components/session-provider';
import AssistantCitations from '@/components/assistant/assistant-citations';
import { getAssistantService, isUs12DemoMode } from '@/services/us12ServiceMode';
import { AI_SOURCE_LABELS } from '@/types/ai-summary';
import {
  type AnswerStatus,
  type AssistantConversation,
  type AssistantConversationSummary,
  type ChatMessage,
  MAX_ASSISTANT_QUESTION_LENGTH,
} from '@/types/assistant';

const STATUS_LABELS: Record<AnswerStatus, string> = {
  ANSWERED: 'Answered',
  OUT_OF_SCOPE: 'Outside project and policy information',
  AI_DISABLED: 'Assistant not set up',
  UNAVAILABLE: 'Assistant unavailable',
};

function formatActivity(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(date);
}

function getEscalationLabel(status: AssistantConversationSummary['escalationStatus']): string | null {
  if (status === 'OPEN') return 'Waiting for an admin';
  if (status === 'ANSWERED') return 'Admin replied';
  return null;
}

export default function AssistantChat() {
  const { user } = useSession();
  const role = user?.role;
  const canAsk = role === 'PROJECT_MANAGER' || role === 'WORKER';
  const assistantService = useMemo(() => role ? getAssistantService(role) : null, [role]);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryConversationId = searchParams.get('conversationId');

  const [conversations, setConversations] = useState<AssistantConversationSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [searchPending, setSearchPending] = useState(false);
  const [conversation, setConversation] = useState<AssistantConversation | null>(null);
  const [hasStartedNewConversation, setHasStartedNewConversation] = useState(false);
  const [conversationError, setConversationError] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [escalationMessage, setEscalationMessage] = useState<ChatMessage | null>(null);
  const [escalationNote, setEscalationNote] = useState('');
  const [escalationLoading, setEscalationLoading] = useState(false);
  const [escalationError, setEscalationError] = useState<string | null>(null);
  const [escalationNotice, setEscalationNotice] = useState<string | null>(null);

  const replaceConversationInUrl = useCallback((conversationId: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (conversationId) params.set('conversationId', conversationId);
    else params.delete('conversationId');
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  useEffect(() => {
    if (!canAsk || !assistantService) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      if (search.trim().length === 1) {
        setConversations([]);
        setHistoryLoading(false);
        setSearchPending(false);
        setHistoryError(null);
        return;
      }
      setHistoryLoading(true);
      setSearchPending(false);
      setHistoryError(null);
      try {
        const results = await assistantService.listConversations({ search: search.trim() || undefined });
        if (!active) return;
        setConversations(results);
        if (!queryConversationId && !hasStartedNewConversation && !search.trim() && results.length > 0) {
          replaceConversationInUrl(results[0].id);
        }
      } catch (failure: unknown) {
        if (active) setHistoryError(failure instanceof Error ? failure.message : 'Conversation history could not be loaded.');
      } finally {
        if (active) setHistoryLoading(false);
      }
    }, search ? 250 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [canAsk, assistantService, search, queryConversationId, hasStartedNewConversation, replaceConversationInUrl]);

  useEffect(() => {
    if (!canAsk || !assistantService) return;
    let active = true;
    if (!queryConversationId) {
      return;
    }
    void assistantService.getConversation(queryConversationId)
      .then((result) => {
        if (active) {
          setConversationError(null);
          setConversation(result);
        }
      })
      .catch((failure: unknown) => {
        if (active) {
          setConversation(null);
          setConversationError(failure instanceof Error ? failure.message : 'Conversation could not be opened.');
        }
      });
    return () => { active = false; };
  }, [canAsk, assistantService, queryConversationId]);

  if (!canAsk || !role) {
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-6 text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-text-muted">AI Assistant</p>
        <h1 className="mt-2 text-2xl font-semibold text-text-primary">Access unavailable</h1>
        <p className="mt-3 text-sm text-text-secondary">The assistant is available to Project Managers and Workers.</p>
        <Link href="/dashboard" className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-brand-navy px-5 text-sm font-semibold text-white hover:bg-brand-navy-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy">Back to dashboard</Link>
      </main>
    );
  }

  const handleNewConversation = () => {
    setConversation(null);
    setHasStartedNewConversation(true);
    setQuestion('');
    setError(null);
    replaceConversationInUrl(null);
  };

  const handleSelectConversation = (id: string) => {
    setHasStartedNewConversation(false);
    setError(null);
    replaceConversationInUrl(id);
  };

  const confirmEscalation = async () => {
    if (!selectedConversation || !escalationMessage || escalationLoading) return;
    setEscalationLoading(true);
    setEscalationError(null);
    try {
      await assistantService!.escalateMessage(escalationMessage.id, { note: escalationNote });
      const refreshed = await assistantService!.getConversation(selectedConversation.id);
      setConversation(refreshed);
      setConversations(await assistantService!.listConversations());
      setEscalationNotice('This answer was sent to an Admin. You can see the reply in this conversation.');
      setEscalationMessage(null);
      setEscalationNote('');
    } catch (failure: unknown) {
      if (failure && typeof failure === 'object' && 'code' in failure && failure.code === 'ALREADY_ESCALATED') {
        setEscalationError('This answer has already been escalated.');
        const refreshed = await assistantService!.getConversation(selectedConversation.id);
        setConversation(refreshed);
        setConversations(await assistantService!.listConversations());
      } else {
        setEscalationError(failure instanceof Error ? failure.message : 'The answer could not be escalated.');
      }
    } finally {
      setEscalationLoading(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending || !question.trim() || question.length > MAX_ASSISTANT_QUESTION_LENGTH) return;
    setSending(true);
    setError(null);
    const submittedQuestion = question.trim();
    try {
      const response = await assistantService!.ask({ question: submittedQuestion, conversationId: selectedConversation?.id });
      const nextConversation: AssistantConversation = {
        id: response.conversation.id,
        title: response.conversation.title,
        createdAt: selectedConversation?.createdAt ?? response.question.createdAt,
        lastMessageAt: response.answer.createdAt,
        messages: [...(selectedConversation?.messages ?? []), response.question, response.answer],
      };
      setConversation(nextConversation);
      setHasStartedNewConversation(false);
      setQuestion('');
      replaceConversationInUrl(nextConversation.id);
      const refreshed = await assistantService!.listConversations();
      setConversations(refreshed);
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : 'Your question could not be sent. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const selectedConversationId = queryConversationId;
  const selectedConversation = queryConversationId && conversation?.id === queryConversationId ? conversation : null;
  const conversationLoading = Boolean(queryConversationId && !selectedConversation && !conversationError);
  const visibleConversationError = queryConversationId ? conversationError : null;
  const showSearchEmpty = search.trim().length >= 2 && !historyLoading && !historyError && conversations.length === 0;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-brand-navy">Project support</p>
          <h1 className="mt-1 text-3xl font-semibold text-text-primary">AI Assistant</h1>
          <p className="mt-2 max-w-2xl text-sm text-text-secondary">Ask about project work and published company policies available to your role.</p>
        </div>
        <button type="button" onClick={handleNewConversation} className="inline-flex min-h-11 items-center rounded-lg border border-border-default bg-white px-4 text-sm font-medium text-text-secondary hover:bg-section-alt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy">
          New conversation
        </button>
      </header>

      {isUs12DemoMode() && <aside className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950" aria-label="Demo mode">
        <span className="font-semibold">Demo mode.</span> Conversations and responses are predefined role-specific sample data; no AI provider is contacted.
      </aside>}

      <div className="grid min-h-[34rem] gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <aside className="flex min-h-64 flex-col rounded-2xl border border-border-default bg-white p-4 shadow-card lg:min-h-0" aria-label="Conversation history">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-text-primary">History</h2>
            <span className="text-xs text-text-muted">Newest first</span>
          </div>
          <label htmlFor="conversation-search" className="sr-only">Search conversations and messages</label>
          <div className="relative mt-3">
            <input
              id="conversation-search"
              type="search"
              value={search}
              onChange={(event) => {
                const next = event.target.value.slice(0, 100);
                setSearch(next);
                setSearchPending(next.trim().length >= 2);
              }}
              maxLength={100}
              placeholder="Search history…"
              aria-describedby="conversation-search-hint"
              className="min-h-11 w-full rounded-xl border border-border-default bg-white px-3 text-sm text-text-primary placeholder:text-text-placeholder focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy"
            />
          </div>
          <p id="conversation-search-hint" className="mt-1 text-xs text-text-muted">Search titles or message text (2–100 characters).</p>

          <div className="mt-3 min-h-28 flex-1 space-y-2 overflow-y-auto lg:max-h-[calc(100vh-25rem)]">
            {historyLoading && <p className="rounded-xl bg-section-alt px-3 py-4 text-sm text-text-secondary" role="status">Loading conversation history…</p>}
            {!historyLoading && historyError && <div className="rounded-xl border border-danger/30 bg-danger-subtle p-3 text-sm text-danger-text" role="alert">{historyError}</div>}
            {!historyLoading && !historyError && search.trim().length === 1 && <p className="px-2 py-4 text-sm text-text-muted">Enter at least 2 characters to search.</p>}
            {showSearchEmpty && <p className="px-2 py-4 text-sm text-text-muted">No conversations match “{search.trim()}”.</p>}
            {!historyLoading && !historyError && !search.trim() && conversations.length === 0 && <p className="px-2 py-4 text-sm text-text-muted">No previous conversations yet.</p>}
            {!historyLoading && !historyError && conversations.map((item) => {
              const escalationLabel = getEscalationLabel(item.escalationStatus);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectConversation(item.id)}
                  aria-current={selectedConversationId === item.id ? 'true' : undefined}
                  className={`block w-full rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy ${selectedConversationId === item.id ? 'border-brand-navy bg-sky-50' : 'border-transparent bg-section-alt hover:border-border-default hover:bg-white'}`}
                >
                  <span className="block line-clamp-2 text-sm font-semibold text-text-primary">{item.title}</span>
                  <span className="mt-1 block text-xs text-text-muted">{formatActivity(item.lastMessageAt)} · {item.messageCount} messages</span>
                  {escalationLabel && <span className="mt-2 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{escalationLabel}</span>}
                  {item.matchedText && <span className="mt-2 block line-clamp-2 border-l-2 border-brand-navy/30 pl-2 text-xs leading-5 text-text-secondary">{item.matchedText}</span>}
                </button>
              );
            })}
            {searchPending && !historyLoading && <p className="px-2 py-2 text-xs text-text-muted" role="status">Updating search…</p>}
          </div>
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          <section aria-label="Assistant conversation" aria-live="polite" className="flex min-h-80 flex-1 flex-col gap-4 rounded-2xl border border-border-default bg-white p-4 shadow-card sm:p-6">
            {conversationLoading ? <div className="flex flex-1 items-center justify-center text-sm text-text-secondary" role="status"><span className="mr-3 size-4 animate-spin rounded-full border-2 border-brand-navy/25 border-t-brand-navy motion-reduce:animate-none" aria-hidden="true" />Loading conversation…</div> : visibleConversationError ? <div className="m-auto max-w-md rounded-xl border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-danger-text" role="alert">{visibleConversationError}</div> : !selectedConversation ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-section-alt text-brand-navy" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3a8.5 8.5 0 0 0-7.7 12.1L3 21l5.9-1.6A8.5 8.5 0 1 0 12 3Z" /><path d="M8.5 10.5h7M8.5 14h4.5" /></svg></span>
                <h2 className="mt-4 text-lg font-semibold text-text-primary">Start a conversation</h2>
                <p className="mt-1 max-w-md text-sm text-text-secondary">Ask a question about your project work or a published policy. The demo reply uses sample data for your role.</p>
              </div>
            ) : selectedConversation.messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-center"><h2 className="text-lg font-semibold text-text-primary">Continue this conversation</h2><p className="mt-1 text-sm text-text-secondary">Send a question to add the first message.</p></div>
            ) : selectedConversation.messages.map((message: ChatMessage) => {
              const isUser = message.role === 'USER';
              return (
                <article key={message.id} className={`max-w-[92%] rounded-2xl px-4 py-3 sm:max-w-[80%] ${isUser ? 'ml-auto bg-brand-navy text-white' : 'mr-auto border border-slate-200 bg-canvas text-text-primary'}`}>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span>{isUser ? 'You' : message.role === 'ADMIN' ? message.authorName ?? 'Admin' : 'Assistant'}</span>
                    {!isUser && message.status && <span className="rounded-full bg-white/80 px-2 py-0.5 text-text-secondary">{STATUS_LABELS[message.status]}</span>}
                    {!isUser && message.source && <span className="rounded-full bg-white/80 px-2 py-0.5 text-text-secondary">{AI_SOURCE_LABELS[message.source]}</span>}
                    <time className="font-normal opacity-75">{formatActivity(message.createdAt)}</time>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{message.text}</p>
                  {!isUser && message.citations.length > 0 && <AssistantCitations citations={message.citations} role={role} />}
                  {message.role === 'ASSISTANT' && message.status && (message.escalation
                    ? <p className="mt-3 inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900" role="status">Already escalated · {message.escalation.status === 'OPEN' ? 'Waiting for an Admin' : 'Admin replied'}</p>
                    : <button type="button" onClick={() => { setEscalationMessage(message); setEscalationNote(''); setEscalationError(null); }} className="mt-3 inline-flex min-h-9 items-center rounded-lg border border-brand-navy/25 bg-white px-3 text-xs font-semibold text-brand-navy hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy">Escalate to Admin</button>)}
                </article>
              );
            })}
            {sending && <div className="mr-auto flex items-center gap-3 rounded-xl bg-section-alt px-4 py-3 text-sm text-text-secondary" role="status"><span className="size-4 animate-spin rounded-full border-2 border-brand-navy/25 border-t-brand-navy motion-reduce:animate-none" aria-hidden="true" />Preparing sample response…</div>}
          </section>

          {error && <p className="rounded-xl border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-danger-text" role="alert">{error} Please check your question and try again.</p>}
      {escalationNotice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">{escalationNotice}</p>}
          <form onSubmit={(event) => void handleSubmit(event)} className="rounded-2xl border border-border-default bg-white p-4 shadow-card sm:p-5">
            <label htmlFor="assistant-question" className="mb-2 block text-sm font-semibold text-text-primary">Your question</label>
            <textarea id="assistant-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={MAX_ASSISTANT_QUESTION_LENGTH} rows={3} placeholder="Ask about project tasks or published policies…" aria-describedby="assistant-question-hint assistant-question-count" className="min-h-24 w-full resize-y rounded-xl border border-border-default bg-white px-3 py-2.5 text-sm leading-6 text-text-primary placeholder:text-text-placeholder focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy" />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div><p id="assistant-question-hint" className="text-xs text-text-muted">Sample replies are prewritten. Do not enter real confidential project information.</p><p id="assistant-question-count" className="mt-1 text-xs tabular-nums text-text-muted">{question.length}/{MAX_ASSISTANT_QUESTION_LENGTH}</p></div>
              <button type="submit" disabled={sending || !question.trim() || question.length > MAX_ASSISTANT_QUESTION_LENGTH} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand-navy px-5 text-sm font-semibold text-white hover:bg-brand-navy-raised disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy">{sending ? 'Sending…' : 'Send'}{!sending && <span aria-hidden="true">↗</span>}</button>
            </div>
          </form>
        </div>
      </div>
      {escalationMessage && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4"><section role="dialog" aria-modal="true" aria-labelledby="assistant-escalation-title" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6"><p className="text-sm font-medium text-brand-navy">Send to an Admin</p><h2 id="assistant-escalation-title" className="mt-1 text-xl font-semibold text-text-primary">Confirm escalation</h2><p className="mt-2 text-sm text-text-secondary">The original question, this assistant answer, and your optional note will be shared with an Admin.</p><blockquote className="mt-4 rounded-xl border-l-4 border-brand-navy bg-section-alt px-4 py-3 text-sm text-text-secondary">{escalationMessage.text}</blockquote><label htmlFor="assistant-escalation-note" className="mb-1.5 mt-4 block text-sm font-semibold text-text-primary">Optional note <span className="font-normal text-text-muted">({escalationNote.length}/500)</span></label><textarea id="assistant-escalation-note" value={escalationNote} onChange={(event) => setEscalationNote(event.target.value)} maxLength={500} rows={3} placeholder="Add context for the Admin…" className="w-full resize-y rounded-xl border border-border-default px-3 py-2.5 text-sm leading-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy" />{escalationError && <p className="mt-3 rounded-lg border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger-text" role="alert">{escalationError}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => { setEscalationMessage(null); setEscalationError(null); }} disabled={escalationLoading} className="min-h-11 rounded-xl border border-border-default px-4 text-sm font-semibold text-text-secondary hover:bg-section-alt">Cancel</button><button type="button" onClick={() => void confirmEscalation()} disabled={escalationLoading} className="min-h-11 rounded-xl bg-brand-navy px-4 text-sm font-semibold text-white hover:bg-brand-navy-raised disabled:opacity-60">{escalationLoading ? 'Sending…' : 'Confirm escalation'}</button></div></section></div>}
    </main>
  );
}
