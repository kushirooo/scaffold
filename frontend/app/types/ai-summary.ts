/**
 * UI types for US10 – AI Summaries.
 * Mirrors Sprint3_API_Contract.md §§2, 9.1, 12.1–12.4, 16.5–16.6.
 */

export type SummaryFocus =
  | 'GENERAL'
  | 'PROGRESS'
  | 'RISKS'
  | 'DELAYS'
  | 'BUDGET';

export type SummaryTrigger = 'DAILY' | 'EVENT' | 'MANUAL';

import type { AiSource, Fact } from './ai.ts';
export type { AiSource, CitationType, Fact, FactType } from './ai.ts';
export { AI_SOURCE_LABELS } from './ai.ts';

export type SummaryArea =
  | 'TASKS'
  | 'MILESTONES'
  | 'BUDGET'
  | 'DELAYS'
  | 'PROJECT';

export const SUMMARY_FOCUS_OPTIONS: readonly SummaryFocus[] = [
  'GENERAL',
  'PROGRESS',
  'RISKS',
  'DELAYS',
  'BUDGET',
];

export const SUMMARY_FOCUS_LABELS: Record<SummaryFocus, string> = {
  GENERAL: 'General',
  PROGRESS: 'Progress',
  RISKS: 'Risks',
  DELAYS: 'Delays',
  BUDGET: 'Budget',
};

export const SUMMARY_TRIGGER_LABELS: Record<SummaryTrigger, string> = {
  DAILY: 'Daily',
  EVENT: 'Major event',
  MANUAL: 'On request',
};

export const SUMMARY_AREA_LABELS: Record<SummaryArea, string> = {
  TASKS: 'Tasks',
  MILESTONES: 'Milestones',
  BUDGET: 'Budget',
  DELAYS: 'Delays',
  PROJECT: 'Project',
};

/** One concise summary point and the evidence fact IDs that support it. */
export interface SummaryBullet {
  text: string;
  area: SummaryArea;
  reason: string;
  evidence: string[];
}

/** Full summary returned by the project history and generation endpoints. */
export interface AiSummary {
  id: string;
  projectId: string;
  trigger: SummaryTrigger;
  triggerReason: string | null;
  focus: SummaryFocus;
  periodStart: string;
  periodEnd: string;
  /** One to five points, including a single quiet-period message. */
  bullets: SummaryBullet[];
  facts: Fact[];
  source: AiSource;
  model: string | null;
  generatedAt: string;
  requestedByName: string | null;
}

/** `POST /projects/:projectId/ai-summaries` request body. */
export interface GenerateAiSummaryInput {
  focus?: SummaryFocus;
}

/** The digest intentionally omits evidence and explanations. */
export interface AiDigestBullet {
  text: string;
}

export interface AiDigestSummary {
  id: string;
  trigger: SummaryTrigger;
  focus: SummaryFocus;
  bullets: AiDigestBullet[];
  source: AiSource;
  model: string | null;
  generatedAt: string;
}

export interface AiDigestItem {
  projectId: string;
  projectName: string;
  summary: AiDigestSummary;
}

/** Read and mutation envelopes used by the US10 routes. */
export interface AiSummaryListResponse {
  data: AiSummary[];
}

export interface GenerateAiSummaryResponse {
  message: string;
  data: AiSummary;
}

export interface AiSummaryDigestResponse {
  data: AiDigestItem[];
}

/** Shared contract consumed by both the mock and HTTP service implementations. */
export interface AiSummaryService {
  fetchProjectAiSummaries(projectId: string): Promise<AiSummary[]>;
  generateProjectAiSummary(
    projectId: string,
    focus: SummaryFocus,
  ): Promise<AiSummary>;
  fetchAiSummaryDigest(): Promise<AiDigestItem[]>;
}
