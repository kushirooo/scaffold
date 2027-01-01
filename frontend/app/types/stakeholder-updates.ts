import type { HealthStatus } from './milestone';

// Sprint 4 contract §§2, 10 and 16. Public rows and published snapshots have
// different fields from the signed-in share and moderation responses.
export const SHARE_LABELS = {
  PENDING: 'Waiting for approval',
  APPROVED: 'On the public page',
  REJECTED: 'Rejected',
} as const;

export const PUBLIC_STATUS_LABELS = {
  ON_TRACK: 'On track',
  AT_RISK: 'At risk',
  OVERDUE: 'Overdue',
  COMPLETED: 'Completed',
} as const;

export const UPDATE_KIND_LABELS = {
  SHARED: 'Shared',
  STATUS_CHANGED: 'Status changed',
  PROGRESS: 'Progress',
  DETAILS_CHANGED: 'Details changed',
} as const;

export type MilestoneShareStatus = keyof typeof SHARE_LABELS;
export type PublicMilestoneStatus = keyof typeof PUBLIC_STATUS_LABELS;
export type ProgressUpdateKind = keyof typeof UPDATE_KIND_LABELS;

export interface ShareDetails {
  nextAction: string | null;
  responsibleId: string | null;
}

export interface MilestoneShare extends ShareDetails {
  milestoneId: string;
  projectId: string;
  milestoneName: string;
  targetDate: string;
  status: MilestoneShareStatus;
  resolvedNextAction: string;
  responsibleName: string;
  publicStatus: PublicMilestoneStatus;
  completionPercent: number;
  rejectionReason: string | null;
  requestedByName: string;
  requestedAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  updatedAt: string;
}

export interface MilestoneShareReview extends MilestoneShare {
  projectName: string;
  ownerName: string;
}

export interface ProgressDetails {
  status: PublicMilestoneStatus;
  completionPercent: number;
  targetDate: string;
  nextAction: string;
  responsibleName: string;
}

export interface PublicMilestone extends ProgressDetails {
  milestoneId: string;
  name: string;
}

export interface PublicProgressUpdate extends ProgressDetails {
  id: string;
  projectId: string;
  projectName: string;
  milestoneName: string;
  kind: ProgressUpdateKind;
  summary: string;
  isPinned: boolean;
  publishedAt: string;
}

export interface ProgressUpdate extends PublicProgressUpdate {
  milestoneId: string;
  pinnedAt: string | null;
  pinnedByName: string | null;
}

export interface PublicProject {
  projectId: string;
  name: string;
  health: HealthStatus;
  milestones: PublicMilestone[];
  updates: PublicProgressUpdate[];
}

export interface PublicProgressUpdates {
  generatedAt: string;
  today: string;
  refreshSeconds: 300;
  pinned: PublicProgressUpdate[];
  projects: PublicProject[];
}
