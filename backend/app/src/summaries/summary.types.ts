export const SUMMARY_FOCUSES = [
  'GENERAL',
  'PROGRESS',
  'RISKS',
  'DELAYS',
  'BUDGET',
] as const;
export type SummaryFocusValue = (typeof SUMMARY_FOCUSES)[number];

export type SummaryTriggerValue = 'DAILY' | 'EVENT' | 'MANUAL';
export type SummaryAreaValue =
  'TASKS' | 'MILESTONES' | 'BUDGET' | 'DELAYS' | 'PROJECT';
export type SummarySourceValue = 'AI' | 'RULES';

export interface SummaryBullet {
  text: string;
  area: SummaryAreaValue;
  reason: string;
  evidence: string[];
}

export interface SummaryFact {
  id: string;
  type: string;
  text: string;
}

export interface GeneratedSummaryContent {
  bullets: SummaryBullet[];
  facts: SummaryFact[];
  source: SummarySourceValue;
  model: string | null;
}
