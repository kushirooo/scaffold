import type { SystemRole } from './auth';

/** Sprint 4 §§4.9 and 14.2. The server returns the effective choice and default. */
export const EMAIL_FIELDS = {
  TASK_ASSIGNED: 'taskAssigned',
  MILESTONE_UPDATE: 'milestoneUpdate',
  DEADLINE_APPROACHING: 'deadlineApproaching',
  BUDGET_ALERT: 'budgetAlert',
  PROJECT_ASSIGNED: 'projectAssigned',
  EXPENSE_DECISION: 'expenseDecision',
  AI_UPDATES: 'aiUpdates',
  ANNOUNCEMENT: 'announcement',
} as const;

export type EmailTopic = keyof typeof EMAIL_FIELDS;
export type EmailPreferenceChanges = Partial<Record<(typeof EMAIL_FIELDS)[EmailTopic], boolean>>;

export interface EmailPreference {
  topic: EmailTopic;
  label: string;
  description: string;
  enabled: boolean;
  defaultEnabled: boolean;
}

export interface EmailPreferences {
  email: string;
  topics: EmailPreference[];
}

export interface UnsubscribeCheck {
  topic: EmailTopic;
  label: string;
  email: string;
  enabled: boolean;
}

export interface UnsubscribeResult {
  topic: EmailTopic;
  label: string;
  all: boolean;
}

export interface AnnouncementInput {
  subject: string;
  body: string;
  roles?: SystemRole[];
}

export interface Announcement extends Required<AnnouncementInput> {
  id: string;
  sentByName: string;
  recipientCount: number;
  createdAt: string;
  delivery: { queued: number; sent: number; failed: number };
}

export const EMAIL_STATUS_LABELS = {
  FAILED: 'Failed',
  QUEUED: 'Waiting to send',
  SENT: 'Sent',
} as const;

export type EmailStatus = keyof typeof EMAIL_STATUS_LABELS;

export interface EmailDelivery {
  id: string;
  toEmail: string;
  topic: EmailTopic;
  subject: string;
  status: EmailStatus;
  attempts: number;
  lastError: string | null;
  nextAttemptAt: string;
  sentAt: string | null;
  createdAt: string;
}
