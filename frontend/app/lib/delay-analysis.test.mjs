import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_SOURCE_LABELS,
  ANALYSIS_TRIGGER_LABELS,
  INDICATOR_LABELS,
  SEVERITY_LABELS,
  SUGGESTION_ACTION_LABELS,
  citedFacts,
  getSuggestionButtonAction,
  isDelayAnalysis,
  isDelayIndicators,
  mergeAnalyses,
} from './delay-analysis.ts';

import { PROJECT_ID, analysis, indicators } from './delay-analysis.fixture.mjs';

test('severity labels follow §2, with "No delay" for NONE', () => {
  assert.deepEqual(SEVERITY_LABELS, {
    CRITICAL: 'Critical',
    HIGH: 'High',
    MEDIUM: 'Medium',
    LOW: 'Low',
    NONE: 'No delay',
  });
});

test('indicator labels follow §2', () => {
  assert.deepEqual(INDICATOR_LABELS, {
    OVERDUE_TASKS: 'Overdue tasks',
    MISSED_MILESTONES: 'Missed milestones',
    PAST_END_DATE: 'Past the end date',
    BUDGET_OVERRUN: 'Over budget',
    SPEND_AHEAD_OF_PROGRESS: 'Spending ahead of progress',
    RECENT_DELAY_LOGS: 'Recent delays logged',
  });
});

test('suggestion action, source and trigger labels follow §2', () => {
  assert.deepEqual(SUGGESTION_ACTION_LABELS, {
    EDIT_TASK: 'Edit task',
    EDIT_MILESTONE: 'Edit milestone',
    EDIT_PROJECT: 'Edit project dates or budget',
    MANAGE_TEAM: 'Manage team',
    LOG_DELAY: 'Log a delay',
    REVIEW_EXPENSES: 'Review expenses',
  });
  assert.deepEqual(AI_SOURCE_LABELS, {
    AI: 'AI-generated',
    RULES: 'Generated without AI',
  });
  assert.deepEqual(ANALYSIS_TRIGGER_LABELS, {
    AUTO: 'Automatic',
    MANUAL: 'On request',
  });
});

test('actionType maps to the existing form (§13.5)', () => {
  const at = (actionType, targetType, targetId = 'T1') =>
    getSuggestionButtonAction({ actionType, targetType, targetId }, PROJECT_ID);

  assert.deepEqual(at('EDIT_TASK', 'TASK'), {
    kind: 'task-dialog',
    taskId: 'T1',
  });
  assert.deepEqual(at('EDIT_MILESTONE', 'MILESTONE'), {
    kind: 'milestone-dialog',
    milestoneId: 'T1',
  });
  assert.deepEqual(at('EDIT_PROJECT', 'PROJECT'), {
    kind: 'link',
    href: `/projects/${PROJECT_ID}/edit`,
  });
  assert.deepEqual(at('MANAGE_TEAM', 'PROJECT'), { kind: 'team-panel' });
  assert.deepEqual(at('REVIEW_EXPENSES', 'PROJECT'), {
    kind: 'link',
    href: `/projects/${PROJECT_ID}?tab=budget`,
  });
});

test('LOG_DELAY pre-selects a task or milestone, but not the project', () => {
  const at = (targetType) =>
    getSuggestionButtonAction(
      { actionType: 'LOG_DELAY', targetType, targetId: 'X9' },
      PROJECT_ID,
    );
  assert.deepEqual(at('TASK'), {
    kind: 'log-delay',
    target: { targetType: 'TASK', targetId: 'X9' },
  });
  assert.deepEqual(at('MILESTONE'), {
    kind: 'log-delay',
    target: { targetType: 'MILESTONE', targetId: 'X9' },
  });
  assert.deepEqual(at('PROJECT'), { kind: 'log-delay', target: null });
});

test('an edit action without a matching target gives no button', () => {
  const at = (actionType, targetType) =>
    getSuggestionButtonAction(
      { actionType, targetType, targetId: 'T1' },
      PROJECT_ID,
    );
  assert.equal(at('EDIT_TASK', 'MILESTONE'), null);
  assert.equal(at('EDIT_MILESTONE', 'TASK'), null);
  assert.equal(at('EDIT_TASK', 'PROJECT'), null);
  assert.equal(
    getSuggestionButtonAction(
      { actionType: 'EDIT_TASK', targetType: 'TASK', targetId: '' },
      PROJECT_ID,
    ),
    null,
  );
});

test('citedFacts returns the cited facts in order and skips unknown IDs', () => {
  const facts = analysis.facts;
  assert.deepEqual(
    citedFacts(['F7', 'F99', 'F2', 'F7'], facts).map((f) => f.id),
    ['F7', 'F2'],
  );
  assert.deepEqual(citedFacts([], facts), []);
});

test('a §13.1 / §16.8 fixture passes the shape guards', () => {
  assert.equal(isDelayIndicators(indicators), true);
  assert.equal(isDelayAnalysis(analysis), true);
  const none = {
    ...analysis,
    severity: 'NONE',
    severityReasons: [],
    primaryCause: null,
    factors: [],
    suggestions: [],
    explanation: 'No delay indicators were found on 2026-12-13.',
    source: 'AI',
    model: 'deepseek-chat',
    trigger: 'AUTO',
    requestedByName: null,
  };
  assert.equal(isDelayAnalysis(none), true);
  assert.equal(SEVERITY_LABELS[none.severity], 'No delay');
});

test('the shape guards reject the old invented shape and bad values', () => {
  assert.equal(
    isDelayAnalysis({
      projectId: PROJECT_ID,
      projectName: 'x',
      analyzedAt: '2026-12-13T03:00:00Z',
      severityLevel: 'HIGH',
      primaryCause: 'text',
      plainLanguageSummary: 'x',
      contributingFactors: [],
      indicators: { overdueTasksCount: 1 },
      mitigationStrategies: [],
    }),
    false,
  );
  assert.equal(isDelayAnalysis({ ...analysis, severity: 'SEVERE' }), false);
  assert.equal(isDelayAnalysis({ ...analysis, source: 'MODEL' }), false);
  assert.equal(
    isDelayAnalysis({
      ...analysis,
      suggestions: [
        { ...analysis.suggestions[0], actionType: 'DELETE_PROJECT' },
      ],
    }),
    false,
  );
  assert.equal(isDelayAnalysis(null), false);
  assert.equal(
    isDelayIndicators({ ...indicators, active: ['NOT_AN_INDICATOR'] }),
    false,
  );
});

test('mergeAnalyses keeps a new analysis that a stale list reply lacks', () => {
  const at = (n, extra = {}) => ({
    ...analysis,
    id: `id-${n}`,
    generatedAt: `2026-12-${String(10 + n).padStart(2, '0')}T03:00:00.000Z`,
    ...extra,
  });
  const fresh = at(6);
  const staleReply = [at(5), at(4), at(3), at(2), at(1)];
  const merged = mergeAnalyses([fresh], staleReply);
  assert.deepEqual(
    merged.map((a) => a.id),
    ['id-6', 'id-5', 'id-4', 'id-3', 'id-2'],
  );
  // The same analysis arriving twice appears once, and the later copy wins.
  const again = mergeAnalyses([at(1)], [at(1, { explanation: 'later copy' })]);
  assert.equal(again.length, 1);
  assert.equal(again[0].explanation, 'later copy');
  assert.deepEqual(mergeAnalyses([], []), []);
});
