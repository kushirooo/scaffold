/**
 * US11 delay analysis: label constants (Sprint3_API_Contract.md §2), the
 * suggestion-to-form mapping (§13.5) and shape guards for API replies.
 */
import type {
  AnalysisTrigger,
  DelayAnalysis,
  DelayAnalysisSuggestion,
  DelayIndicator,
  DelayIndicators,
  DelaySeverity,
  SuggestionAction,
} from '../types/delay-analysis';

export { AI_SOURCE_LABELS } from '../types/ai.ts';

export const SEVERITY_LABELS: Record<DelaySeverity, string> = {
  CRITICAL: 'Critical',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
  NONE: 'No delay',
};

export const INDICATOR_LABELS: Record<DelayIndicator, string> = {
  OVERDUE_TASKS: 'Overdue tasks',
  MISSED_MILESTONES: 'Missed milestones',
  PAST_END_DATE: 'Past the end date',
  BUDGET_OVERRUN: 'Over budget',
  SPEND_AHEAD_OF_PROGRESS: 'Spending ahead of progress',
  RECENT_DELAY_LOGS: 'Recent delays logged',
};

export const SUGGESTION_ACTION_LABELS: Record<SuggestionAction, string> = {
  EDIT_TASK: 'Edit task',
  EDIT_MILESTONE: 'Edit milestone',
  EDIT_PROJECT: 'Edit project dates or budget',
  MANAGE_TEAM: 'Manage team',
  LOG_DELAY: 'Log a delay',
  REVIEW_EXPENSES: 'Review expenses',
};

export const ANALYSIS_TRIGGER_LABELS: Record<AnalysisTrigger, string> = {
  AUTO: 'Automatic',
  MANUAL: 'On request',
};

/** Badge classes per severity. The badge always carries the text label too. */
export const SEVERITY_BADGE: Record<DelaySeverity, string> = {
  CRITICAL: 'border-red-300 bg-red-50 text-red-800',
  HIGH: 'border-orange-300 bg-orange-50 text-orange-900',
  MEDIUM: 'border-amber-300 bg-amber-50 text-amber-900',
  LOW: 'border-slate-300 bg-slate-50 text-slate-800',
  NONE: 'border-emerald-300 bg-emerald-50 text-emerald-900',
};

/** What a suggestion button does (§13.5). */
export type SuggestionButtonAction =
  | { kind: 'task-dialog'; taskId: string }
  | { kind: 'milestone-dialog'; milestoneId: string }
  | { kind: 'link'; href: string }
  | { kind: 'team-panel' }
  | {
      kind: 'log-delay';
      /** Pre-selected target; null when the suggestion points at the project. */
      target: { targetType: 'TASK' | 'MILESTONE'; targetId: string } | null;
    };

/**
 * Maps a suggestion to the existing form it opens, or null when the
 * suggestion is not usable (an edit action without a matching target).
 * The AI never changes data: every button only opens a form (G9).
 */
export function getSuggestionButtonAction(
  suggestion: Pick<
    DelayAnalysisSuggestion,
    'actionType' | 'targetType' | 'targetId'
  >,
  projectId: string,
): SuggestionButtonAction | null {
  switch (suggestion.actionType) {
    case 'EDIT_TASK':
      return suggestion.targetType === 'TASK' && suggestion.targetId
        ? { kind: 'task-dialog', taskId: suggestion.targetId }
        : null;
    case 'EDIT_MILESTONE':
      return suggestion.targetType === 'MILESTONE' && suggestion.targetId
        ? { kind: 'milestone-dialog', milestoneId: suggestion.targetId }
        : null;
    case 'EDIT_PROJECT':
      return { kind: 'link', href: `/projects/${projectId}/edit` };
    case 'MANAGE_TEAM':
      return { kind: 'team-panel' };
    case 'LOG_DELAY':
      return {
        kind: 'log-delay',
        target:
          (suggestion.targetType === 'TASK' ||
            suggestion.targetType === 'MILESTONE') &&
          suggestion.targetId
            ? {
                targetType: suggestion.targetType,
                targetId: suggestion.targetId,
              }
            : null,
      };
    case 'REVIEW_EXPENSES':
      return { kind: 'link', href: `/projects/${projectId}?tab=budget` };
    default:
      return null;
  }
}

/** The card shows the newest analysis and up to four older ones (§13.2). */
export const MAX_ANALYSES = 5;

/**
 * Merges analyses by id, newest first, at most 5. Where an id is in both lists
 * the second one wins. A list reply that was requested before a new analysis
 * finished therefore cannot drop that analysis.
 */
export function mergeAnalyses(
  current: readonly DelayAnalysis[],
  incoming: readonly DelayAnalysis[],
): DelayAnalysis[] {
  const byId = new Map<string, DelayAnalysis>();
  for (const analysis of [...current, ...incoming]) {
    byId.set(analysis.id, analysis);
  }
  const time = (analysis: DelayAnalysis) => {
    const parsed = Date.parse(analysis.generatedAt);
    return Number.isNaN(parsed) ? 0 : parsed;
  };
  return [...byId.values()]
    .sort((a, b) => time(b) - time(a))
    .slice(0, MAX_ANALYSES);
}

/** Facts cited by an item, in citation order. Unknown IDs are skipped. */
export function citedFacts<F extends { id: string }>(
  evidence: readonly string[],
  facts: readonly F[],
): F[] {
  const out: F[] = [];
  for (const id of evidence) {
    const fact = facts.find((candidate) => candidate.id === id);
    if (fact && !out.includes(fact)) out.push(fact);
  }
  return out;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === 'string';

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString);

/** Checks the parts of §13.1 that the screen reads. */
export function isDelayIndicators(value: unknown): value is DelayIndicators {
  if (!isRecord(value)) return false;
  const { overdueTasks, missedMilestones, schedule, budget, delayLogs } = value;
  return (
    isString(value.projectId) &&
    isString(value.today) &&
    typeof value.hasDelay === 'boolean' &&
    isStringArray(value.active) &&
    value.active.every((code) => Object.hasOwn(INDICATOR_LABELS, code)) &&
    isRecord(overdueTasks) &&
    typeof overdueTasks.count === 'number' &&
    typeof overdueTasks.maxDaysLate === 'number' &&
    Array.isArray(overdueTasks.items) &&
    isRecord(missedMilestones) &&
    typeof missedMilestones.count === 'number' &&
    Array.isArray(missedMilestones.items) &&
    isRecord(schedule) &&
    typeof schedule.isPastEndDate === 'boolean' &&
    isRecord(budget) &&
    typeof budget.isOverrun === 'boolean' &&
    isRecord(delayLogs) &&
    typeof delayLogs.last30Days === 'number'
  );
}

/** Checks the parts of §16.8 that the screen reads. */
export function isDelayAnalysis(value: unknown): value is DelayAnalysis {
  if (!isRecord(value)) return false;
  const cause = value.primaryCause;
  return (
    isString(value.id) &&
    isString(value.projectId) &&
    (value.trigger === 'AUTO' || value.trigger === 'MANUAL') &&
    isString(value.severity) &&
    Object.hasOwn(SEVERITY_LABELS, value.severity) &&
    isStringArray(value.severityReasons) &&
    (cause === null ||
      (isRecord(cause) &&
        isString(cause.label) &&
        isString(cause.explanation) &&
        isStringArray(cause.evidence))) &&
    Array.isArray(value.factors) &&
    value.factors.every(
      (factor) =>
        isRecord(factor) &&
        isString(factor.text) &&
        isString(factor.label) &&
        isStringArray(factor.evidence),
    ) &&
    Array.isArray(value.suggestions) &&
    value.suggestions.every(
      (suggestion) =>
        isRecord(suggestion) &&
        isString(suggestion.text) &&
        isString(suggestion.actionType) &&
        Object.hasOwn(SUGGESTION_ACTION_LABELS, suggestion.actionType) &&
        isStringArray(suggestion.evidence),
    ) &&
    isString(value.explanation) &&
    isDelayIndicators(value.indicators) &&
    Array.isArray(value.facts) &&
    value.facts.every(
      (fact) => isRecord(fact) && isString(fact.id) && isString(fact.text),
    ) &&
    (value.source === 'AI' || value.source === 'RULES') &&
    (value.model == null || isString(value.model)) &&
    isString(value.generatedAt) &&
    (value.requestedByName == null || isString(value.requestedByName))
  );
}
