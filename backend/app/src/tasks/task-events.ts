/** Emitted after a task change has been committed (contract 4.8). */
export const TASK_CHANGED = 'task.changed' as const;

export type TaskChange = 'CREATED' | 'UPDATED' | 'STATUS_CHANGED' | 'DELETED';

/**
 * Payload of `TASK_CHANGED`. Listeners must not throw: the emitter awaits
 * them, and the service only logs a failure.
 *
 * - `assigneeId` is the assignee after the change.
 * - `previousAssigneeId` is the assignee before it: null for `CREATED`, and
 *   the same id as `assigneeId` when the change did not reassign the task.
 * - `milestoneIds` holds the old and the new milestone, without repeats or
 *   nulls.
 * - `previouslyCompleteMilestoneIds` are those of `milestoneIds` that were
 *   already complete BEFORE this write (4.1). "Milestone complete" is sent only
 *   when a milestone goes from not complete to complete by this change.
 */
export interface TaskChangedPayload {
  taskId: string;
  projectId: string;
  actorId: string;
  actorName: string;
  change: TaskChange;
  assigneeId: string;
  previousAssigneeId: string | null;
  milestoneIds: string[];
  previouslyCompleteMilestoneIds: string[];
}

/** The distinct, non-null milestone ids of a change, old one first. */
export function distinctMilestoneIds(
  ...ids: ReadonlyArray<string | null | undefined>
): string[] {
  const result: string[] = [];
  for (const id of ids) {
    if (id && !result.includes(id)) {
      result.push(id);
    }
  }
  return result;
}
