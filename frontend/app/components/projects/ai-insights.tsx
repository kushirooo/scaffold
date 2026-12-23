'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { shouldShowAiSummaryRetryHint } from '@/lib/ai-summary-helpers';
import {
  AI_SOURCE_LABELS,
  AI_SUMMARY_DEMO_NOTICE,
  SUMMARY_FOCUS_LABELS,
  SUMMARY_FOCUS_OPTIONS,
  SUMMARY_TRIGGER_LABELS,
  type AiSummary,
  type AiSummaryServiceMode,
  type Fact,
  type SummaryFocus,
} from '@/types/ai-summary';
import {
  getAiSummaryService,
  isAiSummaryDemoMode,
} from '@/services/aiSummaryService';

interface AiInsightsProps {
  projectId: string;
  serviceMode?: AiSummaryServiceMode;
}

const cardClass = 'rounded-2xl border border-slate-200 bg-white p-6 shadow-sm';
const dateFormatter = new Intl.DateTimeFormat('en-MY', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kuala_Lumpur',
});

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
}

function FactsList({ facts }: { facts: Fact[] }) {
  if (facts.length === 0) {
    return <p className="text-sm text-slate-600">No supporting facts were returned.</p>;
  }

  return (
    <ul className="mt-2 space-y-2">
      {facts.map((fact) => (
        <li key={fact.id} className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
          <span className="mr-2 font-mono text-xs font-semibold text-slate-500">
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
    <article className={cardClass}>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500">Generated</p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">
            {formatDate(summary.generatedAt)}
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            {SUMMARY_TRIGGER_LABELS[summary.trigger]} summary · {SUMMARY_FOCUS_LABELS[summary.focus]} focus
          </p>
        </div>
        <span
          className={`inline-flex w-fit items-center rounded-full px-3 py-1 text-xs font-semibold ${
            summary.source === 'RULES'
              ? 'border border-amber-300 bg-amber-50 text-amber-900'
              : 'border border-indigo-200 bg-indigo-50 text-indigo-900'
          }`}
        >
          {AI_SOURCE_LABELS[summary.source]}
        </span>
      </header>

      <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-y border-slate-100 py-3 text-sm">
        <div className="flex gap-1.5">
          <dt className="text-slate-500">Trigger:</dt>
          <dd className="font-medium text-slate-800">{SUMMARY_TRIGGER_LABELS[summary.trigger]}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-slate-500">Focus:</dt>
          <dd className="font-medium text-slate-800">{SUMMARY_FOCUS_LABELS[summary.focus]}</dd>
        </div>
        {summary.model && (
          <div className="flex gap-1.5">
            <dt className="text-slate-500">Model:</dt>
            <dd className="font-medium text-slate-800">{summary.model}</dd>
          </div>
        )}
        {summary.trigger === 'MANUAL' && summary.requestedByName?.trim() && (
          <div className="flex gap-1.5">
            <dt className="text-slate-500">Requested by:</dt>
            <dd className="font-medium text-slate-800">{summary.requestedByName.trim()}</dd>
          </div>
        )}
      </dl>

      {summary.triggerReason && (
        <p className="mt-4 text-sm text-slate-600">{summary.triggerReason}</p>
      )}

      <ul className="mt-5 space-y-4">
        {summary.bullets.slice(0, 5).map((bullet, index) => {
          const evidence = bullet.evidence
            .map((factId) => factsById.get(factId))
            .filter((fact): fact is Fact => Boolean(fact));

          return (
            <li key={`${summary.id}-${index}`} className="rounded-xl bg-slate-50 p-4">
              <div className="flex gap-3">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-brand-navy)] text-xs font-semibold text-white">
                  {index + 1}
                </span>
                <p className="text-sm leading-6 text-slate-800">{bullet.text}</p>
              </div>
              <details className="mt-3 pl-9">
                <summary className="w-fit cursor-pointer text-sm font-medium text-[var(--color-brand-navy)] underline decoration-indigo-300 underline-offset-4">
                  Why these points?
                </summary>
                <div className="mt-3 space-y-3 border-l-2 border-indigo-100 pl-3">
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reason</h4>
                    <p className="mt-1 text-sm text-slate-700">{bullet.reason}</p>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Evidence</h4>
                    <FactsList facts={evidence} />
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul>

      <details className="mt-5 border-t border-slate-100 pt-4">
        <summary className="w-fit cursor-pointer text-sm font-medium text-slate-700 underline underline-offset-4">
          View all source facts ({summary.facts.length})
        </summary>
        <FactsList facts={summary.facts} />
      </details>
    </article>
  );
}

export default function AiInsights({
  projectId,
  serviceMode,
}: AiInsightsProps) {
  const aiSummaryService = getAiSummaryService(serviceMode);
  const isDemoMode = isAiSummaryDemoMode(serviceMode);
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
  }, [aiSummaryService, projectId]);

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
  }, [aiSummaryService, projectId]);

  const handleGenerate = async () => {
    setGenerating(true);
    setGenerationError(null);
    setGenerationErrorStatus(null);
    try {
      const created = await aiSummaryService.generateProjectAiSummary(projectId, focus);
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
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-[var(--color-brand-navy)]">Project intelligence</p>
          <h2 id="ai-insights-heading" className="mt-1 text-2xl font-semibold text-slate-900">
            AI Insights
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Review project summaries and the recorded evidence behind each point.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:min-w-64">
          <label htmlFor="ai-summary-focus" className="text-sm font-medium text-slate-700">
            Summary focus
          </label>
          <select
            id="ai-summary-focus"
            value={focus}
            onChange={(event) => setFocus(event.target.value as SummaryFocus)}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)]"
          >
            {SUMMARY_FOCUS_OPTIONS.map((option) => (
              <option key={option} value={option}>{SUMMARY_FOCUS_LABELS[option]}</option>
            ))}
          </select>
        </div>
      </header>

      {isDemoMode && (
        <aside className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950" aria-label={AI_SUMMARY_DEMO_NOTICE.title}>
          <p className="font-semibold">{AI_SUMMARY_DEMO_NOTICE.title}</p>
          <p className="mt-1">{AI_SUMMARY_DEMO_NOTICE.description}</p>
        </aside>
      )}

      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--color-border-default)] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <p className="text-sm text-slate-600">Create a new summary using the selected focus.</p>
        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={generating || loading}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--color-brand-navy)] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--color-brand-navy-raised)] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)]"
        >
          {generating ? 'Generating summary…' : 'Generate Summary'}
        </button>
      </div>

      {generationError && (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          {generationError}
          {shouldShowAiSummaryRetryHint(generationErrorStatus) && ' You can try again with the button above.'}
        </p>
      )}

      {loading ? (
        <div className={cardClass} role="status" aria-live="polite">
          <p className="text-sm text-slate-600">Loading AI summary history…</p>
        </div>
      ) : loadError ? (
        <div className={cardClass}>
          <h3 className="font-semibold text-slate-900">Summary history unavailable</h3>
          <p className="mt-2 text-sm text-red-700" role="alert">{loadError}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-4 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)]"
          >
            Retry
          </button>
        </div>
      ) : summaries.length === 0 ? (
        <div className={`${cardClass} text-center`}>
          <h3 className="font-semibold text-slate-900">No summaries yet</h3>
          <p className="mt-2 text-sm text-slate-600">Generate a summary to see recent project updates here.</p>
        </div>
      ) : (
        <div className="space-y-4" aria-label="Summary history">
          {summaries.map((summary) => <SummaryCard key={summary.id} summary={summary} />)}
        </div>
      )}
    </section>
  );
}
