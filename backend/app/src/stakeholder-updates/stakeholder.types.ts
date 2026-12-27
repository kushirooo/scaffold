import type {
  MilestoneShareStatus,
  ProgressUpdateKind,
  PublicMilestoneStatus,
} from '../generated/prisma/client.js';
import type { HealthStatus } from '../dashboard/dashboard.types.js';

export const SHARE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

/** Contract 16.1. */
export interface MilestoneShareResponse {
  milestoneId: string;
  projectId: string;
  milestoneName: string;
  targetDate: string;
  status: MilestoneShareStatus;
  nextAction: string | null;
  resolvedNextAction: string;
  responsibleId: string | null;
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

/** Contract 16.2. */
export interface MilestoneShareReviewResponse extends MilestoneShareResponse {
  projectName: string;
  ownerName: string;
}

/** Contract 16.4, the signed-in (Admin) version. */
export interface ProgressUpdateResponse {
  id: string;
  projectId: string;
  milestoneId: string;
  projectName: string;
  milestoneName: string;
  kind: ProgressUpdateKind;
  status: PublicMilestoneStatus;
  completionPercent: number;
  targetDate: string;
  nextAction: string;
  responsibleName: string;
  summary: string;
  isPinned: boolean;
  pinnedAt: string | null;
  pinnedByName: string | null;
  publishedAt: string;
}

/** Contract 16.4, the public version (section 5 key list). */
export interface PublicProgressUpdate {
  id: string;
  projectId: string;
  projectName: string;
  milestoneName: string;
  kind: ProgressUpdateKind;
  status: PublicMilestoneStatus;
  completionPercent: number;
  targetDate: string;
  nextAction: string;
  responsibleName: string;
  summary: string;
  isPinned: boolean;
  publishedAt: string;
}

/** Contract 16.3. */
export interface PublicMilestone {
  milestoneId: string;
  name: string;
  targetDate: string;
  completionPercent: number;
  status: PublicMilestoneStatus;
  nextAction: string;
  responsibleName: string;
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
  refreshSeconds: number;
  pinned: PublicProgressUpdate[];
  projects: PublicProject[];
}

export interface ShareMutation<T> {
  message: string;
  data: T;
}
