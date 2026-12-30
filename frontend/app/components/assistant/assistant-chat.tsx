'use client';

import { AiNotice } from '@/components/ai/ai-notice';
import { useAiStatus } from '@/hooks/use-ai-status';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { MessageSquare, Plus, Search, SendHorizontal } from 'lucide-react';
import { useSession } from '@/components/session-provider';
import AssistantCitations from '@/components/assistant/assistant-citations';
import AssistantEscalationDialog from '@/components/assistant/assistant-escalation-dialog';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Label,
  Message,
  PageHeader,
  SkeletonBlock,
  SkeletonRows,
  buttonClasses,
  cardClasses,
  pageContainerClasses,
  sectionTitleClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDateTime } from '@/lib/format';
import { ANSWER_STATUS_TONE, ESCALATION_STATUS_TONE } from '@/lib/tones';
import { getAssistantMessageMetadata, parseAssistantMessageBlocks } from '@/lib/assistant-ui';
import { apiAssistantService } from '@/services/assistantService';
import {
  type AssistantConversation,
  type AssistantConversationSummary,
  type ChatMessage,
  type Escalation,
  MAX_ASSISTANT_QUESTION_LENGTH,
} from '@/types/assistant';

/** Same look as the shared Textarea; kept as a native element for the composer. */
const COMPOSER_CLASSES =
  'block min-h-24 w-full resize-y rounded-field-area border border-field bg-surface px-4 py-3 text-base text-ink placeholder:text-placeholder transition-colors disabled:cursor-not-allowed disabled:bg-canvas';

function getEscalationLabel(status: AssistantConversationSummary['escalationStatus']): string | null {
  if (status === 'OPEN') return 'Waiting for Admin';
  if (status === 'ANSWERED') return 'Admin Replied';
  return null;
}

export default function AssistantChat() {
  const { user } = useSession();
  const role = user?.role;
  const canAsk = role === 'PROJECT_MANAGER' || role === 'WORKER';
  const { status: aiStatus, refresh } = useAiStatus();
  const assistantService = role ? apiAssistantService : null;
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
      <main className={pageContainerClasses}>
        <EmptyState
          className="mx-auto mt-12 max-w-xl"
          title="Access Unavailable"
          description="The assistant is available to Project Managers and Workers."
          action={<Link href="/dashboard" className={buttonClasses()}>Back to Dashboard</Link>}
        />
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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending || !question.trim() || question.length > MAX_ASSISTANT_QUESTION_LENGTH) return;
    setSending(true);
    setError(null);
    const submittedQuestion = question.trim();
    try {
      const response = await assistantService!.ask({ question: submittedQuestion, conversationId: selectedConversation?.id });
      if (response.answer.source === 'RULES' || response.answer.status === 'AI_DISABLED' || response.answer.status === 'UNAVAILABLE') void refresh();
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
  const handleEscalationSuccess = (escalation: Escalation) => {
    setConversation((current) => current ? {
      ...current,
      messages: current.messages.map((message) => message.id === escalation.messageId
        ? { ...message, escalation: { id: escalation.id, status: escalation.status } }
        : message),
    } : current);
    setConversations((current) => current.map((item) => item.id === escalation.conversationId
      ? { ...item, escalationStatus: escalation.status }
      : item));
    setEscalationNotice('This answer was sent to an Admin. You can see the reply in this conversation.');
    setEscalationMessage(null);
  };
  const refreshAfterAlreadyEscalated = async () => {
    if (!escalationMessage || !assistantService) return;
    try {
      setConversation(await assistantService.getConversation(escalationMessage.conversationId));
      setConversations(await assistantService.listConversations());
    } catch (failure: unknown) {
      setHistoryError(failure instanceof Error ? failure.message : 'Conversation history could not be refreshed.');
    }
  };

  return (
    <main className={cx(pageContainerClasses, 'flex flex-1 flex-col')}>
      <PageHeader
        title="AI Assistant"
        actions={
          <Button variant="secondary" onClick={handleNewConversation} icon={<Plus aria-hidden="true" />}>
            New Conversation
          </Button>
        }
      />

      <div className="grid min-h-[34rem] gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <aside className={cardClasses({ className: 'flex min-h-64 flex-col lg:min-h-0' })} aria-label="Conversation history">
          <div className="flex items-center justify-between gap-2">
            <h2 className={sectionTitleClasses}>History</h2>
            <span className="text-xs text-muted">Newest first</span>
          </div>
          <label htmlFor="conversation-search" className="sr-only">Search conversations and messages</label>
          <div className="relative mt-4">
            <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input
              id="conversation-search"
              type="search"
              fieldSize="compact"
              value={search}
              onChange={(event) => {
                const next = event.target.value.slice(0, 100);
                setSearch(next);
                setSearchPending(next.trim().length >= 2);
              }}
              maxLength={100}
              placeholder="Search history…"
              aria-describedby="conversation-search-hint"
              className="pl-11 text-sm"
            />
          </div>
          <p id="conversation-search-hint" className="mt-1.5 text-xs text-muted">Search titles or message text (2–100 characters).</p>

          <div className="mt-4 min-h-28 flex-1 space-y-2 overflow-y-auto lg:max-h-[calc(100vh-25rem)]">
            {historyLoading && <SkeletonRows label="Loading conversation history…" rows={3} />}
            {!historyLoading && historyError && <Message tone="error">{historyError}</Message>}
            {!historyLoading && !historyError && search.trim().length === 1 && <p className="px-2 py-4 text-sm text-muted">Enter at least 2 characters to search.</p>}
            {showSearchEmpty && <p className="px-2 py-4 text-sm text-muted">No conversations match “{search.trim()}”.</p>}
            {!historyLoading && !historyError && !search.trim() && conversations.length === 0 && <p className="px-2 py-4 text-sm text-muted">No previous conversations yet.</p>}
            {!historyLoading && !historyError && conversations.map((item) => {
              const escalationLabel = getEscalationLabel(item.escalationStatus);
              const selected = selectedConversationId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectConversation(item.id)}
                  aria-current={selected ? 'true' : undefined}
                  className={cx(
                    'block w-full rounded-tile border px-4 py-3 text-left transition-colors',
                    selected ? 'border-brand-navy bg-brand-navy/10' : 'border-transparent bg-canvas hover:border-edge hover:bg-surface',
                  )}
                >
                  <span className="block line-clamp-2 text-sm font-semibold text-ink">{item.title}</span>
                  <span className="mt-1 block text-xs text-muted">
                    <span className="font-mono">{formatDateTime(item.lastMessageAt, 'Date unavailable')}</span> · {item.messageCount} messages
                  </span>
                  {escalationLabel && item.escalationStatus !== 'NONE' && (
                    <Badge tone={ESCALATION_STATUS_TONE[item.escalationStatus]} className="mt-2">{escalationLabel}</Badge>
                  )}
                  {item.matchedText && <span className="mt-2 block line-clamp-2 border-l-2 border-brand-navy/30 pl-2 text-xs text-body">{item.matchedText}</span>}
                </button>
              );
            })}
            {searchPending && !historyLoading && <p className="px-2 py-2 text-xs text-muted" role="status">Updating search…</p>}
          </div>
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          <section aria-label="Assistant conversation" aria-live="polite" className={cardClasses({ className: 'flex min-h-80 flex-1 flex-col gap-4' })}>
            {conversationLoading ? (
              <SkeletonBlock label="Loading conversation…" lines={5} className="my-auto" />
            ) : visibleConversationError ? (
              <Message tone="error" className="m-auto max-w-md">{visibleConversationError}</Message>
            ) : !selectedConversation ? (
              <EmptyState
                className="my-auto"
                icon={<MessageSquare aria-hidden="true" />}
                title="Start a Conversation"
                description="Ask a question about your project work or a published policy."
              />
            ) : selectedConversation.messages.length === 0 ? (
              <EmptyState className="my-auto" title="Continue This Conversation" description="Send a question to add the first message." />
            ) : selectedConversation.messages.map((message: ChatMessage) => {
              const isUser = message.role === 'USER';
              return (
                <article
                  key={message.id}
                  className={cx(
                    'max-w-[92%] rounded-tile px-4 py-3 sm:max-w-[80%]',
                    isUser ? 'ml-auto bg-brand-navy text-white' : 'mr-auto border border-edge bg-surface text-body',
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={cx('font-semibold', !isUser && 'text-ink')}>{isUser ? 'You' : message.role === 'ADMIN' ? message.authorName ?? 'Admin' : 'Assistant'}</span>
                    {!isUser && getAssistantMessageMetadata(message).map((metadata, index) => (
                      index === 0 && message.status
                        ? <Badge key={metadata} tone={ANSWER_STATUS_TONE[message.status]}>{metadata}</Badge>
                        : <Badge key={metadata} tone="neutral" dot={false}>{metadata}</Badge>
                    ))}
                    <time dateTime={message.createdAt} className={cx('font-mono', isUser ? 'text-white/75' : 'text-muted')}>{formatDateTime(message.createdAt, 'Date unavailable')}</time>
                  </div>
                  {isUser ? (
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-normal">{message.text}</p>
                  ) : (
                    <div className="mt-2 space-y-2 text-sm leading-relaxed">
                      {parseAssistantMessageBlocks(message.text).map((block, blockIndex) => (
                        block.kind === 'list' ? (
                          <ul key={blockIndex} className="list-disc space-y-1 pl-5">
                            {block.items.map((item, itemIndex) => (
                              <li key={itemIndex}>{item}</li>
                            ))}
                          </ul>
                        ) : (
                          <p key={blockIndex} className="whitespace-pre-wrap">{block.text}</p>
                        )
                      ))}
                    </div>
                  )}
                  {!isUser && message.citations.length > 0 && <AssistantCitations citations={message.citations} role={role} />}
                  {message.role === 'ASSISTANT' && message.status && (message.escalation
                    ? <p className="mt-3" role="status"><Badge tone={ESCALATION_STATUS_TONE[message.escalation.status]}>Already Escalated · {message.escalation.status === 'OPEN' ? 'Waiting for Admin' : 'Admin Replied'}</Badge></p>
                    : <Button variant="secondary" size="compact" className="mt-3" onClick={() => setEscalationMessage(message)}>Escalate to Admin</Button>)}
                </article>
              );
            })}
            {sending && (
              <div className="mr-auto w-64 max-w-[80%] rounded-tile border border-edge bg-surface px-4 py-3">
                <SkeletonBlock label="Assistant is responding…" lines={2} />
              </div>
            )}
          </section>

          {error && <Message tone="error">{error}</Message>}
          {escalationNotice && <Message tone="success">{escalationNotice}</Message>}
          <AiNotice status={aiStatus} feature="ASSISTANT" />
          <form onSubmit={(event) => void handleSubmit(event)} className={cardClasses()}>
            <Label htmlFor="assistant-question" className="mb-2">Your Question</Label>
            <textarea id="assistant-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={MAX_ASSISTANT_QUESTION_LENGTH} rows={3} placeholder="Ask about project tasks or published policies…" aria-describedby="assistant-question-hint assistant-question-count" className={COMPOSER_CLASSES} />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p id="assistant-question-hint" className="text-xs text-muted">{'Do not enter real confidential project information.'}</p>
                <p id="assistant-question-count" className="mt-1 font-mono text-xs tabular-nums text-muted">{question.length}/{MAX_ASSISTANT_QUESTION_LENGTH}</p>
              </div>
              <Button
                type="submit"
                loading={sending}
                disabled={!question.trim() || question.length > MAX_ASSISTANT_QUESTION_LENGTH}
                icon={<SendHorizontal aria-hidden="true" />}
              >
                {sending ? 'Sending…' : 'Send'}
              </Button>
            </div>
          </form>
        </div>
      </div>
      {escalationMessage && <AssistantEscalationDialog message={escalationMessage} onClose={() => setEscalationMessage(null)} onSuccess={handleEscalationSuccess} onAlreadyEscalated={refreshAfterAlreadyEscalated} />}
    </main>
  );
}
