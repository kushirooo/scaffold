import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import { isDateBefore, toDateOnly, todayInTimeZone } from '../common/date.js';
import { Prisma } from '../generated/prisma/client.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateTaskDto } from './dto/create-task.dto.js';
import type { ListTasksQueryDto } from './dto/list-tasks-query.dto.js';
import type { UpdateTaskDto } from './dto/update-task.dto.js';
import type { UpdateTaskStatusDto } from './dto/update-task-status.dto.js';
import {
  TASK_CHANGED,
  distinctMilestoneIds,
  type TaskChangedPayload,
} from './task-events.js';
import {
  isMilestoneComplete,
  isTaskOverdue,
  isValidTransition,
  milestoneCompletionPercent,
  projectDateBoundary,
} from './task.rules.js';
import type {
  MilestoneProgress,
  TaskResponse,
  TaskStatusResult,
} from './task.types.js';

const TASK_INCLUDE = {
  assignee: { select: { id: true, fullName: true } },
  creator: { select: { id: true, fullName: true } },
  project: { select: { name: true } },
  milestone: { select: { id: true, name: true } },
} as const;

type TaskWithRelations = Prisma.TaskGetPayload<{
  include: typeof TASK_INCLUDE;
}>;

function forbidden(): never {
  throw apiError(
    HttpStatus.FORBIDDEN,
    'FORBIDDEN_ROLE',
    'You do not have permission to do this.',
  );
}

function notFound(): never {
  throw apiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'The item was not found.');
}

function dateFromInput(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    private readonly config: ConfigService,
    private readonly events: EventEmitter2,
  ) {}

  async create(
    user: AuthenticatedUser,
    projectId: string,
    input: CreateTaskDto,
  ): Promise<TaskResponse> {
    const access = await this.projectAccess.requireProjectManager(
      user,
      projectId,
    );
    const today = this.today();

    if (isDateBefore(input.dueDate, today)) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'DUE_DATE_IN_PAST',
        'Due date cannot be in the past.',
      );
    }

    const boundary = projectDateBoundary(
      input.dueDate,
      access.project.startDate,
      access.project.endDate,
    );
    if (boundary === 'BEFORE_START') {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'DUE_DATE_BEFORE_PROJECT_START',
        'Due date cannot be before the project start date.',
      );
    }
    if (boundary === 'AFTER_END') {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'DUE_DATE_AFTER_PROJECT_END',
        'Due date cannot be after the project end date.',
      );
    }

    await this.assertActiveWorkerMember(projectId, input.assigneeId);
    await this.assertMilestoneInProject(projectId, input.milestoneId ?? null);

    const task = await this.prisma.task.create({
      data: {
        projectId,
        title: input.title.trim(),
        description: input.description?.trim() ?? null,
        dueDate: dateFromInput(input.dueDate),
        priority: input.priority,
        assigneeId: input.assigneeId,
        milestoneId: input.milestoneId ?? null,
        createdBy: user.id,
      },
      include: TASK_INCLUDE,
    });

    await this.emitChanged(user, {
      taskId: task.id,
      projectId,
      change: 'CREATED',
      assigneeId: task.assigneeId,
      previousAssigneeId: null,
      milestoneIds: distinctMilestoneIds(task.milestoneId),
      // A new task never completes a milestone: nothing to compare with.
      previouslyCompleteMilestoneIds: [],
    });

    return this.toResponse(task, today, access.memberIds);
  }

  async list(
    user: AuthenticatedUser,
    projectId: string,
    query: ListTasksQueryDto,
  ): Promise<TaskResponse[]> {
    const access = await this.projectAccess.requireProjectMember(
      user,
      projectId,
    );
    const today = this.today();
    const tasks = await this.prisma.task.findMany({
      where: {
        projectId,
        deletedAt: null,
        ...(query.status === undefined ? {} : { status: query.status }),
      },
      include: TASK_INCLUDE,
      orderBy: [{ dueDate: 'asc' }, { title: 'asc' }],
    });

    return tasks.map((task) => this.toResponse(task, today, access.memberIds));
  }

  async getOne(user: AuthenticatedUser, taskId: string): Promise<TaskResponse> {
    if (user.role !== 'PROJECT_MANAGER' && user.role !== 'WORKER') {
      forbidden();
    }

    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, deletedAt: null },
      include: TASK_INCLUDE,
    });
    if (!existing) {
      notFound();
    }

    const access = await this.projectAccess.requireProjectMember(
      user,
      existing.projectId,
    );

    return this.toResponse(existing, this.today(), access.memberIds);
  }

  async remove(
    user: AuthenticatedUser,
    taskId: string,
  ): Promise<{ id: string }> {
    if (user.role !== 'PROJECT_MANAGER') {
      forbidden();
    }

    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, deletedAt: null },
      select: {
        id: true,
        projectId: true,
        status: true,
        assigneeId: true,
        milestoneId: true,
      },
    });
    if (!existing) {
      notFound();
    }

    await this.projectAccess.requireProjectManager(user, existing.projectId);

    if (existing.status === 'COMPLETED') {
      throw apiError(
        HttpStatus.CONFLICT,
        'TASK_COMPLETED',
        'A completed task cannot be deleted.',
      );
    }

    const previouslyComplete = await this.completeMilestoneIds(
      distinctMilestoneIds(existing.milestoneId),
    );
    await this.prisma.task.update({
      where: { id: taskId },
      data: { deletedAt: new Date() },
    });

    await this.emitChanged(user, {
      taskId,
      projectId: existing.projectId,
      change: 'DELETED',
      assigneeId: existing.assigneeId,
      previousAssigneeId: existing.assigneeId,
      milestoneIds: distinctMilestoneIds(existing.milestoneId),
      previouslyCompleteMilestoneIds: previouslyComplete,
    });

    return { id: taskId };
  }

  async update(
    user: AuthenticatedUser,
    taskId: string,
    input: UpdateTaskDto,
  ): Promise<TaskResponse> {
    if (user.role !== 'PROJECT_MANAGER') {
      forbidden();
    }

    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, deletedAt: null },
      include: TASK_INCLUDE,
    });
    if (!existing) {
      notFound();
    }

    const access = await this.projectAccess.requireProjectManager(
      user,
      existing.projectId,
    );

    if (existing.status === 'COMPLETED') {
      throw apiError(
        HttpStatus.CONFLICT,
        'TASK_COMPLETED',
        'A completed task cannot be edited.',
      );
    }

    if (
      input.title === undefined &&
      input.description === undefined &&
      input.dueDate === undefined &&
      input.priority === undefined &&
      input.assigneeId === undefined &&
      input.milestoneId === undefined
    ) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_FAILED',
        'At least one task field must be provided.',
      );
    }

    const today = this.today();
    const storedDueDate = toDateOnly(existing.dueDate);
    const data: Prisma.TaskUncheckedUpdateInput = {};

    if (input.title !== undefined) {
      data.title = input.title.trim();
    }

    if (input.description !== undefined) {
      data.description = input.description?.trim() ?? null;
    }

    if (input.dueDate !== undefined) {
      if (input.dueDate !== storedDueDate) {
        if (isDateBefore(input.dueDate, today)) {
          throw apiError(
            HttpStatus.BAD_REQUEST,
            'DUE_DATE_IN_PAST',
            'Due date cannot be in the past.',
          );
        }
        const boundary = projectDateBoundary(
          input.dueDate,
          access.project.startDate,
          access.project.endDate,
        );
        if (boundary === 'BEFORE_START') {
          throw apiError(
            HttpStatus.BAD_REQUEST,
            'DUE_DATE_BEFORE_PROJECT_START',
            'Due date cannot be before the project start date.',
          );
        }
        if (boundary === 'AFTER_END') {
          throw apiError(
            HttpStatus.BAD_REQUEST,
            'DUE_DATE_AFTER_PROJECT_END',
            'Due date cannot be after the project end date.',
          );
        }
      }
      data.dueDate = dateFromInput(input.dueDate);
    }

    if (input.priority !== undefined) {
      data.priority = input.priority;
    }

    if (input.assigneeId !== undefined) {
      if (input.assigneeId !== existing.assigneeId) {
        await this.assertActiveWorkerMember(
          existing.projectId,
          input.assigneeId,
        );
      }
      data.assigneeId = input.assigneeId;
    }

    if (input.milestoneId !== undefined) {
      if (input.milestoneId !== existing.milestoneId) {
        await this.assertMilestoneInProject(
          existing.projectId,
          input.milestoneId,
        );
      }
      data.milestoneId = input.milestoneId;
    }

    const previouslyComplete = await this.completeMilestoneIds(
      distinctMilestoneIds(
        existing.milestoneId,
        input.milestoneId === undefined ? null : input.milestoneId,
      ),
    );
    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data,
      include: TASK_INCLUDE,
    });

    await this.emitChanged(user, {
      taskId,
      projectId: existing.projectId,
      change: 'UPDATED',
      assigneeId: updated.assigneeId,
      previousAssigneeId: existing.assigneeId,
      milestoneIds: distinctMilestoneIds(
        existing.milestoneId,
        updated.milestoneId,
      ),
      previouslyCompleteMilestoneIds: previouslyComplete,
    });

    return this.toResponse(updated, today, access.memberIds);
  }

  async updateStatus(
    user: AuthenticatedUser,
    taskId: string,
    input: UpdateTaskStatusDto,
  ): Promise<TaskStatusResult> {
    if (user.role !== 'PROJECT_MANAGER' && user.role !== 'WORKER') {
      forbidden();
    }

    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, deletedAt: null },
      include: TASK_INCLUDE,
    });
    if (!existing) {
      notFound();
    }

    const access = await this.projectAccess.requireProjectMember(
      user,
      existing.projectId,
    );

    if (existing.assigneeId !== user.id) {
      throw apiError(
        HttpStatus.FORBIDDEN,
        'NOT_ASSIGNEE',
        'Only the assigned person can change the status of this task.',
      );
    }

    if (!isValidTransition(existing.status, input.status)) {
      throw apiError(
        HttpStatus.CONFLICT,
        'INVALID_STATUS_TRANSITION',
        'Task status can only move from Pending to In Progress to Completed.',
      );
    }

    const today = this.today();
    const previouslyComplete = await this.completeMilestoneIds(
      distinctMilestoneIds(existing.milestoneId),
    );
    const { count } = await this.prisma.task.updateMany({
      where: { id: taskId, status: existing.status },
      data: {
        status: input.status,
        completedAt: input.status === 'COMPLETED' ? new Date() : null,
      },
    });

    if (count === 0) {
      throw apiError(
        HttpStatus.CONFLICT,
        'INVALID_STATUS_TRANSITION',
        'Task status can only move from Pending to In Progress to Completed.',
      );
    }

    const task = await this.prisma.task.findUniqueOrThrow({
      where: { id: taskId },
      include: TASK_INCLUDE,
    });
    const milestoneProgress = await this.milestoneProgress(task.milestoneId);

    await this.emitChanged(user, {
      taskId,
      projectId: task.projectId,
      change: 'STATUS_CHANGED',
      assigneeId: task.assigneeId,
      previousAssigneeId: task.assigneeId,
      milestoneIds: distinctMilestoneIds(task.milestoneId),
      previouslyCompleteMilestoneIds: previouslyComplete,
    });

    return {
      task: this.toResponse(task, today, access.memberIds),
      milestoneProgress,
    };
  }

  /**
   * Which of these milestones are complete right now (4.1): at least one live
   * task and all of them completed. Read BEFORE a write, so the event can tell
   * a milestone that became complete from one that already was.
   */
  private async completeMilestoneIds(
    milestoneIds: readonly string[],
  ): Promise<string[]> {
    if (milestoneIds.length === 0) {
      return [];
    }
    const grouped = await this.prisma.task.groupBy({
      by: ['milestoneId', 'status'],
      where: { milestoneId: { in: [...milestoneIds] }, deletedAt: null },
      _count: { _all: true },
    });
    const totals = new Map<string, { total: number; completed: number }>();
    for (const row of grouped) {
      if (row.milestoneId === null) {
        continue;
      }
      const current = totals.get(row.milestoneId) ?? { total: 0, completed: 0 };
      current.total += row._count._all;
      if (row.status === 'COMPLETED') {
        current.completed += row._count._all;
      }
      totals.set(row.milestoneId, current);
    }
    return milestoneIds.filter((id) => {
      const counts = totals.get(id);
      return (
        counts !== undefined &&
        isMilestoneComplete(counts.completed, counts.total)
      );
    });
  }

  /**
   * Emit `TASK_CHANGED` after the write succeeded. A listener failure is
   * logged (event, task id, error name only) and never fails the request.
   */
  private async emitChanged(
    user: AuthenticatedUser,
    change: Omit<TaskChangedPayload, 'actorId' | 'actorName'>,
  ): Promise<void> {
    const payload: TaskChangedPayload = {
      ...change,
      actorId: user.id,
      actorName: user.fullName,
    };
    try {
      await this.events.emitAsync(TASK_CHANGED, payload);
    } catch (error) {
      const name = error instanceof Error ? error.name : typeof error;
      this.logger.error(
        `Listener failed: event=${TASK_CHANGED} taskId=${payload.taskId} error=${name}`,
      );
    }
  }

  private today(): string {
    return todayInTimeZone(this.config.getOrThrow<string>('APP_TIMEZONE'));
  }

  private async assertActiveWorkerMember(
    projectId: string,
    userId: string,
  ): Promise<void> {
    const member = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { user: { select: { role: true, isActive: true } } },
    });

    if (!member || member.user.role !== 'WORKER' || !member.user.isActive) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'ASSIGNEE_NOT_IN_PROJECT',
        'The assignee must be an active worker in this project.',
      );
    }
  }

  private async assertMilestoneInProject(
    projectId: string,
    milestoneId: string | null,
  ): Promise<void> {
    if (milestoneId === null) {
      return;
    }

    const milestone = await this.prisma.milestone.findFirst({
      where: { id: milestoneId, projectId },
      select: { id: true },
    });

    if (!milestone) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'MILESTONE_WRONG_PROJECT',
        'The milestone must be in the same project as the task.',
      );
    }
  }

  private async milestoneProgress(
    milestoneId: string | null,
  ): Promise<MilestoneProgress | null> {
    if (milestoneId === null) {
      return null;
    }

    const [totalTasks, completedTasks, milestone] = await Promise.all([
      this.prisma.task.count({
        where: { milestoneId, deletedAt: null },
      }),
      this.prisma.task.count({
        where: { milestoneId, status: 'COMPLETED', deletedAt: null },
      }),
      this.prisma.milestone.findUnique({
        where: { id: milestoneId },
        select: { id: true },
      }),
    ]);

    if (!milestone) {
      return null;
    }

    return {
      id: milestone.id,
      completionPercent: milestoneCompletionPercent(completedTasks, totalTasks),
      completedTasks,
      totalTasks,
      isCompleted: isMilestoneComplete(completedTasks, totalTasks),
    };
  }

  private toResponse(
    task: TaskWithRelations,
    today: string,
    memberIds: Set<string>,
  ): TaskResponse {
    const dueDate = toDateOnly(task.dueDate);

    return {
      id: task.id,
      projectId: task.projectId,
      projectName: task.project.name,
      title: task.title,
      description: task.description,
      dueDate,
      priority: task.priority,
      assigneeId: task.assigneeId,
      assigneeName: task.assignee.fullName,
      assigneeIsMember: memberIds.has(task.assigneeId),
      status: task.status,
      milestoneId: task.milestoneId,
      milestoneName: task.milestone?.name ?? null,
      completedAt: task.completedAt ? task.completedAt.toISOString() : null,
      createdBy: task.createdBy,
      createdByName: task.creator.fullName,
      isOverdue: isTaskOverdue(dueDate, task.status, today),
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
    };
  }
}
