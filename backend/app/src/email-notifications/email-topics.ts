import type {
  EmailTopic,
  NotificationType,
  UserRole,
} from '../generated/prisma/client.js';

export interface EmailTopicDefinition {
  topic: EmailTopic;
  /** The field of `PATCH /me/email-preferences` (14.2). */
  field: string;
  label: string;
  description: string;
  defaultEnabled: boolean;
  /** The roles the topic is shown to (4.9). */
  roles: readonly UserRole[];
}

const ALL_ROLES: readonly UserRole[] = [
  'ADMIN',
  'PROJECT_MANAGER',
  'WORKER',
  'VIEWER',
];

/** Every topic, in the order of contract 4.9. Labels and texts: 17.4. */
export const EMAIL_TOPIC_DEFINITIONS: readonly EmailTopicDefinition[] = [
  {
    topic: 'TASK_ASSIGNED',
    field: 'taskAssigned',
    label: 'New task assigned',
    description: 'When a project manager gives you a task.',
    defaultEnabled: true,
    roles: ['WORKER'],
  },
  {
    topic: 'MILESTONE_UPDATE',
    field: 'milestoneUpdate',
    label: 'Milestone updates',
    description:
      'When a milestone in your project is complete, overdue or moved.',
    defaultEnabled: true,
    roles: ['PROJECT_MANAGER', 'WORKER'],
  },
  {
    topic: 'DEADLINE_APPROACHING',
    field: 'deadlineApproaching',
    label: 'Deadline approaching',
    description: 'On the morning a task or milestone you own is due.',
    defaultEnabled: true,
    roles: ['PROJECT_MANAGER', 'WORKER'],
  },
  {
    topic: 'BUDGET_ALERT',
    field: 'budgetAlert',
    label: 'Budget alerts',
    description:
      'When less than 25% or 10% of a project budget is left, or it is used up.',
    defaultEnabled: true,
    roles: ['PROJECT_MANAGER'],
  },
  {
    topic: 'PROJECT_ASSIGNED',
    field: 'projectAssigned',
    label: 'Added to a project',
    description: 'When a project manager adds you to a project.',
    defaultEnabled: false,
    roles: ['WORKER'],
  },
  {
    topic: 'EXPENSE_DECISION',
    field: 'expenseDecision',
    label: 'Expense decisions',
    description: 'When an admin approves or rejects your expense.',
    defaultEnabled: false,
    roles: ['PROJECT_MANAGER'],
  },
  {
    topic: 'AI_UPDATES',
    field: 'aiUpdates',
    label: 'AI summaries and delay analyses',
    description:
      'When a new daily summary or automatic delay analysis is ready.',
    defaultEnabled: false,
    roles: ['PROJECT_MANAGER'],
  },
  {
    topic: 'ANNOUNCEMENT',
    field: 'announcement',
    label: 'Announcements',
    description: 'Messages from the admin to everyone.',
    defaultEnabled: true,
    roles: ALL_ROLES,
  },
];

export const ALL_EMAIL_TOPICS: readonly EmailTopic[] =
  EMAIL_TOPIC_DEFINITIONS.map((definition) => definition.topic);

export function isEmailTopic(value: unknown): value is EmailTopic {
  return (
    typeof value === 'string' &&
    (ALL_EMAIL_TOPICS as readonly string[]).includes(value)
  );
}

export function topicDefinition(topic: EmailTopic): EmailTopicDefinition {
  const found = EMAIL_TOPIC_DEFINITIONS.find(
    (definition) => definition.topic === topic,
  );
  if (!found) {
    throw new Error(`Unknown email topic: ${String(topic)}`);
  }
  return found;
}

/** The topics shown to `role`, in the order of 4.9. */
export function topicsForRole(role: UserRole): EmailTopicDefinition[] {
  return EMAIL_TOPIC_DEFINITIONS.filter((definition) =>
    definition.roles.includes(role),
  );
}

/** The topic whose switch decides whether a notification type is emailed (4.9). */
export const TOPIC_OF_NOTIFICATION_TYPE: Readonly<
  Record<NotificationType, EmailTopic>
> = {
  TASK_ASSIGNED: 'TASK_ASSIGNED',
  MILESTONE_UPDATE: 'MILESTONE_UPDATE',
  DEADLINE_APPROACHING: 'DEADLINE_APPROACHING',
  BUDGET_ALERT: 'BUDGET_ALERT',
  PROJECT_ASSIGNED: 'PROJECT_ASSIGNED',
  EXPENSE_APPROVED: 'EXPENSE_DECISION',
  EXPENSE_REJECTED: 'EXPENSE_DECISION',
  AI_SUMMARY_READY: 'AI_UPDATES',
  DELAY_ANALYSIS_READY: 'AI_UPDATES',
};

/** A topic is on unless the user saved a row saying otherwise (4.9). */
export function isTopicEnabled(
  topic: EmailTopic,
  saved: boolean | undefined,
): boolean {
  return saved ?? topicDefinition(topic).defaultEnabled;
}
