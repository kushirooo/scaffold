import {
  milestoneHealth,
  projectHealth,
} from '../dashboard/dashboard.rules.js';
import type { HealthStatus } from '../dashboard/dashboard.types.js';
import type {
  ProgressUpdateKind,
  PublicMilestoneStatus,
} from '../generated/prisma/client.js';
import { isMilestoneOverdue } from '../milestones/milestone.rules.js';
import {
  DEFAULT_NEXT_ACTION,
  openTasksNextAction,
  type SummaryFacts,
  detailsChangedSummary,
  progressSummary,
  sharedSummary,
  statusChangedSummary,
} from './stakeholder.texts.js';

/** At most this many public updates can be pinned (contract 10.8). */
export const PIN_LIMIT = 3;
export const PUBLIC_PROJECT_CAP = 50;
export const PUBLIC_MILESTONE_CAP = 20;
export const PUBLIC_UPDATE_CAP = 10;
export const PUBLIC_REFRESH_SECONDS = 300;
export const SHARE_QUEUE_CAP = 200;
export const PROGRESS_UPDATE_LIST_CAP = 100;
export const MAX_NEXT_ACTION_LENGTH = 200;
export const MAX_REASON_LENGTH = 500;

/**
 * Contract 4.1, checked in this order: completed, overdue, due within the
 * US16 window (today to today + 3 days), otherwise on track.
 */
export function publicMilestoneStatus(
  targetDate: string,
  isCompleted: boolean,
  today: string,
): PublicMilestoneStatus {
  if (isCompleted) {
    return 'COMPLETED';
  }
  if (isMilestoneOverdue(targetDate, isCompleted, today)) {
    return 'OVERDUE';
  }
  return milestoneHealth(targetDate, isCompleted, today) === 'YELLOW'
    ? 'AT_RISK'
    : 'ON_TRACK';
}

/** Contract 4.1 colour column. */
export function statusColour(status: PublicMilestoneStatus): HealthStatus {
  if (status === 'OVERDUE') {
    return 'RED';
  }
  return status === 'AT_RISK' ? 'YELLOW' : 'GREEN';
}

/** Contract 4.2: the worst colour of the approved milestones. */
export function publicProjectColour(
  statuses: readonly PublicMilestoneStatus[],
): HealthStatus {
  return projectHealth(statuses.map(statusColour));
}

const COLOUR_ORDER: Record<HealthStatus, number> = {
  RED: 0,
  YELLOW: 1,
  GREEN: 2,
};

/** RED, YELLOW, GREEN, then name, then id (contract 10.10). */
export function compareProjectsForPublic(
  left: { health: HealthStatus; name: string; id: string },
  right: { health: HealthStatus; name: string; id: string },
): number {
  if (left.health !== right.health) {
    return COLOUR_ORDER[left.health] - COLOUR_ORDER[right.health];
  }
  if (left.name !== right.name) {
    return left.name < right.name ? -1 : 1;
  }
  if (left.id !== right.id) {
    return left.id < right.id ? -1 : 1;
  }
  return 0;
}

/** Completion band: 0, 25, 50, 75 or 100 (contract 4.1). */
export function completionBand(completionPercent: number): number {
  return Math.floor(completionPercent / 25) * 25;
}

export interface PublishSnapshot {
  lastStatus: PublicMilestoneStatus | null;
  lastBand: number | null;
}

export interface PublishCurrent {
  status: PublicMilestoneStatus;
  band: number;
}

export interface PublishDecision {
  /** The update to publish, or null when none is due. */
  kind: Extract<ProgressUpdateKind, 'STATUS_CHANGED' | 'PROGRESS'> | null;
  /** Snapshot values to store afterwards. */
  next: { lastStatus: PublicMilestoneStatus; lastBand: number };
  /** True when the stored snapshot has to change. */
  snapshotChanged: boolean;
}

/**
 * Contract 4.3, the status and band rows. A share without a snapshot is only
 * given one, so a data gap never floods the page with updates.
 */
export function decidePublish(
  snapshot: PublishSnapshot,
  current: PublishCurrent,
): PublishDecision {
  const next = { lastStatus: current.status, lastBand: current.band };

  if (snapshot.lastStatus === null || snapshot.lastBand === null) {
    return { kind: null, next, snapshotChanged: true };
  }
  if (snapshot.lastStatus !== current.status) {
    return { kind: 'STATUS_CHANGED', next, snapshotChanged: true };
  }
  if (current.band > snapshot.lastBand) {
    return { kind: 'PROGRESS', next, snapshotChanged: true };
  }
  if (current.band < snapshot.lastBand) {
    // No update, but the lower band is stored so a later rise publishes again.
    return { kind: null, next, snapshotChanged: true };
  }
  return { kind: null, next, snapshotChanged: false };
}

/** Contract 4.4: the default next action when the PM wrote none. */
export function defaultNextAction(input: {
  isCompleted: boolean;
  totalTasks: number;
  completedTasks: number;
  targetDate: string;
}): string {
  if (input.isCompleted) {
    return DEFAULT_NEXT_ACTION.completed;
  }
  if (input.totalTasks === 0) {
    return DEFAULT_NEXT_ACTION.notStarted;
  }
  return openTasksNextAction(
    input.totalTasks - input.completedTasks,
    input.targetDate,
  );
}

/** The `summary` sentence of a published update (contract 17.3). */
export function updateSummary(
  kind: ProgressUpdateKind,
  facts: SummaryFacts & { nextAction: string; responsibleName: string },
): string {
  switch (kind) {
    case 'SHARED':
      return sharedSummary(facts);
    case 'STATUS_CHANGED':
      return statusChangedSummary(facts);
    case 'PROGRESS':
      return progressSummary(facts);
    case 'DETAILS_CHANGED':
      return detailsChangedSummary(
        facts.milestoneName,
        facts.nextAction,
        facts.responsibleName,
      );
  }
}
