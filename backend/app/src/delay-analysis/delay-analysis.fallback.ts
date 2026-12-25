import {
  analysisNoneExplanation,
  analysisRulesExplanation,
} from '../ai/guardrails/index.js';
import { rulePrimaryCause } from './delay-analysis.rules.js';
import {
  DELAY_CAUSE_LABELS,
  DELAY_INDICATOR_LABELS,
  DELAY_INDICATORS,
  DELAY_SEVERITY_LABELS,
  isAllowedActionTarget,
  type AnalysisContent,
  type AnalysisFactor,
  type AnalysisSuggestion,
  type DelayCause,
  type DelayIndicatorCode,
  type SuggestionAction,
} from './delay-analysis.types.js';
import type { AnalysisFacts } from './delay-analysis.facts.js';
import type { DelayIndicatorSnapshot } from './delay-indicators.service.js';

const MAX_FALLBACK_FACTORS = 4;
const MAX_FALLBACK_SUGGESTIONS = 4;

/** The cause that an indicator points to (contract 5.5, 17.4). */
function causeOfIndicator(
  code: DelayIndicatorCode,
  snapshot: DelayIndicatorSnapshot,
): DelayCause | null {
  switch (code) {
    case 'OVERDUE_TASKS':
    case 'MISSED_MILESTONES':
    case 'PAST_END_DATE':
      return 'SCHEDULE_SLIPPAGE';
    case 'BUDGET_OVERRUN':
    case 'SPEND_AHEAD_OF_PROGRESS':
      return 'BUDGET_PRESSURE';
    case 'RECENT_DELAY_LOGS':
      // With no allowed causes only the "most entries in the last 30 days"
      // step can answer, and it is what this indicator is about.
      return rulePrimaryCause(snapshot.categoryStats, []);
  }
}

/** Fixed sentence for a primary cause. It uses no numbers. */
const CAUSE_EXPLANATIONS: Readonly<Record<DelayCause, string>> = {
  RESOURCE_SHORTAGE:
    'Most of the recent delays were logged as a resource shortage.',
  SCOPE_CHANGE: 'Most of the recent delays were logged as a scope change.',
  EXTERNAL_FACTOR:
    'Most of the recent delays were logged as an external factor.',
  TECHNICAL_ISSUE:
    'Most of the recent delays were logged as a technical issue.',
  COMMUNICATION_DELAY:
    'Most of the recent delays were logged as a communication delay.',
  OTHER: 'Most of the recent delays were logged with another cause.',
  SCHEDULE_SLIPPAGE: 'Work is running behind its planned dates.',
  BUDGET_PRESSURE: 'Spending is putting pressure on the budget.',
};

interface SuggestionTemplate {
  actionType: SuggestionAction;
  text: string;
}

const TEMPLATES: Readonly<Record<DelayCause, SuggestionTemplate>> = {
  RESOURCE_SHORTAGE: {
    actionType: 'MANAGE_TEAM',
    text: 'Add a worker, or move one from a task that is on time to the overdue work.',
  },
  SCOPE_CHANGE: {
    actionType: 'EDIT_MILESTONE',
    text: 'Agree the changed scope and update the milestone date to match it.',
  },
  EXTERNAL_FACTOR: {
    actionType: 'LOG_DELAY',
    text: 'Record the outside cause on the delayed task and plan around it.',
  },
  TECHNICAL_ISSUE: {
    actionType: 'EDIT_TASK',
    text: 'Split the blocked task and set a realistic new due date.',
  },
  COMMUNICATION_DELAY: {
    actionType: 'EDIT_TASK',
    text: 'Confirm the owner and the due date of the overdue task with the team.',
  },
  OTHER: {
    actionType: 'LOG_DELAY',
    text: 'Record what is causing the delay so that it can be tracked.',
  },
  SCHEDULE_SLIPPAGE: {
    actionType: 'EDIT_TASK',
    text: 'Re-plan the overdue task, or move the end date if the work cannot catch up.',
  },
  BUDGET_PRESSURE: {
    actionType: 'REVIEW_EXPENSES',
    text: 'Review recent expenses against the remaining budget.',
  },
};

const PROJECT_DATES_TEXT =
  'Check that the project dates still fit the remaining work.';
const REPLAN_MILESTONE_TEXT =
  'Re-plan the missed milestone and agree a new target date.';

/** No indicator is active: no cause, no factors, no suggestions (13.3 step 3). */
export function buildNoneAnalysis(today: string): AnalysisContent {
  return {
    primaryCause: null,
    factors: [],
    suggestions: [],
    explanation: analysisNoneExplanation(today),
  };
}

/**
 * The rule-based analysis (contract 5.5, 17.3, 17.4). It makes no provider
 * call. Severity and its reasons are not part of the result: they always come
 * from the rules in the snapshot.
 */
export function buildFallbackAnalysis(
  snapshot: DelayIndicatorSnapshot,
  facts: AnalysisFacts,
): AnalysisContent {
  const { registry } = facts;
  const keep = (ids: ReadonlyArray<string | undefined>): string[] => {
    const kept = ids.filter(
      (id): id is string => id !== undefined && registry.has(id),
    );
    return kept.length > 0 ? kept : [facts.projectFactId];
  };
  const active = DELAY_INDICATORS.filter((code) =>
    snapshot.indicators.active.includes(code),
  );

  // One factor per active indicator, in indicator order.
  const allFactors: AnalysisFactor[] = [];
  for (const code of active) {
    const factorCause = causeOfIndicator(code, snapshot);
    const factId = facts.indicatorFactIds.get(code);
    const fact = factId ? registry.get(factId) : undefined;
    if (factorCause && fact) {
      allFactors.push({
        cause: factorCause,
        text: fact.text,
        evidence: [fact.id],
      });
    }
  }

  // At most 4 (exactly 1 for one active indicator). The primary cause's
  // factor survives the cut: it takes the place of the last kept factor.
  const factors = allFactors.slice(0, MAX_FALLBACK_FACTORS);
  const primaryFactor = allFactors.find(
    (factor) => factor.cause === snapshot.rulePrimaryCause,
  );
  if (
    primaryFactor &&
    !factors.includes(primaryFactor) &&
    !factors.some((factor) => factor.cause === snapshot.rulePrimaryCause)
  ) {
    factors[factors.length - 1] = primaryFactor;
  }

  // Primary cause: the rules of 4.7, with the fixed sentence of its type.
  const cause = snapshot.rulePrimaryCause;
  const causeFact = cause
    ? primaryEvidence(cause, active, snapshot, facts)
    : undefined;
  const primaryCause = cause
    ? {
        cause,
        explanation: CAUSE_EXPLANATIONS[cause],
        evidence: keep([causeFact]),
      }
    : null;

  const suggestions = buildSuggestions(snapshot, facts, factors, cause, active);

  return {
    primaryCause,
    factors,
    suggestions,
    explanation: analysisRulesExplanation(
      DELAY_SEVERITY_LABELS[snapshot.severity],
      cause ? DELAY_CAUSE_LABELS[cause] : 'not clear',
      active.map((code) => DELAY_INDICATOR_LABELS[code]),
    ),
  };
}

/** The fact that shows the primary cause: its indicator, else its entries. */
function primaryEvidence(
  cause: DelayCause,
  active: readonly DelayIndicatorCode[],
  snapshot: DelayIndicatorSnapshot,
  facts: AnalysisFacts,
): string | undefined {
  const indicator = active.find(
    (code) => causeOfIndicator(code, snapshot) === cause,
  );
  const fromIndicator = indicator
    ? facts.indicatorFactIds.get(indicator)
    : undefined;
  return fromIndicator ?? facts.delayLogFactIds.get(cause)?.[0];
}

function buildSuggestions(
  snapshot: DelayIndicatorSnapshot,
  facts: AnalysisFacts,
  factors: readonly AnalysisFactor[],
  primary: DelayCause | null,
  active: readonly DelayIndicatorCode[],
): AnalysisSuggestion[] {
  const worstTask = snapshot.overdueTasks[0];
  const worstMilestone = snapshot.missedMilestones[0];
  const milestoneTarget = worstMilestone
    ? { id: worstMilestone.id, title: worstMilestone.name }
    : snapshot.nextOpenMilestone
      ? {
          id: snapshot.nextOpenMilestone.id,
          title: snapshot.nextOpenMilestone.name,
        }
      : null;
  const project = {
    targetType: 'PROJECT' as const,
    targetId: snapshot.project.id,
    targetTitle: snapshot.project.name,
  };

  const forCause = (
    cause: DelayCause,
  ): Omit<AnalysisSuggestion, 'factorIndex' | 'evidence'> | null => {
    const template = TEMPLATES[cause];
    const task = worstTask
      ? {
          targetType: 'TASK' as const,
          targetId: worstTask.id,
          targetTitle: worstTask.title,
        }
      : null;
    switch (cause) {
      case 'RESOURCE_SHORTAGE':
      case 'OTHER':
      case 'BUDGET_PRESSURE':
        return { ...template, ...project };
      case 'SCOPE_CHANGE':
        return milestoneTarget
          ? {
              ...template,
              targetType: 'MILESTONE',
              targetId: milestoneTarget.id,
              targetTitle: milestoneTarget.title,
            }
          : null;
      case 'EXTERNAL_FACTOR':
      case 'TECHNICAL_ISSUE':
      case 'COMMUNICATION_DELAY':
        return task ? { ...template, ...task } : null;
      case 'SCHEDULE_SLIPPAGE':
        if (snapshot.indicators.schedule.isPastEndDate) {
          return { ...template, actionType: 'EDIT_PROJECT', ...project };
        }
        if (task) {
          return { ...template, ...task };
        }
        return worstMilestone
          ? {
              actionType: 'EDIT_MILESTONE',
              text: REPLAN_MILESTONE_TEXT,
              targetType: 'MILESTONE',
              targetId: worstMilestone.id,
              targetTitle: worstMilestone.name,
            }
          : null;
    }
  };

  // The primary cause first, then each factor's cause, without duplicates.
  const causes: DelayCause[] = [];
  for (const cause of [primary, ...factors.map((factor) => factor.cause)]) {
    if (cause && !causes.includes(cause)) {
      causes.push(cause);
    }
  }

  const suggestions: AnalysisSuggestion[] = [];
  for (const cause of causes) {
    if (suggestions.length >= MAX_FALLBACK_SUGGESTIONS) {
      break;
    }
    const base = forCause(cause);
    if (!base || !isAllowedActionTarget(base.actionType, base.targetType)) {
      continue;
    }
    const matching = factors.findIndex((factor) => factor.cause === cause);
    const factorIndex = matching >= 0 ? matching : 0;
    suggestions.push({
      ...base,
      factorIndex,
      evidence: factors[factorIndex]?.evidence ?? [facts.projectFactId],
    });
  }

  // The project dates check is not added when the project is already being
  // edited by another suggestion.
  const editsProject = suggestions.some(
    (item) =>
      item.actionType === 'EDIT_PROJECT' && item.targetType === 'PROJECT',
  );
  if (
    !editsProject &&
    (suggestions.length === 0 ||
      (suggestions.length === 1 && active.length >= 2))
  ) {
    suggestions.push({
      actionType: 'EDIT_PROJECT',
      text: PROJECT_DATES_TEXT,
      ...project,
      factorIndex: 0,
      evidence: factors[0]?.evidence ?? [facts.projectFactId],
    });
  }
  // One active indicator: exactly one suggestion (contract 13.3).
  return active.length <= 1 ? suggestions.slice(0, 1) : suggestions;
}
