import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { AiJobRunner } from '../ai/ai-job-runner.js';
import { addDays, toDateOnly } from '../common/date.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { milestoneCompletionPercent } from '../tasks/task.rules.js';
import {
  EmailNotificationsService,
  NO_TASK_COUNTS,
} from './email-notifications.service.js';
import {
  milestoneDueTodayNotification,
  milestoneOverdueNotification,
  notificationKeys,
  taskDueTodayNotification,
  type BuiltNotification,
} from './notification-messages.js';

export const DEADLINE_REMINDERS_JOB = 'deadline-reminders';

export interface DeadlineRemindersOptions {
  /** `YYYY-MM-DD`. Defaults to today in `APP_TIMEZONE`. */
  today?: string;
  /** Only these projects. Defaults to every project. */
  projectIds?: readonly string[];
}

export interface DeadlineRemindersResult {
  /** Notifications created by this run. */
  created: number;
  /** Items that failed and were skipped. */
  failed: number;
}

/**
 * The 08:00 rows of contract 4.8: a task due today, a milestone due today and
 * a milestone that became overdue yesterday. Every notice has a key, so a
 * second run on the same day creates nothing.
 */
@Injectable()
export class DeadlineRemindersJob implements OnModuleInit {
  private readonly logger = new Logger(DeadlineRemindersJob.name);

  constructor(
    private readonly runner: AiJobRunner,
    private readonly prisma: PrismaService,
    private readonly notifications: EmailNotificationsService,
    private readonly config: ConfigService,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    const job = new CronJob(
      '0 0 8 * * *',
      () => void this.tick(),
      null,
      false,
      this.config.getOrThrow<string>('APP_TIMEZONE'),
    );
    this.scheduler.addCronJob(DEADLINE_REMINDERS_JOB, job);
    job.start();
  }

  async tick(): Promise<void> {
    await this.runner.run(DEADLINE_REMINDERS_JOB, (signal) =>
      this.remindAll(signal).then(() => undefined),
    );
  }

  /**
   * Stops when `signal` fires. One failing item is logged (ids and error name
   * only) and never stops the rest.
   */
  async remindAll(
    signal?: AbortSignal,
    options: DeadlineRemindersOptions = {},
  ): Promise<DeadlineRemindersResult> {
    const today = options.today ?? this.notifications.today();
    const result: DeadlineRemindersResult = { created: 0, failed: 0 };
    const scope =
      options.projectIds === undefined
        ? {}
        : { projectId: { in: [...options.projectIds] } };

    await this.taskReminders(today, scope, signal, result);
    await this.milestoneReminders(today, scope, signal, result);
    return result;
  }

  private async send(
    result: DeadlineRemindersResult,
    ids: Record<string, string>,
    key: string,
    projectId: string,
    userIds: readonly string[],
    built: BuiltNotification,
  ): Promise<void> {
    try {
      result.created += await this.notifications.createOnce(
        key,
        projectId,
        userIds,
        built,
      );
    } catch (error) {
      result.failed += 1;
      this.logger.error({
        event: 'deadline_reminder_failed',
        ...ids,
        error: error instanceof Error ? error.name : typeof error,
      });
    }
  }

  private async taskReminders(
    today: string,
    scope: { projectId?: { in: string[] } },
    signal: AbortSignal | undefined,
    result: DeadlineRemindersResult,
  ): Promise<void> {
    const dueDate = new Date(`${today}T00:00:00.000Z`);
    const tasks = await this.prisma.task.findMany({
      where: {
        ...scope,
        dueDate,
        deletedAt: null,
        status: { in: ['PENDING', 'IN_PROGRESS'] },
        project: { isArchived: false },
        assignee: { isActive: true },
      },
      select: {
        id: true,
        title: true,
        projectId: true,
        assigneeId: true,
        project: { select: { name: true } },
      },
      orderBy: { id: 'asc' },
    });
    if (tasks.length === 0) {
      return;
    }

    // The assignee must still be a member (v1.1): one query for all tasks.
    const memberships = await this.prisma.projectMember.findMany({
      where: {
        projectId: { in: [...new Set(tasks.map((task) => task.projectId))] },
        userId: { in: [...new Set(tasks.map((task) => task.assigneeId))] },
      },
      select: { projectId: true, userId: true },
    });
    const memberPairs = new Set(
      memberships.map((member) => `${member.projectId}:${member.userId}`),
    );

    for (const task of tasks) {
      if (signal?.aborted) {
        return;
      }
      if (!memberPairs.has(`${task.projectId}:${task.assigneeId}`)) {
        continue;
      }
      await this.send(
        result,
        { taskId: task.id, projectId: task.projectId },
        notificationKeys.taskDeadline(task.id, today),
        task.projectId,
        [task.assigneeId],
        taskDueTodayNotification({
          taskTitle: task.title,
          projectName: task.project.name,
          projectId: task.projectId,
          taskId: task.id,
          dueDate: today,
        }),
      );
    }
  }

  private async milestoneReminders(
    today: string,
    scope: { projectId?: { in: string[] } },
    signal: AbortSignal | undefined,
    result: DeadlineRemindersResult,
  ): Promise<void> {
    const yesterday = addDays(today, -1);
    const milestones = await this.prisma.milestone.findMany({
      where: {
        ...scope,
        targetDate: {
          in: [
            new Date(`${yesterday}T00:00:00.000Z`),
            new Date(`${today}T00:00:00.000Z`),
          ],
        },
        project: { isArchived: false },
      },
      select: {
        id: true,
        name: true,
        targetDate: true,
        projectId: true,
        project: {
          select: {
            name: true,
            ownerId: true,
            owner: { select: { isActive: true } },
          },
        },
      },
      orderBy: { id: 'asc' },
    });
    if (milestones.length === 0) {
      return;
    }

    const [counts, members] = await Promise.all([
      this.notifications.taskCounts(milestones.map((m) => m.id)),
      this.notifications.activeMemberIds([
        ...new Set(milestones.map((m) => m.projectId)),
      ]),
    ]);

    for (const milestone of milestones) {
      if (signal?.aborted) {
        return;
      }
      const { totalTasks, completedTasks } =
        counts.get(milestone.id) ?? NO_TASK_COUNTS;
      if (totalTasks > 0 && completedTasks === totalTasks) {
        continue;
      }
      const targetDate = toDateOnly(milestone.targetDate);
      const completionPercent = milestoneCompletionPercent(
        completedTasks,
        totalTasks,
      );
      const ids = { milestoneId: milestone.id, projectId: milestone.projectId };

      if (targetDate === today) {
        if (!milestone.project.owner.isActive) {
          continue;
        }
        await this.send(
          result,
          ids,
          notificationKeys.milestoneDeadline(milestone.id, targetDate),
          milestone.projectId,
          [milestone.project.ownerId],
          milestoneDueTodayNotification({
            milestoneName: milestone.name,
            projectName: milestone.project.name,
            projectId: milestone.projectId,
            completionPercent,
          }),
        );
      } else {
        await this.send(
          result,
          ids,
          notificationKeys.milestoneOverdue(milestone.id, targetDate),
          milestone.projectId,
          members.get(milestone.projectId) ?? [],
          milestoneOverdueNotification({
            milestoneName: milestone.name,
            projectName: milestone.project.name,
            projectId: milestone.projectId,
            targetDate,
            completionPercent,
          }),
        );
      }
    }
  }
}
