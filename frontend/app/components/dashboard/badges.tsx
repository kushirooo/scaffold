'use client';

import { Badge } from '@/components/ui';
import { HEALTH_TONE, TASK_PRIORITY_TONE, TONE_BADGE, TONE_DOT } from '@/lib/tones';
import { HEALTH_STATUS_LABELS, type HealthStatus } from '@/types/dashboard';
import { TASK_PRIORITY_LABELS, type TaskPriority } from '@/types/task';

/** Badge colours for a health status (C4, via lib/tones). */
export function healthBadgeClass(status: HealthStatus): string {
  return TONE_BADGE[HEALTH_TONE[status]];
}

/** Dot colour for a health status (C4, via lib/tones). */
export function healthDotClass(status: HealthStatus): string {
  return TONE_DOT[HEALTH_TONE[status]];
}

export function HealthBadge({ status }: { status: HealthStatus }) {
  return <Badge tone={HEALTH_TONE[status]}>{HEALTH_STATUS_LABELS[status]}</Badge>;
}

/** Badge colours for a task priority; Medium is always `info`. */
export function priorityBadgeClass(priority: TaskPriority): string {
  return TONE_BADGE[TASK_PRIORITY_TONE[priority]];
}

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return <Badge tone={TASK_PRIORITY_TONE[priority]}>{TASK_PRIORITY_LABELS[priority]}</Badge>;
}
