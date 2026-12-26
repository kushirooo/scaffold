'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AI_SOURCE_LABELS,
  SUMMARY_TRIGGER_LABELS,
  type AiDigestItem,
} from '@/types/ai-summary';
import { latestEligibleAiDigestItems } from '@/lib/ai-summary-helpers';
import { apiAiSummaryService as aiSummaryService } from '@/services/aiSummaryService';
import { AiNotice } from '@/components/ai/ai-notice';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Message,
  SkeletonBlock,
  interactiveTileClasses,
  tileClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDateTime } from '@/lib/format';
import { useAiStatus } from '@/hooks/use-ai-status';

export default function AiDigestCard() {
  const { status } = useAiStatus();
  const [visibleItems, setVisibleItems] = useState<AiDigestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const digest = await aiSummaryService.fetchAiSummaryDigest();
      setVisibleItems(latestEligibleAiDigestItems(digest));
    } catch (loadError: unknown) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load AI summaries.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    aiSummaryService
      .fetchAiSummaryDigest()
      .then((digest) => {
        if (!active) return;
        setVisibleItems(latestEligibleAiDigestItems(digest));
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Unable to load AI summaries.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <Card id="ai-digest-section" aria-labelledby="ai-digest-heading">
      <CardHeader
        title="AI Summary Digest"
        headingId="ai-digest-heading"
        description="Latest project summaries from the last seven days."
        actions={
          !loading && !error ? (
            <Badge dot={false}>
              {visibleItems.length} {visibleItems.length === 1 ? 'Project' : 'Projects'}
            </Badge>
          ) : null
        }
      />

      <div className="space-y-4">
        <AiNotice feature="SUMMARY" status={status} />

        {loading ? (
          <SkeletonBlock label="Loading AI summary digest…" lines={4} />
        ) : error ? (
          <Message
            tone="error"
            action={
              <Button variant="secondary" size="compact" onClick={() => void load()}>
                Try Again
              </Button>
            }
          >
            {error}
          </Message>
        ) : visibleItems.length === 0 ? (
          <EmptyState
            title="No Recent Summaries"
            description="No AI summaries are available from the last seven days."
          />
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {visibleItems.map(({ projectId, projectName, summary }) => (
              <li key={projectId}>
                <article className={tileClasses({ className: cx('relative h-full', interactiveTileClasses) })}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link
                      href={`/projects/${encodeURIComponent(projectId)}?tab=insights`}
                      className="min-w-0 text-base font-semibold text-ink underline-offset-2 after:absolute after:inset-0 after:rounded-tile hover:text-brand-navy hover:underline"
                    >
                      {projectName}
                    </Link>
                    <Badge tone={summary.source === 'RULES' ? 'warning' : 'info'}>
                      {AI_SOURCE_LABELS[summary.source]}
                    </Badge>
                  </div>

                  <p className="mt-1 text-xs text-muted">
                    <span className="font-mono">{formatDateTime(summary.generatedAt, summary.generatedAt)}</span>
                    {' · '}
                    {SUMMARY_TRIGGER_LABELS[summary.trigger]}
                    {summary.model && (
                      <>
                        {' · '}
                        <span className="font-mono">{summary.model}</span>
                      </>
                    )}
                  </p>

                  <ul className="mt-3 space-y-2 text-sm text-body">
                    {summary.bullets.slice(0, 5).map((bullet, index) => (
                      <li key={`${summary.id}-${index}`} className="flex gap-2">
                        <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-navy" />
                        <span>{bullet.text}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
