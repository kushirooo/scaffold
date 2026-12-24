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
} from './delay-analysis.ts';

const PROJECT_ID = '7d1c0a52-3b8e-4f6a-9c21-5e4a8b7f1d30';

// Shaped like §13.1 and §16.8.
const indicators = {
  projectId: PROJECT_ID,
  today: '2026-12-13',
  hasDelay: true,
  active: ['OVERDUE_TASKS', 'MISSED_MILESTONES', 'RECENT_DELAY_LOGS'],
  fingerprint:
    '9c1f0b6e2d4a8c7b5e3f1a0d9c8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e2d1c0b',
  overdueTasks: {
    count: 2,
    maxDaysLate: 12,
    items: [
      {
        id: 'd4e9b2a8-7f35-4ca6-8b21-8a3f6e9c5d72',
        title: 'Pour slab',
        dueDate: '2026-12-01',
        daysLate: 12,
        assigneeName: 'Mei Ling Tan',
        milestoneName: 'Foundation complete',
      },
    ],
  },
  missedMilestones: {
    count: 1,
    items: [
      {
        id: '2b71d5e4-8c06-4a39-a7f3-1d9e5c0b6a84',
        name: 'Foundation complete',
        targetDate: '2026-12-07',
        daysLate: 6,
        completionPercent: 60,
      },
    ],
  },
  schedule: {
    endDate: '2027-06-30',
    isPastEndDate: false,
    elapsedPercent: 34,
    completionPercent: 48,
  },
  budget: {
    total: 850000,
    spent: 552500.5,
    remaining: 297499.5,
    percentUsed: 65,
    alertLevel: 'NONE',
    isOverrun: false,
    spendAheadPoints: 17,
    isSpendAheadOfProgress: false,
  },
  delayLogs: {
    total: 7,
    last30Days: 3,
    byCategory: [{ category: 'RESOURCE_SHORTAGE', count: 3, last30Days: 2 }],
    recurring: [
      { category: 'RESOURCE_SHORTAGE', targetType: 'TASK', count: 2 },
    ],
  },
};

const analysis = {
  id: 'a1b2c3d4-0000-4000-8000-000000000001',
  projectId: PROJECT_ID,
  trigger: 'MANUAL',
  severity: 'HIGH',
  severityReasons: ['1 milestone is overdue: "Foundation complete" by 6 days.'],
  primaryCause: {
    code: 'RESOURCE_SHORTAGE',
    label: 'Resource Shortage',
    explanation: 'Two of the three recent delays were resource shortages.',
    evidence: ['F7', 'F8'],
  },
  factors: [
    {
      cause: 'SCHEDULE_SLIPPAGE',
      label: 'Schedule slippage',
      text: '"Pour slab" is 12 days late.',
      evidence: ['F2'],
    },
  ],
  suggestions: [
    {
      text: 'Add a worker to "Pour slab".',
      actionType: 'MANAGE_TEAM',
      targetType: 'PROJECT',
      targetId: PROJECT_ID,
      targetTitle: 'Riverside Hall',
      factorIndex: 0,
      evidence: ['F2', 'F7'],
    },
  ],
  explanation: 'The foundation is late because slab work is short of people.',
  indicators,
  facts: [
    { id: 'F2', type: 'TASK', text: 'Task "Pour slab": due 2026-12-01.' },
    { id: 'F7', type: 'DELAY_LOG', text: 'Delay logged on "Pour slab".' },
  ],
  source: 'RULES',
  model: null,
  generatedAt: '2026-12-13T03:00:00.000Z',
  requestedByName: 'Ahmad PM',
};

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
