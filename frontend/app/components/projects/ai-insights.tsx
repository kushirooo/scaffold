'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { shouldShowAiSummaryRetryHint } from '@/lib/ai-summary-helpers';
import {
  AI_SOURCE_LABELS,
  SUMMARY_FOCUS_LABELS,
  SUMMARY_FOCUS_OPTIONS,
  SUMMARY_TRIGGER_LABELS,
  type AiSummary,
  type Fact,
  type SummaryFocus,
} from '@/types/ai-summary';
import { apiAiSummaryService as aiSummaryService } from '@/services/aiSummaryService';
import { AiNotice } from '@/components/ai/ai-notice';
import { useAiStatus } from '@/hooks/use-ai-status';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Message,
  Select,
  SkeletonBlock,
  linkClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDateTime } from '@/lib/format';

interface AiInsightsProps {
  projectId: string;
}

const overlineClasses = 'text-xs font-medium uppercase tracking-caps text-muted';

function FactsList({ facts }: { facts: Fact[] }) {
  if (facts.length === 0) {
    return <p className="text-sm text-muted">No supporting facts were returned.</p>;
  }

  return (
    <ul className="mt-2 space-y-2">
      {facts.map((fact) => (
        <li key={fact.id} className="rounded-message bg-canvas p-3 text-sm text-body">
          <span className="mr-2 font-mono text-xs font-medium text-muted">
            {fact.type}
          </span>
          {fact.text}
        </li>
      ))}
    </ul>
  );
}

function SummaryCard({ summary }: { summary: AiSummary }) {
  const factsById = useMemo(
    () => new Map(summary.facts.map((fact) => [fact.id, fact])),
    [summary.facts],
  );

  return (
    <Card as="article">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className={overlineClasses}>Generated</p>
          <h3 className="mt-1 text-xl font-semibold text-ink">
            {formatDateTime(summary.generatedAt, summary.generatedAt)}
          </h3>
          <p className="mt-1 text-xs text-muted">
            {SUMMARY_TRIGGER_LABELS[summary.trigger]} summary · {SUMMARY_FOCUS_LABELS[summary.focus]} focus
          </p>
        </div>
        <Badge tone={summary.source === 'RULES' ? 'warning' : 'info'} className="w-fit">
          {AI_SOURCE_LABELS[summary.source]}
        </Badge>
      </header>

      <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-y border-divider py-3 text-xs">
        <div className="flex gap-1.5">
          <dt className="text-muted">Trigger:</dt>
          <dd className="font-medium text-body">{SUMMARY_TRIGGER_LABELS[summary.trigger]}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-muted">Focus:</dt>
          <dd className="font-medium text-body">{SUMMARY_FOCUS_LABELS[summary.focus]}</dd>
        </div>
        {summary.model && (
          <div className="flex gap-1.5">
            <dt className="text-muted">Model:</dt>
            <dd className="font-mono font-medium text-body">{summary.model}</dd>
          </div>
        )}
        {summary.trigger === 'MANUAL' && summary.requestedByName?.trim() && (
          <div className="flex gap-1.5">
            <dt className="text-muted">Requested by:</dt>
            <dd className="font-medium text-body">{summary.requestedByName.trim()}</dd>
          </div>
        )}
      </dl>

      {summary.triggerReason && (
        <p className="mt-4 text-sm text-body">{summary.triggerReason}</p>
      )}

      <ul className="mt-5 space-y-3">
        {summary.bullets.slice(0, 5).map((bullet, index) => {
          const evidence = bullet.evidence
            .map((factId) => factsById.get(factId))
            .filter((fact): fact is Fact => Boolean(fact));

          return (
            <li key={`${summary.id}-${index}`} className="rounded-card bg-canvas p-4">
              <div className="flex gap-3">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-navy font-mono text-xs font-semibold text-white">
                  {index + 1}
                </span>
                <p className="text-sm text-body">{bullet.text}</p>
              </div>
              <details className="mt-3 pl-9">
                <summary className={cx('w-fit cursor-pointer text-sm', linkClasses)}>
                  Why These Points?
                </summary>
                <div className="mt-3 space-y-3 border-l-2 border-outline pl-3">
                  <div>
                    <h4 className={overlineClasses}>Reason</h4>
                    <p className="mt-1 text-sm text-body">{bullet.reason}</p>
                  </div>
                  <div>
                    <h4 className={overlineClasses}>Evidence</h4>
                    <FactsList facts={evidence} />
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul>

      <details className="mt-5 border-t border-divider pt-4">
        <summary className={cx('w-fit cursor-pointer text-sm', linkClasses)}>
          View All Source Facts ({summary.facts.length})
        </summary>
        <FactsList facts={summary.facts} />
      </details>
    </Card>
  );
}

export default function AiInsights({ projectId }: AiInsightsProps) {
  const { status, refresh } = useAiStatus();
  const [summaries, setSummaries] = useState<AiSummary[]>([]);
  const [focus, setFocus] = useState<SummaryFocus>('GENERAL');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generationErrorStatus, setGenerationErrorStatus] = useState<number | null>(null);
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const history = await aiSummaryService.fetchProjectAiSummaries(projectId);
      setSummaries(
        [...history]
          .sort((a, b) => Date.parse(b.generatedAt) - Date.parse(a.generatedAt))
          .slice(0, 10),
      );
    } catch (error: unknown) {
      setLoadError(error instanceof Error ? error.message : 'Unable to load AI summaries.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    let active = true;
    aiSummaryService
      .fetchProjectAiSummaries(projectId)
      .then((history) => {
        if (!active) return;
        setSummaries(
          [...history]
            .sort((a, b) => Date.parse(b.generatedAt) - Date.parse(a.generatedAt))
            .slice(0, 10),
        );
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(
          error instanceof Error ? error.message : 'Unable to load AI summaries.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  const handleGenerate = async () => {
    setGenerating(true);
    setGenerationError(null);
    setGenerationErrorStatus(null);
    try {
      const created = await aiSummaryService.generateProjectAiSummary(projectId, focus);
      if (created.source === 'RULES') void refresh();
      setSummaries((current) =>
        [created, ...current.filter((item) => item.id !== created.id)]
          .sort((a, b) => Date.parse(b.generatedAt) - Date.parse(a.generatedAt))
          .slice(0, 10),
      );
    } catch (error: unknown) {
      setGenerationError(error instanceof Error ? error.message : 'Unable to generate a summary.');
      setGenerationErrorStatus(error instanceof ApiError ? error.status : null);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <section className="space-y-6" aria-labelledby="ai-insights-heading">
      <AiNotice feature="SUMMARY" status={status} />

      <Card>
        <CardHeader
          title={<span id="ai-insights-heading">AI Insights</span>}
          description="Review project summaries and the recorded evidence behind each point. Choose a focus to create a new summary."
        />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <Field
            label="Summary Focus"
            htmlFor="ai-summary-focus"
            className="sm:w-72"
          >
            <Select
              id="ai-summary-focus"
              value={focus}
              onChange={(event) => setFocus(event.target.value as SummaryFocus)}
            >
              {SUMMARY_FOCUS_OPTIONS.map((option) => (
                <option key={option} value={option}>{SUMMARY_FOCUS_LABELS[option]}</option>
              ))}
            </Select>
          </Field>
          <Button
            onClick={() => void handleGenerate()}
            loading={generating}
            disabled={loading}
          >
            {generating ? 'Generating Summary…' : 'Generate Summary'}
          </Button>
        </div>
      </Card>

      {generationError && (
        <Message tone="error">
          {generationError}
          {shouldShowAiSummaryRetryHint(generationErrorStatus) && ' You can try again with the button above.'}
        </Message>
      )}

      {loading ? (
        <Card>
          <SkeletonBlock label="Loading AI summary history…" lines={4} />
        </Card>
      ) : loadError ? (
        <Message
          tone="error"
          title="Summary History Unavailable"
          action={
            <Button variant="secondary" size="compact" onClick={() => void load()}>
              Try Again
            </Button>
          }
        >
          {loadError}
        </Message>
      ) : summaries.length === 0 ? (
        <EmptyState
          title="No Summaries Yet"
          description="Generate a summary to see recent project updates here."
        />
      ) : (
        <div className="space-y-6" aria-label="Summary history">
          {summaries.map((summary) => <SummaryCard key={summary.id} summary={summary} />)}
        </div>
      )}
    </section>
  );
}
