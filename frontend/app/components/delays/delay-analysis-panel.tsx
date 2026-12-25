'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AiNotice } from '@/components/ai/ai-notice';
import { useAiStatus } from '@/hooks/use-ai-status';
import {
  ANALYSIS_TRIGGER_LABELS,
  AI_SOURCE_LABELS,
  INDICATOR_LABELS,
  SEVERITY_BADGE,
  SEVERITY_LABELS,
  SUGGESTION_ACTION_LABELS,
  citedFacts,
  getSuggestionButtonAction,
  mergeAnalyses,
  type SuggestionButtonAction,
} from '@/lib/delay-analysis';
import { formatDelayDate, formatDelayDateTime, pluralize } from '@/lib/delays';
import { formatCurrency } from '@/lib/projects';
import {
  analyseNow,
  getDelayIndicators,
  listDelayAnalyses,
} from '@/services/delayAnalysisService';
import type { Fact } from '@/types/ai';
import type {
  DelayAnalysis,
  DelayAnalysisSuggestion,
  DelayIndicators,
} from '@/types/delay-analysis';

/** Suggestion actions that the project page performs (the rest are links). */
export type DelayAnalysisPageAction = Exclude<
  SuggestionButtonAction,
  { kind: 'link' }
>;

interface DelayAnalysisPanelProps {
  projectId: string;
  /** Bump to reload the indicators, for example after a delay is logged. */
  refreshKey?: number;
  onPageAction: (action: DelayAnalysisPageAction) => void;
}

const card = 'rounded-2xl border border-slate-200 bg-white p-6 shadow-sm';
const buttonOutline =
  'inline-flex min-h-9 items-center justify-center rounded-lg border border-brand-navy bg-white px-3 py-1.5 text-xs font-semibold text-brand-navy transition hover:bg-section-alt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy';

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function DelayAnalysisPanel({
  projectId,
  refreshKey = 0,
  onPageAction,
}: DelayAnalysisPanelProps) {
  const { status: aiStatus, refresh: refreshAiStatus } = useAiStatus();
  const [indicators, setIndicators] = useState<DelayIndicators | null>(null);
  const [indicatorsError, setIndicatorsError] = useState<string | null>(null);
  const [analyses, setAnalyses] = useState<DelayAnalysis[]>([]);
  const [analysesError, setAnalysesError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const requestKey = `${projectId}:${refreshKey}:${reloadTick}`;
  const [settledKey, setSettledKey] = useState<string | null>(null);
  // The first load shows "Loading…"; later reloads keep the old content on screen.
  const loading = settledKey === null;
  const refreshing = !loading && settledKey !== requestKey;

  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [runDone, setRunDone] = useState(false);
  const runningRef = useRef(false);
  // Indicator replies are applied in the order they were requested; an older one is dropped.
  const indicatorsRequested = useRef(0);
  const indicatorsApplied = useRef(0);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    const sequence = ++indicatorsRequested.current;

    Promise.allSettled([
      getDelayIndicators(projectId),
      listDelayAnalyses(projectId),
    ]).then(([indicatorResult, analysisResult]) => {
      if (cancelled) return;
      if (indicatorResult.status === 'fulfilled') {
        if (sequence > indicatorsApplied.current) {
          indicatorsApplied.current = sequence;
          setIndicators(indicatorResult.value);
        }
        setIndicatorsError(null);
      } else {
        setIndicatorsError(
          errorText(
            indicatorResult.reason,
            'Unable to load the delay indicators.',
          ),
        );
      }
      if (analysisResult.status === 'fulfilled') {
        // Merge, so a reply that was requested before a new analysis finished cannot drop it.
        setAnalyses((current) => mergeAnalyses(current, analysisResult.value));
        setAnalysesError(null);
      } else {
        setAnalysesError(
          errorText(
            analysisResult.reason,
            'Unable to load the delay analyses.',
          ),
        );
      }
      setSettledKey(requestKey);
    });

    return () => {
      cancelled = true;
    };
  }, [projectId, requestKey]);

  async function handleAnalyse() {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    setRunError(null);
    setRunDone(false);
    try {
      const result = await analyseNow(projectId);
      setAnalyses((current) => mergeAnalyses(current, [result]));
      setAnalysesError(null);
      setRunDone(true);
      // A fallback result means AI may be off: read the status again (§9.1).
      if (result.source === 'RULES') void refreshAiStatus();
      // The indicators may have moved since the page loaded; keep the old ones on failure.
      const sequence = ++indicatorsRequested.current;
      getDelayIndicators(projectId)
        .then((fresh) => {
          if (sequence > indicatorsApplied.current) {
            indicatorsApplied.current = sequence;
            setIndicators(fresh);
          }
        })
        .catch(() => undefined);
    } catch (error) {
      setRunError(errorText(error, 'Unable to run the delay analysis.'));
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }

  const [newest, ...older] = analyses;

  return (
    <section
      aria-labelledby="delay-analysis-title"
      className={`${card} space-y-5`}
    >
      <div>
        <h2
          id="delay-analysis-title"
          className="text-lg font-semibold text-slate-900"
        >
          AI delay analysis
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Finds what is behind the delay and suggests where to act. The analysis
          changes nothing: you make every change yourself.
        </p>
      </div>

      <AiNotice status={aiStatus} feature="ANALYSIS" />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={() => void handleAnalyse()}
          disabled={running}
          aria-busy={running}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-navy-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy disabled:opacity-60"
        >
          {running ? 'Analysing…' : 'Analyse now'}
        </button>
        <p className="text-xs text-slate-500">
          {running
            ? 'Working on it. This can take up to 90 seconds. Please keep this page open.'
            : 'This can take up to 90 seconds.'}
        </p>
      </div>

      <div aria-live="polite">
        {runError && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {runError}
          </p>
        )}
        {runDone && !runError && (
          <p
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
          >
            The new analysis is at the top.
          </p>
        )}
      </div>

      {refreshing && (
        <p role="status" className="text-xs text-slate-500">
          Refreshing…
        </p>
      )}

      {loading ? (
        <p className="py-4 text-center text-sm text-slate-500">
          Loading delay analysis…
        </p>
      ) : (
        <>
          {indicatorsError && (
            <LoadError
              message={indicatorsError}
              onRetry={() => setReloadTick((tick) => tick + 1)}
            />
          )}
          {indicators && <IndicatorsView indicators={indicators} />}

          {analysesError && (
            <LoadError
              message={analysesError}
              onRetry={() => setReloadTick((tick) => tick + 1)}
            />
          )}
          {newest ? (
            <div className="space-y-4">
              <AnalysisView
                analysis={newest}
                projectId={projectId}
                onPageAction={onPageAction}
              />
              {older.length > 0 && (
                <details className="rounded-xl border border-slate-200">
                  <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-800">
                    Earlier analyses ({older.length})
                  </summary>
                  <ul className="divide-y divide-slate-200 border-t border-slate-200">
                    {older.map((analysis) => (
                      <li key={analysis.id}>
                        <details>
                          <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-4 py-3 text-sm text-slate-800">
                            <SeverityBadge severity={analysis.severity} />
                            <span>
                              {formatDelayDateTime(analysis.generatedAt)}
                            </span>
                            <span className="text-slate-500">
                              {AI_SOURCE_LABELS[analysis.source]}
                            </span>
                          </summary>
                          <div className="px-4 pb-4">
                            <AnalysisView
                              analysis={analysis}
                              projectId={projectId}
                              onPageAction={onPageAction}
                              showActions={false}
                            />
                          </div>
                        </details>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          ) : analysesError ? null : (
            <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-600">
              No delay analysis has been made for this project yet. Press
              &ldquo;Analyse now&rdquo; to make one.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
    >
      {message}
      <button
        type="button"
        onClick={onRetry}
        className="ml-3 font-semibold underline"
      >
        Retry
      </button>
    </div>
  );
}

function SeverityBadge({ severity }: { severity: DelayAnalysis['severity'] }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${SEVERITY_BADGE[severity]}`}
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full bg-current"
      />
      Severity: {SEVERITY_LABELS[severity]}
    </span>
  );
}

function IndicatorsView({ indicators }: { indicators: DelayIndicators }) {
  const { overdueTasks, missedMilestones, schedule, budget, delayLogs } =
    indicators;
  const active = new Set(indicators.active);

  return (
    <div
      aria-label="Delay indicators"
      role="group"
      className="space-y-3 rounded-xl border border-slate-200 bg-canvas p-4"
    >
      <h3 className="text-sm font-semibold text-slate-900">
        Delay indicators{' '}
        <span className="font-normal text-slate-500">
          (as of {formatDelayDate(indicators.today)})
        </span>
      </h3>

      {!indicators.hasDelay ? (
        <p className="text-sm text-slate-700">
          No delay indicators are active.
        </p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-2">
            {indicators.active.map((code) => (
              <li
                key={code}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-800"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-brand-navy"
                />
                {INDICATOR_LABELS[code]}
              </li>
            ))}
          </ul>

          <ul className="space-y-3 text-sm text-slate-800">
            {active.has('OVERDUE_TASKS') && (
              <li>
                <p>
                  <span className="font-semibold">
                    {pluralize(overdueTasks.count, 'task')} overdue
                  </span>
                  , the worst {pluralize(overdueTasks.maxDaysLate, 'day')} late.
                </p>
                {overdueTasks.items.length > 0 && (
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-700">
                    {overdueTasks.items.map((task) => (
                      <li key={task.id}>
                        {task.title}: {pluralize(task.daysLate, 'day')} late
                        (due {formatDelayDate(task.dueDate)}),{' '}
                        {task.assigneeName}
                        {task.milestoneName ? `, ${task.milestoneName}` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )}
            {active.has('MISSED_MILESTONES') && (
              <li>
                <p className="font-semibold">
                  {pluralize(missedMilestones.count, 'milestone')} missed
                </p>
                {missedMilestones.items.length > 0 && (
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-700">
                    {missedMilestones.items.map((milestone) => (
                      <li key={milestone.id}>
                        {milestone.name}: {pluralize(milestone.daysLate, 'day')}{' '}
                        late (target {formatDelayDate(milestone.targetDate)}),{' '}
                        {milestone.completionPercent}% complete
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )}
            {active.has('PAST_END_DATE') && (
              <li>
                <span className="font-semibold">Past the end date:</span> the
                project was due to end on {formatDelayDate(schedule.endDate)}.
              </li>
            )}
            {active.has('BUDGET_OVERRUN') && (
              <li>
                <span className="font-semibold">Over budget</span> by{' '}
                {formatCurrency(Math.abs(budget.remaining))}.
              </li>
            )}
            {active.has('SPEND_AHEAD_OF_PROGRESS') &&
              budget.spendAheadPoints !== null && (
                <li>
                  <span className="font-semibold">
                    Spending is {budget.spendAheadPoints} points ahead of
                    progress
                  </span>{' '}
                  ({budget.percentUsed ?? 0}% of the budget used,{' '}
                  {schedule.completionPercent}% of the work complete).
                </li>
              )}
            {active.has('RECENT_DELAY_LOGS') && (
              <li>
                <span className="font-semibold">
                  {pluralize(delayLogs.last30Days, 'delay')} logged
                </span>{' '}
                in the last 30 days.
              </li>
            )}
          </ul>
        </>
      )}
    </div>
  );
}

function WhyFacts({ evidence, facts }: { evidence: string[]; facts: Fact[] }) {
  const cited = citedFacts(evidence, facts);
  if (cited.length === 0) return null;
  return (
    <details className="mt-1 text-xs text-slate-600">
      <summary className="cursor-pointer font-semibold text-brand-navy">
        Why?
      </summary>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {cited.map((fact) => (
          <li key={fact.id}>{fact.text}</li>
        ))}
      </ul>
    </details>
  );
}

function SuggestionButton({
  suggestion,
  projectId,
  onPageAction,
}: {
  suggestion: DelayAnalysisSuggestion;
  projectId: string;
  onPageAction: (action: DelayAnalysisPageAction) => void;
}) {
  const action = getSuggestionButtonAction(suggestion, projectId);
  if (!action) return null;
  const label = SUGGESTION_ACTION_LABELS[suggestion.actionType];
  if (action.kind === 'link') {
    return (
      <Link href={action.href} className={buttonOutline}>
        {label}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onPageAction(action)}
      className={buttonOutline}
    >
      {label}
    </button>
  );
}

function AnalysisView({
  analysis,
  projectId,
  onPageAction,
  showActions = true,
}: {
  analysis: DelayAnalysis;
  projectId: string;
  onPageAction: (action: DelayAnalysisPageAction) => void;
  showActions?: boolean;
}) {
  const { primaryCause } = analysis;
  const metaParts = [
    AI_SOURCE_LABELS[analysis.source],
    analysis.model,
    formatDelayDateTime(analysis.generatedAt),
    ANALYSIS_TRIGGER_LABELS[analysis.trigger],
    analysis.trigger === 'MANUAL' && analysis.requestedByName
      ? `requested by ${analysis.requestedByName}`
      : null,
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <SeverityBadge severity={analysis.severity} />
        <p className="text-xs text-slate-600">{metaParts.join(' · ')}</p>
      </div>

      {analysis.severityReasons.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Why this severity
          </h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
            {analysis.severityReasons.map((reason, index) => (
              <li key={index}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      {primaryCause && (
        <div className="rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-mono uppercase text-slate-500">
            Primary cause
          </p>
          <p className="mt-0.5 text-base font-semibold text-slate-900">
            {primaryCause.label}
          </p>
          <p className="mt-1 text-sm text-slate-700">
            {primaryCause.explanation}
          </p>
          <WhyFacts evidence={primaryCause.evidence} facts={analysis.facts} />
        </div>
      )}

      {analysis.factors.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Contributing factors
          </h3>
          <ul className="mt-1 space-y-2 text-sm text-slate-700">
            {analysis.factors.map((factor, index) => (
              <li key={index}>
                <span className="font-semibold text-slate-900">
                  {factor.label}:
                </span>{' '}
                {factor.text}
                <WhyFacts evidence={factor.evidence} facts={analysis.facts} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {analysis.suggestions.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Suggested next steps
          </h3>
          <ul className="mt-1 space-y-3">
            {analysis.suggestions.map((suggestion, index) => (
              <li
                key={index}
                className="rounded-xl border border-slate-200 p-3 text-sm text-slate-700"
              >
                <p>{suggestion.text}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {suggestion.targetTitle}
                  {analysis.factors[suggestion.factorIndex]
                    ? ` · for: ${analysis.factors[suggestion.factorIndex].label}`
                    : ''}
                </p>
                <WhyFacts
                  evidence={suggestion.evidence}
                  facts={analysis.facts}
                />
                {showActions && (
                  <div className="mt-2">
                    <SuggestionButton
                      suggestion={suggestion}
                      projectId={projectId}
                      onPageAction={onPageAction}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h3 className="text-sm font-semibold text-slate-900">In plain words</h3>
        <p className="mt-1 whitespace-pre-line text-sm text-slate-700">
          {analysis.explanation}
        </p>
      </div>
    </div>
  );
}
