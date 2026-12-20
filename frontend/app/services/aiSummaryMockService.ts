/** Contract-shaped US10 fixtures for local frontend development only. */

import type {
  AiDigestItem,
  AiSummary,
  AiSummaryService,
  AiStatus,
  AiStatusResponse,
  AiSummaryDigestResponse,
  AiSummaryListResponse,
  GenerateAiSummaryResponse,
  SummaryBullet,
  SummaryFocus,
} from '../types/ai-summary';

export const MOCK_AI_STATUS_RESPONSE: AiStatusResponse = {
  data: { enabled: false },
};

const PROJECT_ID = '7d1c0a52-3b8e-4f6a-9c21-5e4a8b7f1d30';

export const MOCK_AI_SUMMARY: AiSummary = {
  id: 'b3b7c9c2-0d7b-4e3a-9f11-3b8e7f4a6d25',
  projectId: PROJECT_ID,
  trigger: 'DAILY',
  triggerReason: null,
  focus: 'GENERAL',
  periodStart: '2026-12-17T23:00:00.000Z',
  periodEnd: '2026-12-18T23:00:04.312Z',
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
      text: 'The "Foundation complete" milestone moved to At Risk with two tasks still open.',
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
      text: 'Task "Inspect site drainage" was created on 2026-12-18 and assigned to Mei Ling Tan.',
    },
    {
      id: 'F2',
      type: 'TASK',
      text: 'Tasks "Order rebar" and "Site survey" changed from In Progress to Completed on 2026-12-18.',
    },
    {
      id: 'F3',
      type: 'MILESTONE',
      text: 'Milestone "Foundation complete" is At Risk; target 2026-12-17, 3 of 5 tasks completed.',
    },
    {
      id: 'F4',
      type: 'BUDGET',
      text: 'Approved project budget changed from RM 1,240,000 to RM 1,252,400 on 2026-12-18.',
    },
    {
      id: 'F5',
      type: 'TASK',
      text: 'Task "Repair temporary access path" remained In Progress after its 2026-12-17 due date.',
    },
    {
      id: 'F6',
      type: 'DELAY_LOG',
      text: 'The structural inspection was rescheduled from 2026-12-18 to 2026-12-21 because access repairs were incomplete.',
    },
    {
      id: 'F7',
      type: 'EXPENSE',
      text: 'Recorded project expenses total RM 892,000 as of 2026-12-18.',
    },
    {
      id: 'F8',
      type: 'BUDGET',
      text: 'The revised RM 1,252,400 budget has RM 360,400 remaining after RM 892,000 in recorded expenses.',
    },
  ],
  source: 'RULES',
  model: null,
  generatedAt: '2026-12-18T23:00:04.312Z',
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
  focus: 'BUDGET',
  periodStart: '2026-12-17T23:00:00.000Z',
  periodEnd: '2026-12-18T14:30:00.000Z',
  generatedAt: '2026-12-18T14:30:00.000Z',
  bullets: eventBullets,
  facts: MOCK_AI_SUMMARY.facts.filter((fact) => eventEvidenceIds.has(fact.id)),
};

export const MOCK_MANUAL_AI_SUMMARY: AiSummary = {
  ...MOCK_AI_SUMMARY,
  id: '4c3d2e1f-0a9b-4c8d-8e7f-6a5b4c3d2e1f',
  trigger: 'MANUAL',
  source: 'RULES',
  model: null,
  generatedAt: '2026-12-19T10:00:00.000Z',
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
        focus: 'BUDGET',
        bullets: [
          { text: 'The approved budget increased by RM 8,000 after a materials review.' },
          { text: 'A new electrical inspection task was added for next week.' },
          { text: 'The fit-out milestone was moved forward by two days.' },
        ],
        source: 'RULES',
        model: null,
        generatedAt: '2026-12-18T11:15:00.000Z',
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
      text: 'The foundation milestone is at risk with two tasks still open after its target date.',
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
      text: 'The foundation milestone missed its 17 December target with two tasks unfinished.',
      area: 'MILESTONES',
      reason: 'The milestone target date passed before all linked work was completed.',
      evidence: ['F3'],
    },
    {
      text: 'The structural inspection moved three days later because access repairs were incomplete.',
      area: 'DELAYS',
      reason: 'The schedule record shows the inspection moved from 18 to 21 December.',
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
      reason: 'The expense records show the total cost recorded as of 18 December.',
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
  async getAiStatus(): Promise<AiStatus> {
    return MOCK_AI_STATUS_RESPONSE.data;
  },

  async fetchProjectAiSummaries(projectId: string): Promise<AiSummary[]> {
    return MOCK_AI_SUMMARY_LIST_RESPONSE.data.map((summary) => ({
      ...summary,
      projectId,
    }));
  },

  async generateProjectAiSummary(
    projectId: string,
    focus: SummaryFocus,
  ): Promise<AiSummary> {
    const bullets = MOCK_GENERATED_BULLETS[focus].map((bullet) => ({
      ...bullet,
      reason: `${bullet.reason} Generated without AI from the sample project facts.`,
    }));
    const evidenceIds = new Set(bullets.flatMap((bullet) => bullet.evidence));

    return {
      ...MOCK_GENERATE_AI_SUMMARY_RESPONSE.data,
      projectId,
      focus,
      bullets,
      facts: MOCK_AI_SUMMARY.facts.filter((fact) => evidenceIds.has(fact.id)),
    };
  },

  async fetchAiSummaryDigest(): Promise<AiDigestItem[]> {
    return MOCK_AI_SUMMARY_DIGEST_RESPONSE.data;
  },
};
