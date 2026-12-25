/** Contract-shaped US10 fixtures for local frontend development only. */

import type {
  AiDigestItem,
  AiSummary,
  AiSummaryService,
  AiSummaryDigestResponse,
  AiSummaryListResponse,
  GenerateAiSummaryResponse,
  SummaryBullet,
  SummaryFocus,
} from '../types/ai-summary';
import { HEALTH_STATUS_LABELS, type HealthStatus } from '../types/milestone.ts';

const PROJECT_ID = '7d1c0a52-3b8e-4f6a-9c21-5e4a8b7f1d30';
const MOCK_REFERENCE_TIME = Date.now();
const HOUR_IN_MS = 60 * 60 * 1000;
const FOUNDATION_HEALTH: HealthStatus = 'YELLOW';

function mockTimestampHoursAgo(hours: number, referenceTime = MOCK_REFERENCE_TIME): string {
  return new Date(referenceTime - hours * HOUR_IN_MS).toISOString();
}

export const MOCK_AI_SUMMARY: AiSummary = {
  id: 'b3b7c9c2-0d7b-4e3a-9f11-3b8e7f4a6d25',
  projectId: PROJECT_ID,
  trigger: 'DAILY',
  triggerReason: null,
  focus: 'GENERAL',
  periodStart: mockTimestampHoursAgo(26),
  periodEnd: mockTimestampHoursAgo(2),
  bullets: [
    {
      text: 'A new task, "Inspect site drainage," was added and assigned to Mei Ling Tan.',
      area: 'TASKS',
      reason: 'The task was created during this summary period and has an assignee.',
      evidence: ['F1'],
    },
    {
      text: 'Two tasks were completed: "Order rebar" and "Site survey."',
      area: 'TASKS',
      reason: 'Both tasks changed to Completed during this summary period.',
      evidence: ['F2'],
    },
    {
      text: `The "Foundation complete" milestone is marked ${HEALTH_STATUS_LABELS[FOUNDATION_HEALTH]} with two tasks still open.`,
      area: 'MILESTONES',
      reason: 'The milestone health changed after its target date passed with work remaining.',
      evidence: ['F3'],
    },
    {
      text: 'The project budget increased by RM 12,400 following the updated steel quotation.',
      area: 'BUDGET',
      reason: 'The approved budget adjustment was recorded during this summary period.',
      evidence: ['F4'],
    },
  ],
  facts: [
    {
      id: 'F1',
      type: 'TASK',
      text: 'Task "Inspect site drainage" was created during the sample period and assigned to Mei Ling Tan.',
    },
    {
      id: 'F2',
      type: 'TASK',
      text: 'Tasks "Order rebar" and "Site survey" changed from In Progress to Completed during the sample period.',
    },
    {
      id: 'F3',
      type: 'MILESTONE',
      text: `Milestone "Foundation complete" has ${FOUNDATION_HEALTH} health (${HEALTH_STATUS_LABELS[FOUNDATION_HEALTH]}); its target date passed with 3 of 5 tasks completed.`,
    },
    {
      id: 'F4',
      type: 'BUDGET',
      text: 'Approved project budget changed from RM 1,240,000 to RM 1,252,400 during the sample period.',
    },
    {
      id: 'F5',
      type: 'TASK',
      text: 'Task "Repair temporary access path" remained In Progress after its due date.',
    },
    {
      id: 'F6',
      type: 'DELAY_LOG',
      text: 'The structural inspection was rescheduled three days later because access repairs were incomplete.',
    },
    {
      id: 'F7',
      type: 'EXPENSE',
      text: 'Recorded project expenses total RM 892,000 in the sample project records.',
    },
    {
      id: 'F8',
      type: 'BUDGET',
      text: 'The revised RM 1,252,400 budget has RM 360,400 remaining after RM 892,000 in recorded expenses.',
    },
  ],
  source: 'RULES',
  model: null,
  generatedAt: mockTimestampHoursAgo(2),
  requestedByName: null,
};

const eventBullets = [
  MOCK_AI_SUMMARY.bullets[3],
  MOCK_AI_SUMMARY.bullets[0],
  MOCK_AI_SUMMARY.bullets[2],
];
const eventEvidenceIds = new Set(eventBullets.flatMap((bullet) => bullet.evidence));

export const MOCK_EVENT_AI_SUMMARY: AiSummary = {
  ...MOCK_AI_SUMMARY,
  id: '6f4a2d8c-1b3e-4f5a-9c7d-2e1f8a6b5c40',
  trigger: 'EVENT',
  triggerReason: 'A project budget update was approved.',
  focus: 'GENERAL',
  periodStart: mockTimestampHoursAgo(50),
  periodEnd: mockTimestampHoursAgo(26),
  generatedAt: mockTimestampHoursAgo(26),
  bullets: eventBullets,
  facts: MOCK_AI_SUMMARY.facts.filter((fact) => eventEvidenceIds.has(fact.id)),
};

export const MOCK_MANUAL_AI_SUMMARY: AiSummary = {
  ...MOCK_AI_SUMMARY,
  id: '4c3d2e1f-0a9b-4c8d-8e7f-6a5b4c3d2e1f',
  trigger: 'MANUAL',
  source: 'RULES',
  model: null,
  generatedAt: mockTimestampHoursAgo(0.5),
  requestedByName: 'Faizal Ibrahim',
  bullets: MOCK_AI_SUMMARY.bullets.map((bullet) => ({
    ...bullet,
    reason: 'Generated without AI from the sample project facts.',
  })),
};

export const MOCK_AI_SUMMARY_LIST_RESPONSE: AiSummaryListResponse = {
  data: [MOCK_AI_SUMMARY, MOCK_EVENT_AI_SUMMARY],
};

export const MOCK_GENERATE_AI_SUMMARY_RESPONSE: GenerateAiSummaryResponse = {
  message: 'Summary created.',
  data: MOCK_MANUAL_AI_SUMMARY,
};

export const MOCK_AI_SUMMARY_DIGEST_RESPONSE: AiSummaryDigestResponse = {
  data: [
    {
      projectId: PROJECT_ID,
      projectName: 'Taman Melati School Block B',
      summary: {
        id: MOCK_AI_SUMMARY.id,
        trigger: MOCK_AI_SUMMARY.trigger,
        focus: MOCK_AI_SUMMARY.focus,
        bullets: MOCK_AI_SUMMARY.bullets.map(({ text }) => ({ text })),
        source: MOCK_AI_SUMMARY.source,
        model: MOCK_AI_SUMMARY.model,
        generatedAt: MOCK_AI_SUMMARY.generatedAt,
      },
    },
    {
      projectId: '8e2d1b43-4c9f-4a61-b824-6f5c3d7e9a10',
      projectName: 'Johor Bahru Community Clinic',
      summary: {
        id: '91b2c3d4-e5f6-4789-a012-3456789bcdef',
        trigger: 'EVENT',
        focus: 'GENERAL',
        bullets: [
          { text: 'The approved budget increased by RM 8,000 after a materials review.' },
          { text: 'A new electrical inspection task was added for next week.' },
          { text: 'The fit-out milestone was moved forward by two days.' },
        ],
        source: 'RULES',
        model: null,
        generatedAt: mockTimestampHoursAgo(72),
      },
    },
  ],
};

const MOCK_GENERATED_BULLETS: Record<SummaryFocus, SummaryBullet[]> = {
  GENERAL: MOCK_AI_SUMMARY.bullets,
  PROGRESS: [
    {
      text: 'Two tasks were completed: "Order rebar" and "Site survey."',
      area: 'TASKS',
      reason: 'Both tasks changed to Completed during this summary period.',
      evidence: ['F2'],
    },
    {
      text: 'The foundation milestone is 60% complete, with three of five tasks finished.',
      area: 'MILESTONES',
      reason: 'The milestone record reports three completed tasks out of five.',
      evidence: ['F3'],
    },
    {
      text: 'The new drainage inspection task adds assigned work to the project plan.',
      area: 'TASKS',
      reason: 'A new project task was created and assigned during this summary period.',
      evidence: ['F1'],
    },
  ],
  RISKS: [
    {
      text: 'The temporary access path repair is overdue and remains in progress.',
      area: 'TASKS',
      reason: 'The task is still open after its recorded due date.',
      evidence: ['F5'],
    },
    {
      text: `The foundation milestone is marked ${HEALTH_STATUS_LABELS[FOUNDATION_HEALTH]} with two tasks still open after its target date.`,
      area: 'MILESTONES',
      reason: 'The target date has passed and the milestone has unfinished work.',
      evidence: ['F3'],
    },
    {
      text: 'The approved budget increase of RM 12,400 should be monitored against project costs.',
      area: 'BUDGET',
      reason: 'The approved budget changed during this period, increasing the planned project cost.',
      evidence: ['F4'],
    },
  ],
  DELAYS: [
    {
      text: 'The temporary access path repair passed its due date and remains incomplete.',
      area: 'TASKS',
      reason: 'The task is still In Progress after its scheduled due date.',
      evidence: ['F5'],
    },
    {
      text: 'The foundation milestone missed its target with two tasks unfinished.',
      area: 'MILESTONES',
      reason: 'The milestone target date passed before all linked work was completed.',
      evidence: ['F3'],
    },
    {
      text: 'The structural inspection moved three days later because access repairs were incomplete.',
      area: 'DELAYS',
      reason: 'The schedule record shows the inspection moved three days later.',
      evidence: ['F6'],
    },
  ],
  BUDGET: [
    {
      text: 'The approved project budget increased by RM 12,400 to RM 1,252,400.',
      area: 'BUDGET',
      reason: 'The approved budget adjustment was recorded during this summary period.',
      evidence: ['F4'],
    },
    {
      text: 'Recorded project expenses total RM 892,000.',
      area: 'BUDGET',
      reason: 'The sample expense records show the recorded project cost total.',
      evidence: ['F7'],
    },
    {
      text: 'RM 360,400 remains from the revised budget after recorded expenses.',
      area: 'BUDGET',
      reason: 'The remaining amount is the revised budget less recorded project expenses.',
      evidence: ['F8'],
    },
  ],
};

/** Contract-shaped local implementation for development without a backend. */
export const mockAiSummaryService: AiSummaryService = {
  async fetchProjectAiSummaries(projectId: string): Promise<AiSummary[]> {
    const now = Date.now();
    return MOCK_AI_SUMMARY_LIST_RESPONSE.data.map((summary) => {
      const generatedHoursAgo = summary.trigger === 'DAILY' ? 2 : 26;
      return {
        ...summary,
        projectId,
        periodStart: mockTimestampHoursAgo(generatedHoursAgo + 24, now),
        periodEnd: mockTimestampHoursAgo(generatedHoursAgo, now),
        generatedAt: mockTimestampHoursAgo(generatedHoursAgo, now),
      };
    });
  },

  async generateProjectAiSummary(
    projectId: string,
    focus: SummaryFocus,
  ): Promise<AiSummary> {
    const now = Date.now();
    const generatedAt = new Date(now).toISOString();
    const bullets = MOCK_GENERATED_BULLETS[focus].map((bullet) => ({
      ...bullet,
      reason: `${bullet.reason} Generated without AI from the sample project facts.`,
    }));
    const evidenceIds = new Set(bullets.flatMap((bullet) => bullet.evidence));

    return {
      ...MOCK_GENERATE_AI_SUMMARY_RESPONSE.data,
      projectId,
      periodStart: mockTimestampHoursAgo(24, now),
      generatedAt,
      periodEnd: generatedAt,
      focus,
      bullets,
      facts: MOCK_AI_SUMMARY.facts.filter((fact) => evidenceIds.has(fact.id)),
    };
  },

  async fetchAiSummaryDigest(): Promise<AiDigestItem[]> {
    const now = Date.now();
    return MOCK_AI_SUMMARY_DIGEST_RESPONSE.data.map((item) => ({
      ...item,
      summary: {
        ...item.summary,
        generatedAt: mockTimestampHoursAgo(
          item.summary.trigger === 'DAILY' ? 2 : 72,
          now,
        ),
      },
    }));
  },
};
