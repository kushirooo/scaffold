'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AI_SOURCE_LABELS,
  AI_SUMMARY_DEMO_NOTICE,
  SUMMARY_TRIGGER_LABELS,
  type AiDigestItem,
  type AiSummaryServiceMode,
} from '@/types/ai-summary';
import { latestEligibleAiDigestItems } from '@/lib/ai-summary-helpers';
import {
  getAiSummaryService,
  isAiSummaryDemoMode,
} from '@/services/aiSummaryService';

const dateFormatter = new Intl.DateTimeFormat('en-MY', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kuala_Lumpur',
});

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
}

export default function AiDigestCard({
  serviceMode,
}: {
  serviceMode?: AiSummaryServiceMode;
}) {
  const aiSummaryService = getAiSummaryService(serviceMode);
  const isDemoMode = isAiSummaryDemoMode(serviceMode);
  const [visibleItems, setVisibleItems] = useState<AiDigestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const digest = await aiSummaryService.fetchAiSummaryDigest();
      setVisibleItems(latestEligibleAiDigestItems(digest, Date.now()));
    } catch (loadError: unknown) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load AI summaries.',
      );
    } finally {
      setLoading(false);
    }
  }, [aiSummaryService]);

  useEffect(() => {
    let active = true;
    aiSummaryService
      .fetchAiSummaryDigest()
      .then((digest) => {
        if (!active) return;
        setVisibleItems(latestEligibleAiDigestItems(digest, Date.now()));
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
  }, [aiSummaryService]);

  return (
    <section
      id="ai-digest-section"
      aria-labelledby="ai-digest-heading"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="ai-digest-heading" className="text-lg font-semibold text-slate-900">
            AI Summary Digest
          </h2>
          <p className="text-xs text-slate-500">
            Latest project summaries from the last seven days.
          </p>
        </div>
        {!loading && !error && (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-mono font-medium text-slate-700">
            {visibleItems.length} {visibleItems.length === 1 ? 'project' : 'projects'}
          </span>
        )}
      </div>

      {isDemoMode && (
        <aside className="mb-4 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950" aria-label={AI_SUMMARY_DEMO_NOTICE.title}>
          <p className="font-semibold">{AI_SUMMARY_DEMO_NOTICE.title}</p>
          <p className="mt-1">{AI_SUMMARY_DEMO_NOTICE.description}</p>
        </aside>
      )}

      {loading ? (
        <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500" role="status" aria-live="polite">
          Loading AI summary digest…
        </p>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4" role="alert">
          <p className="text-sm text-red-800">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-900 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)]"
          >
            Retry
          </button>
        </div>
      ) : visibleItems.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">
          No AI summaries are available from the last seven days.
        </p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {visibleItems.map(({ projectId, projectName, summary }) => (
            <li key={projectId}>
              <article className="h-full rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Link
                    href={`/projects/${encodeURIComponent(projectId)}?tab=insights`}
                    className="min-w-0 text-sm font-semibold text-slate-900 underline decoration-transparent underline-offset-4 hover:text-brand-navy hover:decoration-current focus-visible:rounded-sm"
                  >
                    {projectName}
                  </Link>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                      summary.source === 'RULES'
                        ? 'border border-amber-300 bg-amber-50 text-amber-900'
                        : 'border border-indigo-200 bg-indigo-50 text-indigo-900'
                    }`}
                  >
                    {AI_SOURCE_LABELS[summary.source]}
                  </span>
                </div>

                <p className="mt-1 text-[11px] text-slate-500">
                  {formatDate(summary.generatedAt)} · {SUMMARY_TRIGGER_LABELS[summary.trigger]}
                </p>

                <ul className="mt-3 space-y-1.5 text-sm leading-5 text-slate-700">
                  {summary.bullets.slice(0, 5).map((bullet, index) => (
                    <li key={`${summary.id}-${index}`} className="flex gap-2">
                      <span aria-hidden="true" className="text-brand-navy">•</span>
                      <span>{bullet.text}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
