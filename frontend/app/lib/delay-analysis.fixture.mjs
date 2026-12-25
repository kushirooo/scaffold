// Shaped like Sprint3_API_Contract.md §13.1 and §16.8. Shared by the delay analysis tests.
export const PROJECT_ID = '7d1c0a52-3b8e-4f6a-9c21-5e4a8b7f1d30';

// Shaped like §13.1 and §16.8.
export const indicators = {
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

export const analysis = {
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
