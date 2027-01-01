import { getTodayKualaLumpur } from './tasks.ts';
import type { SystemRole } from '../types/auth';
import {
  EMAIL_FIELDS,
  type Announcement,
  type AnnouncementInput,
  type EmailPreference,
  type EmailPreferenceChanges,
  type EmailTopic,
} from '../types/email-notifications.ts';

export const RECIPIENT_ROLES: readonly SystemRole[] = ['ADMIN', 'PROJECT_MANAGER', 'WORKER', 'VIEWER'];
export const ANNOUNCEMENT_LIMIT = 5;
export const SUBJECT_LIMIT = 150;
export const BODY_LIMIT = 5000;

const TOPIC_ROLES: Record<EmailTopic, readonly SystemRole[]> = {
  TASK_ASSIGNED: ['WORKER'],
  MILESTONE_UPDATE: ['PROJECT_MANAGER', 'WORKER'],
  DEADLINE_APPROACHING: ['PROJECT_MANAGER', 'WORKER'],
  BUDGET_ALERT: ['PROJECT_MANAGER'],
  PROJECT_ASSIGNED: ['WORKER'],
  EXPENSE_DECISION: ['PROJECT_MANAGER'],
  AI_UPDATES: ['PROJECT_MANAGER'],
  ANNOUNCEMENT: RECIPIENT_ROLES,
};

/** Keep the contract order and restrict editable fields even if the server sends extra topics. */
export function visibleTopics(topics: EmailPreference[], role: SystemRole) {
  return topics.filter(({ topic }) => Object.hasOwn(TOPIC_ROLES, topic) && TOPIC_ROLES[topic].includes(role));
}

export type PreferenceDraft = Partial<Record<EmailTopic, boolean>>;

export function preferenceChanges(topics: EmailPreference[], draft: PreferenceDraft) {
  const changes: EmailPreferenceChanges = {};
  for (const { topic, enabled } of topics) {
    const choice = draft[topic];
    if (choice !== undefined && choice !== enabled) changes[EMAIL_FIELDS[topic]] = choice;
  }
  return changes;
}

export function defaultChoices(topics: EmailPreference[]): PreferenceDraft {
  return Object.fromEntries(topics.map(({ topic, defaultEnabled }) => [topic, defaultEnabled]));
}

/** A blank selection must never silently expand the audience to everyone. */
export function announcementInput(subject: string, body: string, roles: SystemRole[]): AnnouncementInput {
  const input = { subject: subject.trim(), body: body.trim() };
  if (!input.subject || input.subject.length > SUBJECT_LIMIT || /[\r\n]/.test(input.subject)) {
    throw new Error('Enter a subject of 1 to 150 characters.');
  }
  if (!input.body || input.body.length > BODY_LIMIT) {
    throw new Error('Enter a message of 1 to 5,000 characters.');
  }
  if (!roles.length || new Set(roles).size !== roles.length || roles.some((role) => !RECIPIENT_ROLES.includes(role))) {
    throw new Error('Select at least one valid recipient role.');
  }
  return roles.length === RECIPIENT_ROLES.length ? input : { ...input, roles };
}

/** The history covers 50 items and the limit is five per app day, across all admins. */
export function announcementsToday(history: Pick<Announcement, 'createdAt'>[], today: string) {
  return history.filter(({ createdAt }) => getTodayKualaLumpur(new Date(createdAt)) === today).length;
}
