import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { todayInTimeZone, toDateOnly } from '../common/date.js';
import type { MilestoneChangedPayload } from '../milestones/milestone-events.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { TaskChangedPayload } from '../tasks/task-events.js';
import { isMilestoneComplete } from '../tasks/task.rules.js';
import {
  milestoneCompleteNotification,
  milestoneMovedNotification,
  notificationKeys,
  taskAssignedNotification,
  type BuiltNotification,
} from './notification-messages.js';

export interface MilestoneTaskCounts {
  totalTasks: number;
  completedTasks: number;
}

export const NO_TASK_COUNTS: MilestoneTaskCounts = {
  totalTasks: 0,
  completedTasks: 0,
};

/** Task changes after which a milestone may have become complete (4.8). */
const COMPLETION_CHANGES: ReadonlySet<TaskChangedPayload['change']> = new Set([
  'STATUS_CHANGED',
  'UPDATED',
  'DELETED',
]);

/**
 * In-app notifications for task and milestone changes (contract 4.8, 15).
 * The email bridge of part B reads the rows created here.
 */
@Injectable()
export class EmailNotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** The current date in `APP_TIMEZONE`. Tests may spy on it. */
  today(): string {
    return todayInTimeZone(this.config.getOrThrow<string>('APP_TIMEZONE'));
  }

  /**
   * Create one notification per recipient. With a `key`, the key and the
   * notifications are written in ONE transaction: a key that already exists
   * (`createMany` with `skipDuplicates` returns a count of 0) means the notice
   * was sent, so nothing is created. Two concurrent runs create one set,
   * because the second insert waits for the first to commit.
   *
   * No recipients means no key is stored, so a later run can still notify.
   * Returns the number of notifications created.
   */
  async createOnce(
    key: string | null,
    projectId: string,
    userIds: readonly string[],
    built: BuiltNotification,
  ): Promise<number> {
    if (userIds.length === 0) {
      return 0;
    }
    return this.prisma.$transaction(async (tx) => {
      if (key !== null) {
        const inserted = await tx.notificationKey.createMany({
          data: [{ key }],
          skipDuplicates: true,
        });
        if (inserted.count === 0) {
          return 0;
        }
      }
      const created = await tx.notification.createMany({
        data: userIds.map((userId) => ({
          userId,
          projectId,
          type: built.type,
          title: built.title,
          message: built.message,
          link: built.link,
        })),
      });
      return created.count;
    });
  }

  /** `TASK_ASSIGNED` and the "milestone complete" notices of a task change. */
  async onTaskChanged(payload: TaskChangedPayload): Promise<void> {
    const project = await this.prisma.project.findFirst({
      where: { id: payload.projectId, isArchived: false },
      select: { id: true, name: true },
    });
    if (!project) {
      return;
    }

    const assigned =
      payload.change === 'CREATED' ||
      (payload.change === 'UPDATED' &&
        payload.assigneeId !== payload.previousAssigneeId);
    if (assigned && payload.assigneeId !== payload.actorId) {
      await this.notifyAssignee(payload, project);
    }

    if (
      COMPLETION_CHANGES.has(payload.change) &&
      payload.milestoneIds.length > 0
    ) {
      await this.notifyCompletedMilestones(payload, project);
    }
  }

  /** `MILESTONE_UPDATE` (moved): the members, except whoever moved it. */
  async onMilestoneChanged(payload: MilestoneChangedPayload): Promise<void> {
    if (payload.previousTargetDate === payload.targetDate) {
      return;
    }
    const project = await this.prisma.project.findFirst({
      where: { id: payload.projectId, isArchived: false },
      select: { id: true, name: true },
    });
    const milestone = await this.prisma.milestone.findFirst({
      where: { id: payload.milestoneId, projectId: payload.projectId },
      select: { name: true },
    });
    if (!project || !milestone) {
      return;
    }
    const recipients = await this.activeMemberIds(
      [project.id],
      payload.actorId,
    );
    await this.createOnce(
      null,
      project.id,
      recipients.get(project.id) ?? [],
      milestoneMovedNotification({
        milestoneName: milestone.name,
        projectName: project.name,
        projectId: project.id,
        previousTargetDate: payload.previousTargetDate,
        targetDate: payload.targetDate,
      }),
    );
  }

  /**
   * Task and milestone counts for many milestones in one grouped query.
   * Deleted tasks are not counted.
   */
  async taskCounts(
    milestoneIds: readonly string[],
  ): Promise<Map<string, MilestoneTaskCounts>> {
    const counts = new Map<string, MilestoneTaskCounts>();
    if (milestoneIds.length === 0) {
      return counts;
    }
    const grouped = await this.prisma.task.groupBy({
      by: ['milestoneId', 'status'],
      where: { milestoneId: { in: [...milestoneIds] }, deletedAt: null },
      _count: { _all: true },
    });
    for (const row of grouped) {
      if (row.milestoneId === null) {
        continue;
      }
      const current = counts.get(row.milestoneId) ?? {
        totalTasks: 0,
        completedTasks: 0,
      };
      current.totalTasks += row._count._all;
      if (row.status === 'COMPLETED') {
        current.completedTasks += row._count._all;
      }
      counts.set(row.milestoneId, current);
    }
    return counts;
  }

  /**
   * Ids of the active members of each project in one query, without
   * `exceptUserId`. Projects without a result are absent from the map.
   */
  async activeMemberIds(
    projectIds: readonly string[],
    exceptUserId?: string,
  ): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    if (projectIds.length === 0) {
      return result;
    }
    const members = await this.prisma.projectMember.findMany({
      where: {
        projectId: { in: [...projectIds] },
        user: { isActive: true },
        ...(exceptUserId === undefined
          ? {}
          : { userId: { not: exceptUserId } }),
      },
      select: { projectId: true, userId: true },
      orderBy: [{ projectId: 'asc' }, { userId: 'asc' }],
    });
    for (const member of members) {
      const list = result.get(member.projectId) ?? [];
      list.push(member.userId);
      result.set(member.projectId, list);
    }
    return result;
  }

  private async notifyAssignee(
    payload: TaskChangedPayload,
    project: { id: string; name: string },
  ): Promise<void> {
    const [task, assignee] = await Promise.all([
      this.prisma.task.findFirst({
        where: { id: payload.taskId, deletedAt: null },
        select: { title: true, dueDate: true },
      }),
      this.prisma.user.findFirst({
        where: { id: payload.assigneeId, isActive: true },
        select: { id: true },
      }),
    ]);
    if (!task || !assignee) {
      return;
    }
    await this.createOnce(
      null,
      project.id,
      [assignee.id],
      taskAssignedNotification({
        actorName: payload.actorName,
        taskTitle: task.title,
        projectName: project.name,
        dueDate: toDateOnly(task.dueDate),
        projectId: project.id,
        taskId: payload.taskId,
      }),
    );
  }

  private async notifyCompletedMilestones(
    payload: TaskChangedPayload,
    project: { id: string; name: string },
  ): Promise<void> {
    const [milestones, counts, recipients] = await Promise.all([
      this.prisma.milestone.findMany({
        where: { id: { in: payload.milestoneIds }, projectId: project.id },
        select: { id: true, name: true },
      }),
      this.taskCounts(payload.milestoneIds),
      this.activeMemberIds([project.id], payload.actorId),
    ]);
    const today = this.today();
    const userIds = recipients.get(project.id) ?? [];
    for (const milestone of milestones) {
      // Only a milestone that BECAME complete by this write is news.
      if (payload.previouslyCompleteMilestoneIds.includes(milestone.id)) {
        continue;
      }
      const { totalTasks, completedTasks } =
        counts.get(milestone.id) ?? NO_TASK_COUNTS;
      if (!isMilestoneComplete(completedTasks, totalTasks)) {
        continue;
      }
      await this.createOnce(
        notificationKeys.milestoneComplete(milestone.id, today),
        project.id,
        userIds,
        milestoneCompleteNotification({
          milestoneName: milestone.name,
          projectName: project.name,
          projectId: project.id,
        }),
      );
    }
  }
}
