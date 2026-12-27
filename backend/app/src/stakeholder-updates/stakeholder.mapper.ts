import { toDateOnly } from '../common/date.js';
import type {
  MilestoneShareStatus,
  ProgressUpdateKind,
  PublicMilestoneStatus,
} from '../generated/prisma/client.js';
import type {
  MilestoneView,
  MilestoneViewInput,
} from './stakeholder-view.service.js';
import type { HealthStatus } from '../dashboard/dashboard.types.js';
import type {
  MilestoneShareResponse,
  MilestoneShareReviewResponse,
  ProgressUpdateResponse,
  PublicMilestone,
  PublicProgressUpdate,
  PublicProgressUpdates,
  PublicProject,
} from './stakeholder.types.js';

/**
 * Every response below is built field by field. A database row is never
 * spread into a response (contract P2), so a new column cannot leak.
 */

/** A share row with the milestone and project fields the views need. */
export interface ShareRow {
  milestoneId: string;
  projectId: string;
  status: MilestoneShareStatus;
  nextAction: string | null;
  responsibleId: string | null;
  requestedByName: string;
  requestedAt: Date;
  decidedByName: string | null;
  decidedAt: Date | null;
  rejectionReason: string | null;
  lastStatus: PublicMilestoneStatus | null;
  lastBand: number | null;
  updatedAt: Date;
  milestone: { name: string; targetDate: Date };
  project: {
    name: string;
    ownerId: string;
    isArchived: boolean;
    owner: { fullName: string };
  };
}

export function toViewInput(row: ShareRow): MilestoneViewInput {
  return {
    milestoneId: row.milestoneId,
    projectId: row.projectId,
    name: row.milestone.name,
    targetDate: row.milestone.targetDate,
    nextAction: row.nextAction,
    responsibleId: row.responsibleId,
    ownerId: row.project.ownerId,
    ownerName: row.project.owner.fullName,
  };
}

export function toMilestoneShare(
  row: ShareRow,
  view: MilestoneView,
): MilestoneShareResponse {
  return {
    milestoneId: row.milestoneId,
    projectId: row.projectId,
    milestoneName: row.milestone.name,
    targetDate: toDateOnly(row.milestone.targetDate),
    status: row.status,
    nextAction: row.nextAction,
    resolvedNextAction: view.resolvedNextAction,
    responsibleId: row.responsibleId,
    responsibleName: view.responsibleName,
    publicStatus: view.status,
    completionPercent: view.completionPercent,
    rejectionReason: row.rejectionReason,
    requestedByName: row.requestedByName,
    requestedAt: row.requestedAt.toISOString(),
    decidedByName: row.decidedByName,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toShareReview(
  row: ShareRow,
  view: MilestoneView,
): MilestoneShareReviewResponse {
  return {
    ...toMilestoneShare(row, view),
    projectName: row.project.name,
    ownerName: row.project.owner.fullName,
  };
}

/** A progress update row with its project's current name. */
export interface UpdateRow {
  id: string;
  projectId: string;
  milestoneId: string;
  kind: ProgressUpdateKind;
  milestoneName: string;
  status: PublicMilestoneStatus;
  completionPercent: number;
  targetDate: Date;
  nextAction: string;
  responsibleName: string;
  summary: string;
  pinnedAt: Date | null;
  pinnedByName: string | null;
  createdAt: Date;
  project: { name: string };
}

export function toProgressUpdate(row: UpdateRow): ProgressUpdateResponse {
  return {
    id: row.id,
    projectId: row.projectId,
    milestoneId: row.milestoneId,
    projectName: row.project.name,
    milestoneName: row.milestoneName,
    kind: row.kind,
    status: row.status,
    completionPercent: row.completionPercent,
    targetDate: toDateOnly(row.targetDate),
    nextAction: row.nextAction,
    responsibleName: row.responsibleName,
    summary: row.summary,
    isPinned: row.pinnedAt !== null,
    pinnedAt: row.pinnedAt ? row.pinnedAt.toISOString() : null,
    pinnedByName: row.pinnedByName,
    publishedAt: row.createdAt.toISOString(),
  };
}

/** The public update: no `milestoneId`, `pinnedAt` or `pinnedByName`. */
export function toPublicProgressUpdate(row: UpdateRow): PublicProgressUpdate {
  return {
    id: row.id,
    projectId: row.projectId,
    projectName: row.project.name,
    milestoneName: row.milestoneName,
    kind: row.kind,
    status: row.status,
    completionPercent: row.completionPercent,
    targetDate: toDateOnly(row.targetDate),
    nextAction: row.nextAction,
    responsibleName: row.responsibleName,
    summary: row.summary,
    isPinned: row.pinnedAt !== null,
    publishedAt: row.createdAt.toISOString(),
  };
}

export function toPublicMilestone(
  milestoneId: string,
  view: MilestoneView,
): PublicMilestone {
  return {
    milestoneId,
    name: view.name,
    targetDate: view.targetDate,
    completionPercent: view.completionPercent,
    status: view.status,
    nextAction: view.resolvedNextAction,
    responsibleName: view.responsibleName,
  };
}

export function toPublicProject(input: {
  projectId: string;
  name: string;
  health: HealthStatus;
  milestones: PublicMilestone[];
  updates: PublicProgressUpdate[];
}): PublicProject {
  return {
    projectId: input.projectId,
    name: input.name,
    health: input.health,
    milestones: input.milestones,
    updates: input.updates,
  };
}

export function toPublicProgressUpdates(input: {
  generatedAt: Date;
  today: string;
  refreshSeconds: number;
  pinned: PublicProgressUpdate[];
  projects: PublicProject[];
}): PublicProgressUpdates {
  return {
    generatedAt: input.generatedAt.toISOString(),
    today: input.today,
    refreshSeconds: input.refreshSeconds,
    pinned: input.pinned,
    projects: input.projects,
  };
}
