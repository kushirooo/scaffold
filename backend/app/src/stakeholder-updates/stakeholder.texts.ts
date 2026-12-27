import { formatDisplayDate } from '../common/date.js';
import type { PublicMilestoneStatus } from '../generated/prisma/client.js';

/** Success and error messages of contract 17.1 and 17.2 (US13). */
export const STAKEHOLDER_MESSAGES = {
  shareRequested: 'Milestone sent to an admin for approval.',
  shareDetailsUpdated: 'Sharing details updated.',
  publicDetailsUpdated: 'Public details updated.',
  shareWithdrawn: 'Milestone removed from the public page.',
  approved: 'Milestone approved for the public page.',
  rejected: 'Milestone rejected.',
  takenOff: 'Milestone taken off the public page.',
  pinned: 'Update pinned.',
  unpinned: 'Update unpinned.',

  reasonRequired: 'Enter a reason.',
  reasonTooLong: 'The reason must be 500 characters or fewer.',
  responsibleNotMember:
    'The responsible person must be a member of this project.',
  nextActionInvalid: 'Enter a next action of 200 characters or fewer.',
  invalidStatus: 'Select a valid status.',
  invalidId: 'The identifier is not valid.',
  /** Not registered in `MESSAGE_CODES`: a plain `VALIDATION_FAILED`. */
  invalidExpectedUpdatedAt: 'Send the updatedAt value you last saw.',
  notPending: 'This milestone has already been approved or rejected.',
  changed:
    'This milestone changed after you opened it. Reload it and check it again.',
  tooManyPinned: 'You can pin at most 3 updates. Unpin one first.',
  notFound: 'The item was not found.',
  forbidden: 'You do not have permission to do this.',
} as const;

/** Fixed default next actions (contract 17.3). */
export const DEFAULT_NEXT_ACTION = {
  completed: 'Milestone complete.',
  notStarted: 'Work on this milestone has not started yet.',
} as const;

/** Status words in sentences are lower case (contract 17.3). */
const STATUS_WORDS: Record<PublicMilestoneStatus, string> = {
  ON_TRACK: 'on track',
  AT_RISK: 'at risk',
  OVERDUE: 'overdue',
  COMPLETED: 'complete',
};

export function statusWord(status: PublicMilestoneStatus): string {
  return STATUS_WORDS[status];
}

/** "Finish the remaining 1 task by …" / "… 2 tasks by …". */
export function openTasksNextAction(
  openTasks: number,
  targetDate: string,
): string {
  const noun = openTasks === 1 ? 'task' : 'tasks';
  return `Finish the remaining ${openTasks} ${noun} by ${formatDisplayDate(targetDate)}.`;
}

export interface SummaryFacts {
  milestoneName: string;
  status: PublicMilestoneStatus;
  completionPercent: number;
  /** `YYYY-MM-DD`. */
  targetDate: string;
}

export function sharedSummary(facts: SummaryFacts): string {
  return `${facts.milestoneName} is now on the public page: ${facts.completionPercent}% complete, ${statusWord(facts.status)}, due ${formatDisplayDate(facts.targetDate)}.`;
}

export function statusChangedSummary(facts: SummaryFacts): string {
  if (facts.status === 'COMPLETED') {
    return `${facts.milestoneName} is complete.`;
  }
  return `${facts.milestoneName} is now ${statusWord(facts.status)}: ${facts.completionPercent}% complete, due ${formatDisplayDate(facts.targetDate)}.`;
}

export function progressSummary(facts: SummaryFacts): string {
  return `${facts.milestoneName} is now ${facts.completionPercent}% complete.`;
}

/**
 * The contract text reads "Next step for <milestone>: <next action>
 * Responsible: <name>." A PM's own text may lack a full stop, so one is added
 * to keep the sentence readable.
 */
export function detailsChangedSummary(
  milestoneName: string,
  nextAction: string,
  responsibleName: string,
): string {
  const sentence = /[.!?]$/.test(nextAction) ? nextAction : `${nextAction}.`;
  return `Next step for ${milestoneName}: ${sentence} Responsible: ${responsibleName}.`;
}
