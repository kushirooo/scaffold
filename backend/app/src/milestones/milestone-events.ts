/** Emitted after a milestone's target date changed (contract 4.8). */
export const MILESTONE_CHANGED = 'milestone.changed' as const;

/**
 * Payload of `MILESTONE_CHANGED`. Dates are `YYYY-MM-DD`. Listeners must not
 * throw: the emitter awaits them, and the service only logs a failure.
 */
export interface MilestoneChangedPayload {
  milestoneId: string;
  projectId: string;
  actorId: string;
  actorName: string;
  previousTargetDate: string;
  targetDate: string;
}
