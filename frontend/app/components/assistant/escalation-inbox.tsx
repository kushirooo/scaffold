'use client';

import { AiNotice } from '@/components/ai/ai-notice';
import { useAiStatus } from '@/hooks/use-ai-status';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useSession } from '@/components/session-provider';
import AssistantCitations from '@/components/assistant/assistant-citations';
import {
  Badge,
  EmptyState,
  ListPanel,
  Message,
  PageHeader,
  SkeletonBlock,
  buttonClasses,
  interactiveTileClasses,
  pageContainerClasses,
  segmentedContainerClasses,
  segmentedItemClasses,
  tileClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDateTime } from '@/lib/format';
import { ESCALATION_STATUS_TONE, ROLE_TONE } from '@/lib/tones';
import { apiAssistantService as assistantService } from '@/services/assistantService';
import type { Escalation, EscalationStatus } from '@/types/assistant';

export default function EscalationInbox() {
  const { user } = useSession();
  const isAdmin = user?.role === 'ADMIN';
  const { status: aiStatus } = useAiStatus();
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
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <main className={pageContainerClasses}>
        <EmptyState
          className="mx-auto mt-12 max-w-xl"
          title="Admin Access Required"
          description="Only Admins can view the escalation inbox."
          action={<Link href="/assistant" className={buttonClasses()}>Back to Assistant</Link>}
        />
      </main>
    );
  }

  const items = status === 'OPEN' ? openItems : answeredItems;

  return (
    <main className={cx(pageContainerClasses, 'space-y-4')}>
      <AiNotice status={aiStatus} feature="ADMIN" />
      <PageHeader
        title="Escalations"
        description="Review questions users chose to send for Admin help."
      />
      <ListPanel
        title={status === 'OPEN' ? 'Open Escalations' : 'Answered Escalations'}
        headingId="escalation-list-heading"
        description={loading ? 'Loading escalations…' : `${openItems.length} open · ${answeredItems.length} answered`}
        notes="The inbox only lists escalations submitted by users. Admin replies appear in the user’s conversation history; no bell notification is sent."
        toolbar={
          <div className={segmentedContainerClasses} role="tablist" aria-label="Escalation status">
            {(['OPEN', 'ANSWERED'] as const).map((nextStatus) => {
              const active = status === nextStatus;
              return (
                <button key={nextStatus} type="button" role="tab" aria-selected={active} onClick={() => setStatus(nextStatus)} className={segmentedItemClasses(active)}>
                  {nextStatus === 'OPEN' ? 'Open' : 'Answered'}
                  <span className={cx('rounded-badge px-2 font-mono text-xs', active ? 'bg-white/20' : 'bg-canvas')}>{nextStatus === 'OPEN' ? openItems.length : answeredItems.length}</span>
                </button>
              );
            })}
          </div>
        }
      >
        {loading && <SkeletonBlock label="Loading escalations…" lines={4} />}
        {!loading && error && <Message tone="error">{error}</Message>}
        {!loading && !error && items.length === 0 && (
          <EmptyState
            title={status === 'OPEN' ? 'No Open Escalations' : 'No Answered Escalations'}
            description="User-submitted escalations will appear here."
          />
        )}
        {!loading && !error && items.length > 0 && (
          <ul className="grid gap-4">
            {items.map((item) => (
              <li key={item.id}>
                <article className={tileClasses({ className: cx('relative', interactiveTileClasses) })}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-semibold text-ink">{item.askedBy.name}</h3>
                        <Badge tone={ROLE_TONE} dot={false}>{item.askedBy.role === 'PROJECT_MANAGER' ? 'Project Manager' : 'Worker'}</Badge>
                        <Badge tone={ESCALATION_STATUS_TONE[item.status]}>{item.status === 'OPEN' ? 'Open' : 'Answered'}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted">Submitted <span className="font-mono">{formatDateTime(item.createdAt, 'Date unavailable')}</span></p>
                    </div>
                    {/* Stretched link: the whole tile opens the escalation. */}
                    <Link
                      href={`/assistant/escalations/${encodeURIComponent(item.id)}`}
                      className={buttonClasses({ size: 'compact', className: 'after:absolute after:inset-0 after:rounded-tile' })}
                    >
                      Open Escalation
                      <ArrowRight aria-hidden="true" />
                    </Link>
                  </div>
                  <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    <section className="rounded-tile bg-canvas p-4">
                      <h4 className="text-xs uppercase tracking-caps text-muted">Original Question</h4>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-normal text-ink">{item.question}</p>
                    </section>
                    <section className="rounded-tile border border-edge bg-surface p-4">
                      <h4 className="text-xs uppercase tracking-caps text-muted">Assistant Answer</h4>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-normal text-body">{item.answer}</p>
                    </section>
                  </div>
                  {item.note && <Message tone="info" className="mt-4"><span className="font-semibold">User note: </span>{item.note}</Message>}
                  {item.citations.length > 0 && (
                    <div className="relative z-10">
                      <AssistantCitations citations={item.citations} role="ADMIN" />
                    </div>
                  )}
                  {item.reply && <Message tone="success" className="mt-4"><span className="font-semibold">Admin reply: </span>{item.reply}</Message>}
                </article>
              </li>
            ))}
          </ul>
        )}
      </ListPanel>
    </main>
  );
}
