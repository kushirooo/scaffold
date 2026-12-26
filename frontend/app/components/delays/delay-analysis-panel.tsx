'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AiNotice } from '@/components/ai/ai-notice';
import { useAiStatus } from '@/hooks/use-ai-status';
import {
  ANALYSIS_TRIGGER_LABELS,
  AI_SOURCE_LABELS,
  INDICATOR_LABELS,
  SEVERITY_LABELS,
  SUGGESTION_ACTION_LABELS,
  citedFacts,
  getSuggestionButtonAction,
  mergeAnalyses,
  type SuggestionButtonAction,
} from '@/lib/delay-analysis';
import { formatDelayDate, formatDelayDateTime, pluralize } from '@/lib/delays';
import { formatCurrency } from '@/lib/projects';
import { DELAY_SEVERITY_TONE } from '@/lib/tones';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Message,
  SkeletonBlock,
  buttonClasses,
  tileClasses,
} from '@/components/ui';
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
    <Card aria-labelledby="delay-analysis-title">
      <CardHeader
        title="AI Delay Analysis"
        headingId="delay-analysis-title"
        description="Finds what is behind the delay and suggests where to act. The analysis changes nothing: you make every change yourself."
      />

      <div className="space-y-4">
        <AiNotice status={aiStatus} feature="ANALYSIS" />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button onClick={() => void handleAnalyse()} loading={running}>
            {running ? 'Analysing…' : 'Analyse Now'}
          </Button>
          <p className="text-xs text-muted">
            {running
              ? 'Working on it. This can take up to 90 seconds. Please keep this page open.'
              : 'This can take up to 90 seconds.'}
          </p>
        </div>

        <div aria-live="polite">
          {runError && <Message tone="error">{runError}</Message>}
          {runDone && !runError && (
            <Message tone="success">The new analysis is at the top.</Message>
          )}
        </div>

        {refreshing && (
          <p role="status" className="text-xs text-muted">
            Refreshing…
          </p>
        )}

        {loading ? (
          <SkeletonBlock label="Loading delay analysis…" lines={4} />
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
                  <details className={tileClasses({ padded: false, className: 'overflow-hidden' })}>
                    <summary className="cursor-pointer rounded-tile px-4 py-3 text-sm font-semibold text-ink transition-colors hover:bg-canvas">
                      Earlier Analyses (<span className="font-mono tabular-nums">{older.length}</span>)
                    </summary>
                    <ul className="border-t border-edge">
                      {older.map((analysis) => (
                        <li key={analysis.id} className="border-b border-edge last:border-0">
                          <details>
                            <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-4 py-3 text-sm text-body transition-colors hover:bg-canvas">
                              <SeverityBadge severity={analysis.severity} />
                              <span className="font-mono tabular-nums">
                                {formatDelayDateTime(analysis.generatedAt)}
                              </span>
                              <span className="text-muted">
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
              <EmptyState
                title="No Analysis Yet"
                description="No delay analysis has been made for this project yet. Press “Analyse Now” to make one."
              />
            )}
          </>
        )}
      </div>
    </Card>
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
    <Message
      tone="error"
      action={
        <Button variant="secondary" size="compact" onClick={onRetry}>
          Try Again
        </Button>
      }
    >
      {message}
    </Message>
  );
}

function SeverityBadge({ severity }: { severity: DelayAnalysis['severity'] }) {
  return (
    <Badge tone={DELAY_SEVERITY_TONE[severity]}>
      Severity: {SEVERITY_LABELS[severity]}
    </Badge>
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
      className={tileClasses({ className: 'space-y-3 bg-canvas' })}
    >
      <h3 className="text-sm font-semibold text-ink">
        Delay Indicators{' '}
        <span className="font-normal text-muted">
          (as of <span className="font-mono">{formatDelayDate(indicators.today)}</span>)
        </span>
      </h3>

      {!indicators.hasDelay ? (
        <p className="text-sm text-body">
          No delay indicators are active.
        </p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-2">
            {indicators.active.map((code) => (
              <li key={code}>
                <Badge tone="warning">{INDICATOR_LABELS[code]}</Badge>
              </li>
            ))}
          </ul>

          <ul className="space-y-3 text-sm text-body">
            {active.has('OVERDUE_TASKS') && (
              <li>
                <p>
                  <span className="font-semibold text-ink">
                    {pluralize(overdueTasks.count, 'task')} overdue
                  </span>
                  , the worst {pluralize(overdueTasks.maxDaysLate, 'day')} late.
                </p>
                {overdueTasks.items.length > 0 && (
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-body">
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
                <p className="font-semibold text-ink">
                  {pluralize(missedMilestones.count, 'milestone')} missed
                </p>
                {missedMilestones.items.length > 0 && (
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-body">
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
                <span className="font-semibold text-ink">Past the end date:</span> the
                project was due to end on {formatDelayDate(schedule.endDate)}.
              </li>
            )}
            {active.has('BUDGET_OVERRUN') && (
              <li>
                <span className="font-semibold text-ink">Over budget</span> by{' '}
                {formatCurrency(Math.abs(budget.remaining))}.
              </li>
            )}
            {active.has('SPEND_AHEAD_OF_PROGRESS') &&
              budget.spendAheadPoints !== null && (
                <li>
                  <span className="font-semibold text-ink">
                    Spending is {budget.spendAheadPoints} points ahead of
                    progress
                  </span>{' '}
                  ({budget.percentUsed ?? 0}% of the budget used,{' '}
                  {schedule.completionPercent}% of the work complete).
                </li>
              )}
            {active.has('RECENT_DELAY_LOGS') && (
              <li>
                <span className="font-semibold text-ink">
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
    <details className="mt-1 text-xs text-muted">
      <summary className="w-fit cursor-pointer font-semibold text-brand-navy underline-offset-2 hover:underline">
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
      <Link href={action.href} className={buttonClasses({ variant: 'secondary', size: 'compact' })}>
        {label}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onPageAction(action)}
      className={buttonClasses({ variant: 'secondary', size: 'compact' })}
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
        <p className="text-xs text-muted">{metaParts.join(' · ')}</p>
      </div>

      {analysis.severityReasons.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-ink">
            Why This Severity
          </h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-body">
            {analysis.severityReasons.map((reason, index) => (
              <li key={index}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      {primaryCause && (
        <div className={tileClasses()}>
          <p className="text-xs font-medium uppercase tracking-caps text-muted">
            Primary Cause
          </p>
          <p className="mt-1 text-base font-semibold text-ink">
            {primaryCause.label}
          </p>
          <p className="mt-1 text-sm text-body">
            {primaryCause.explanation}
          </p>
          <WhyFacts evidence={primaryCause.evidence} facts={analysis.facts} />
        </div>
      )}

      {analysis.factors.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-ink">
            Contributing Factors
          </h3>
          <ul className="mt-1 space-y-2 text-sm text-body">
            {analysis.factors.map((factor, index) => (
              <li key={index}>
                <span className="font-semibold text-ink">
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
          <h3 className="text-sm font-semibold text-ink">
            Suggested Next Steps
          </h3>
          <ul className="mt-1 space-y-3">
            {analysis.suggestions.map((suggestion, index) => (
              <li
                key={index}
                className={tileClasses({ className: 'text-sm text-body' })}
              >
                <p>{suggestion.text}</p>
                <p className="mt-1 text-xs text-muted">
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
        <h3 className="text-sm font-semibold text-ink">In Plain Words</h3>
        <p className="mt-1 whitespace-pre-line text-sm text-body">
          {analysis.explanation}
        </p>
      </div>
    </div>
  );
}
