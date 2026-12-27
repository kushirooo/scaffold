import { formatDisplayDate } from '../common/date.js';

/** Names are cut to this many characters in titles and messages (section 15). */
export const NAME_LIMIT = 120;

/** `name` cut to 120 characters. Counts whole characters, never half of one. */
export function cutName(name: string): string {
  const characters = Array.from(name);
  return characters.length <= NAME_LIMIT
    ? name
    : characters.slice(0, NAME_LIMIT).join('');
}

export interface BuiltNotification {
  type: 'TASK_ASSIGNED' | 'MILESTONE_UPDATE' | 'DEADLINE_APPROACHING';
  title: string;
  message: string;
  link: string;
}

export const TASK_ASSIGNED_TITLE = 'New task assigned';
export const MILESTONE_COMPLETE_TITLE = 'Milestone complete';
export const MILESTONE_MOVED_TITLE = 'Milestone date changed';
export const MILESTONE_OVERDUE_TITLE = 'Milestone overdue';
export const TASK_DUE_TODAY_TITLE = 'Task due today';
export const MILESTONE_DUE_TODAY_TITLE = 'Milestone due today';

export function taskLink(projectId: string, taskId: string): string {
  return `/projects/${projectId}/tasks/${taskId}`;
}

export function milestoneLink(projectId: string): string {
  return `/projects/${projectId}?tab=overview`;
}

export function taskAssignedNotification(input: {
  actorName: string;
  taskTitle: string;
  projectName: string;
  /** `YYYY-MM-DD` */
  dueDate: string;
  projectId: string;
  taskId: string;
}): BuiltNotification {
  return {
    type: 'TASK_ASSIGNED',
    title: TASK_ASSIGNED_TITLE,
    message: `${cutName(input.actorName)} assigned you "${cutName(input.taskTitle)}" in ${cutName(input.projectName)}. Due ${formatDisplayDate(input.dueDate)}.`,
    link: taskLink(input.projectId, input.taskId),
  };
}

export function milestoneCompleteNotification(input: {
  milestoneName: string;
  projectName: string;
  projectId: string;
}): BuiltNotification {
  return {
    type: 'MILESTONE_UPDATE',
    title: MILESTONE_COMPLETE_TITLE,
    message: `Milestone "${cutName(input.milestoneName)}" in ${cutName(input.projectName)} is complete.`,
    link: milestoneLink(input.projectId),
  };
}

export function milestoneMovedNotification(input: {
  milestoneName: string;
  projectName: string;
  projectId: string;
  /** `YYYY-MM-DD` */
  previousTargetDate: string;
  /** `YYYY-MM-DD` */
  targetDate: string;
}): BuiltNotification {
  return {
    type: 'MILESTONE_UPDATE',
    title: MILESTONE_MOVED_TITLE,
    message: `Milestone "${cutName(input.milestoneName)}" in ${cutName(input.projectName)} moved from ${formatDisplayDate(input.previousTargetDate)} to ${formatDisplayDate(input.targetDate)}.`,
    link: milestoneLink(input.projectId),
  };
}

export function milestoneOverdueNotification(input: {
  milestoneName: string;
  projectName: string;
  projectId: string;
  /** `YYYY-MM-DD` */
  targetDate: string;
  completionPercent: number;
}): BuiltNotification {
  return {
    type: 'MILESTONE_UPDATE',
    title: MILESTONE_OVERDUE_TITLE,
    message: `Milestone "${cutName(input.milestoneName)}" in ${cutName(input.projectName)} is overdue. It was due ${formatDisplayDate(input.targetDate)} and is ${input.completionPercent}% complete.`,
    link: milestoneLink(input.projectId),
  };
}

export function taskDueTodayNotification(input: {
  taskTitle: string;
  projectName: string;
  projectId: string;
  taskId: string;
  /** `YYYY-MM-DD` */
  dueDate: string;
}): BuiltNotification {
  return {
    type: 'DEADLINE_APPROACHING',
    title: TASK_DUE_TODAY_TITLE,
    message: `"${cutName(input.taskTitle)}" in ${cutName(input.projectName)} is due today (${formatDisplayDate(input.dueDate)}).`,
    link: taskLink(input.projectId, input.taskId),
  };
}

export function milestoneDueTodayNotification(input: {
  milestoneName: string;
  projectName: string;
  projectId: string;
  completionPercent: number;
}): BuiltNotification {
  return {
    type: 'DEADLINE_APPROACHING',
    title: MILESTONE_DUE_TODAY_TITLE,
    message: `Milestone "${cutName(input.milestoneName)}" in ${cutName(input.projectName)} is due today and is ${input.completionPercent}% complete.`,
    link: milestoneLink(input.projectId),
  };
}

/** Keys that stop repeats (contract 4.8). `date` is `YYYY-MM-DD`. */
export const notificationKeys = {
  milestoneComplete: (milestoneId: string, today: string): string =>
    `milestone-complete:${milestoneId}:${today}`,
  milestoneOverdue: (milestoneId: string, targetDate: string): string =>
    `milestone-overdue:${milestoneId}:${targetDate}`,
  taskDeadline: (taskId: string, dueDate: string): string =>
    `deadline:task:${taskId}:${dueDate}`,
  milestoneDeadline: (milestoneId: string, targetDate: string): string =>
    `deadline:milestone:${milestoneId}:${targetDate}`,
} as const;
