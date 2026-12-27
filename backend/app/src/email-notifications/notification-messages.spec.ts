import {
  NAME_LIMIT,
  cutName,
  milestoneCompleteNotification,
  milestoneDueTodayNotification,
  milestoneMovedNotification,
  milestoneOverdueNotification,
  notificationKeys,
  taskAssignedNotification,
  taskDueTodayNotification,
} from './notification-messages.js';

const PROJECT_ID = '3d8f2c1a-6b4e-4f7a-9c2d-1e5b7a9f0c11';
const TASK_ID = '0b1c2d3e-dddd-4e5f-9a6b-7c8d9e0f1a2b';

describe('notification messages (contract section 15)', () => {
  it('builds the task assigned notification', () => {
    expect(
      taskAssignedNotification({
        actorName: 'Nur Aisyah',
        taskTitle: 'Pour slab, Block A',
        projectName: 'Taman Ilmu School Block A',
        dueDate: '2027-01-14',
        projectId: PROJECT_ID,
        taskId: TASK_ID,
      }),
    ).toEqual({
      type: 'TASK_ASSIGNED',
      title: 'New task assigned',
      message:
        'Nur Aisyah assigned you "Pour slab, Block A" in Taman Ilmu School Block A. Due 14 Jan 2027.',
      link: `/projects/${PROJECT_ID}/tasks/${TASK_ID}`,
    });
  });

  it('builds the milestone complete notification', () => {
    expect(
      milestoneCompleteNotification({
        milestoneName: 'Foundation',
        projectName: 'Block A',
        projectId: PROJECT_ID,
      }),
    ).toEqual({
      type: 'MILESTONE_UPDATE',
      title: 'Milestone complete',
      message: 'Milestone "Foundation" in Block A is complete.',
      link: `/projects/${PROJECT_ID}?tab=overview`,
    });
  });

  it('builds the milestone moved notification', () => {
    expect(
      milestoneMovedNotification({
        milestoneName: 'Foundation',
        projectName: 'Block A',
        projectId: PROJECT_ID,
        previousTargetDate: '2027-01-05',
        targetDate: '2027-02-14',
      }),
    ).toEqual({
      type: 'MILESTONE_UPDATE',
      title: 'Milestone date changed',
      message:
        'Milestone "Foundation" in Block A moved from 05 Jan 2027 to 14 Feb 2027.',
      link: `/projects/${PROJECT_ID}?tab=overview`,
    });
  });

  it('builds the milestone overdue notification', () => {
    expect(
      milestoneOverdueNotification({
        milestoneName: 'Foundation',
        projectName: 'Block A',
        projectId: PROJECT_ID,
        targetDate: '2027-01-13',
        completionPercent: 66,
      }),
    ).toEqual({
      type: 'MILESTONE_UPDATE',
      title: 'Milestone overdue',
      message:
        'Milestone "Foundation" in Block A is overdue. It was due 13 Jan 2027 and is 66% complete.',
      link: `/projects/${PROJECT_ID}?tab=overview`,
    });
  });

  it('builds the two deadline notifications', () => {
    expect(
      taskDueTodayNotification({
        taskTitle: 'Pour slab',
        projectName: 'Block A',
        projectId: PROJECT_ID,
        taskId: TASK_ID,
        dueDate: '2027-01-14',
      }),
    ).toEqual({
      type: 'DEADLINE_APPROACHING',
      title: 'Task due today',
      message: '"Pour slab" in Block A is due today (14 Jan 2027).',
      link: `/projects/${PROJECT_ID}/tasks/${TASK_ID}`,
    });
    expect(
      milestoneDueTodayNotification({
        milestoneName: 'Foundation',
        projectName: 'Block A',
        projectId: PROJECT_ID,
        completionPercent: 0,
      }),
    ).toEqual({
      type: 'DEADLINE_APPROACHING',
      title: 'Milestone due today',
      message:
        'Milestone "Foundation" in Block A is due today and is 0% complete.',
      link: `/projects/${PROJECT_ID}?tab=overview`,
    });
  });

  it('cuts names to 120 characters and leaves shorter names alone', () => {
    expect(NAME_LIMIT).toBe(120);
    expect(cutName('x'.repeat(120))).toHaveLength(120);
    expect(cutName('x'.repeat(121))).toBe('x'.repeat(120));
    expect(cutName('Short')).toBe('Short');
    // Whole characters: an emoji is never cut in half.
    expect(Array.from(cutName('😀'.repeat(130)))).toHaveLength(120);
  });

  it('cuts the actor, task and project names in the message', () => {
    const long = 'n'.repeat(200);
    const { message } = taskAssignedNotification({
      actorName: long,
      taskTitle: long,
      projectName: long,
      dueDate: '2027-01-14',
      projectId: PROJECT_ID,
      taskId: TASK_ID,
    });
    const cut = 'n'.repeat(120);
    expect(message).toBe(
      `${cut} assigned you "${cut}" in ${cut}. Due 14 Jan 2027.`,
    );
  });

  it('builds the keys that stop repeats', () => {
    expect(notificationKeys.milestoneComplete('m1', '2027-01-14')).toBe(
      'milestone-complete:m1:2027-01-14',
    );
    expect(notificationKeys.milestoneOverdue('m1', '2027-01-13')).toBe(
      'milestone-overdue:m1:2027-01-13',
    );
    expect(notificationKeys.taskDeadline('t1', '2027-01-14')).toBe(
      'deadline:task:t1:2027-01-14',
    );
    expect(notificationKeys.milestoneDeadline('m1', '2027-01-14')).toBe(
      'deadline:milestone:m1:2027-01-14',
    );
  });
});
