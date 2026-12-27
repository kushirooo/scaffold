import { NotificationType } from '../generated/prisma/enums.js';
import {
  ALL_EMAIL_TOPICS,
  EMAIL_TOPIC_DEFINITIONS,
  TOPIC_OF_NOTIFICATION_TYPE,
  isEmailTopic,
  isTopicEnabled,
  topicsForRole,
} from './email-topics.js';

describe('email topics (contract 4.9)', () => {
  it('lists the eight topics in contract order with the 17.4 labels', () => {
    expect(
      EMAIL_TOPIC_DEFINITIONS.map((d) => [d.topic, d.label, d.defaultEnabled]),
    ).toEqual([
      ['TASK_ASSIGNED', 'New task assigned', true],
      ['MILESTONE_UPDATE', 'Milestone updates', true],
      ['DEADLINE_APPROACHING', 'Deadline approaching', true],
      ['BUDGET_ALERT', 'Budget alerts', true],
      ['PROJECT_ASSIGNED', 'Added to a project', false],
      ['EXPENSE_DECISION', 'Expense decisions', false],
      ['AI_UPDATES', 'AI summaries and delay analyses', false],
      ['ANNOUNCEMENT', 'Announcements', true],
    ]);
  });

  it('shows each role only its own topics, in order', () => {
    const names = (role: Parameters<typeof topicsForRole>[0]) =>
      topicsForRole(role).map((d) => d.topic);
    expect(names('WORKER')).toEqual([
      'TASK_ASSIGNED',
      'MILESTONE_UPDATE',
      'DEADLINE_APPROACHING',
      'PROJECT_ASSIGNED',
      'ANNOUNCEMENT',
    ]);
    expect(names('PROJECT_MANAGER')).toEqual([
      'MILESTONE_UPDATE',
      'DEADLINE_APPROACHING',
      'BUDGET_ALERT',
      'EXPENSE_DECISION',
      'AI_UPDATES',
      'ANNOUNCEMENT',
    ]);
    expect(names('ADMIN')).toEqual(['ANNOUNCEMENT']);
    expect(names('VIEWER')).toEqual(['ANNOUNCEMENT']);
  });

  it('maps every notification type to the topic of 4.9', () => {
    expect(Object.keys(TOPIC_OF_NOTIFICATION_TYPE).sort()).toEqual(
      Object.values(NotificationType).sort(),
    );
    expect(TOPIC_OF_NOTIFICATION_TYPE).toMatchObject({
      EXPENSE_APPROVED: 'EXPENSE_DECISION',
      EXPENSE_REJECTED: 'EXPENSE_DECISION',
      AI_SUMMARY_READY: 'AI_UPDATES',
      DELAY_ANALYSIS_READY: 'AI_UPDATES',
      PROJECT_ASSIGNED: 'PROJECT_ASSIGNED',
    });
    for (const topic of Object.values(TOPIC_OF_NOTIFICATION_TYPE)) {
      expect(ALL_EMAIL_TOPICS).toContain(topic);
    }
  });

  it('uses the default when nothing is saved, and the saved value otherwise', () => {
    expect(isTopicEnabled('TASK_ASSIGNED', undefined)).toBe(true);
    expect(isTopicEnabled('PROJECT_ASSIGNED', undefined)).toBe(false);
    expect(isTopicEnabled('TASK_ASSIGNED', false)).toBe(false);
    expect(isTopicEnabled('PROJECT_ASSIGNED', true)).toBe(true);
  });

  it('recognises only real topics', () => {
    expect(isEmailTopic('ANNOUNCEMENT')).toBe(true);
    expect(isEmailTopic('announcement')).toBe(false);
    expect(isEmailTopic(7)).toBe(false);
    expect(isEmailTopic(undefined)).toBe(false);
  });
});
