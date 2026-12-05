import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import { toDateOnly } from '../common/date.js';
import { Prisma } from '../generated/prisma/client.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateDelayDto } from './dto/create-delay.dto.js';
import type { ListDelaysQueryDto } from './dto/list-delays-query.dto.js';
import {
  DELAY_CATEGORIES,
  DELAY_TARGET_TYPES,
  type DelayHistoryFilters,
  type DelayHistoryItem,
  type DelayLogResponse,
  type DelayTargetType,
  type ProjectDelayAnalytics,
} from './delay.types.js';

function notFound(): never {
  throw apiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'The item was not found.');
}

function badFilter(): never {
  throw apiError(
    HttpStatus.BAD_REQUEST,
    'VALIDATION_FAILED',
    'Target type is required when filtering by target ID.',
  );
}

function csvCell(value: string | number | null): string {
  let text = value === null ? '' : String(value);

  // Prevent spreadsheet applications from evaluating user-authored text.
  if (/^[\t\r ]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replaceAll('"', '""')}"`;
}

function toCsv(items: DelayHistoryItem[]): string {
  const columns: Array<keyof DelayHistoryItem> = [
    'projectId',
    'category',
    'targetType',
    'targetId',
    'targetTitle',
    'explanation',
    'targetDateAtLog',
    'loggedBy',
    'loggedByName',
    'createdAt',
  ];

  const rows = [
    columns.map(csvCell).join(','),
    ...items.map((item) => columns.map((column) => csvCell(item[column])).join(',')),
  ];

  // The BOM helps spreadsheet programs recognise UTF-8 explanations.
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}

@Injectable()
export class DelaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
  ) {}

  async create(
    user: AuthenticatedUser,
    projectId: string,
    input: CreateDelayDto,
  ): Promise<DelayLogResponse> {
    await this.projectAccess.requireProjectManager(user, projectId);

    const target = await this.findTarget(projectId, input.targetType, input.targetId);
    if (!target) {
      notFound();
    }

    const record = await this.prisma.projectDelayLog.create({
      data: {
        projectId,
        targetType: input.targetType,
        targetId: input.targetId,
        category: input.category,
        explanation: input.explanation?.trim() || null,
        targetDateAtLog: target.targetDate,
        loggedBy: user.id,
        loggedByName: user.fullName,
      },
    });

    return this.toLogResponse(record);
  }

  async list(
    user: AuthenticatedUser,
    projectId: string,
    query: ListDelaysQueryDto,
  ): Promise<DelayHistoryItem[]> {
    await this.projectAccess.requireProjectMember(user, projectId);
    return this.findHistory(projectId, query);
  }

  async exportCsv(
    user: AuthenticatedUser,
    projectId: string,
    query: ListDelaysQueryDto,
  ): Promise<string> {
    await this.projectAccess.requireProjectManager(user, projectId);
    return toCsv(await this.findHistory(projectId, query));
  }

  async analytics(
    user: AuthenticatedUser,
    projectId: string,
  ): Promise<ProjectDelayAnalytics> {
    await this.projectAccess.requireProjectManager(user, projectId);

    const where: Prisma.ProjectDelayLogWhereInput = { projectId };
    const [totalDelayLogs, categoryRows, targetRows, patternRows] =
      await Promise.all([
        this.prisma.projectDelayLog.count({ where }),
        this.prisma.projectDelayLog.groupBy({
          by: ['category'],
          where,
          _count: { _all: true },
        }),
        this.prisma.projectDelayLog.groupBy({
          by: ['targetType'],
          where,
          _count: { _all: true },
        }),
        this.prisma.projectDelayLog.groupBy({
          by: ['category', 'targetType'],
          where,
          _count: { _all: true },
        }),
      ]);

    const categoryCounts = new Map(
      categoryRows.map((row) => [row.category, row._count._all]),
    );
    const targetTypeCounts = new Map(
      targetRows.map((row) => [row.targetType, row._count._all]),
    );

    return {
      projectId,
      totalDelayLogs,
      categoryCounts: DELAY_CATEGORIES.map((category) => ({
        category,
        count: categoryCounts.get(category) ?? 0,
      })),
      targetTypeCounts: DELAY_TARGET_TYPES.map((targetType) => ({
        targetType,
        count: targetTypeCounts.get(targetType) ?? 0,
      })),
      recurringPatterns: patternRows
        .filter((row) => row._count._all >= 2)
        .sort((left, right) => right._count._all - left._count._all)
        .map((row) => ({
          category: row.category,
          targetType: row.targetType,
          count: row._count._all,
        })),
    };
  }

  private async findTarget(
    projectId: string,
    targetType: DelayTargetType,
    targetId: string,
  ): Promise<{ targetDate: Date } | null> {
    if (targetType === 'TASK') {
      const task = await this.prisma.task.findFirst({
        where: { id: targetId, projectId, deletedAt: null },
        select: { dueDate: true },
      });
      return task ? { targetDate: task.dueDate } : null;
    }

    const milestone = await this.prisma.milestone.findFirst({
      where: { id: targetId, projectId },
      select: { targetDate: true },
    });
    return milestone ? { targetDate: milestone.targetDate } : null;
  }

  private async findHistory(
    projectId: string,
    filters: DelayHistoryFilters,
  ): Promise<DelayHistoryItem[]> {
    if (filters.targetId && !filters.targetType) {
      badFilter();
    }

    const where: Prisma.ProjectDelayLogWhereInput = {
      projectId,
      ...(filters.category ? { category: filters.category } : {}),
      ...(filters.targetType ? { targetType: filters.targetType } : {}),
      ...(filters.targetId ? { targetId: filters.targetId } : {}),
    };

    const records = await this.prisma.projectDelayLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    const taskIds = [
      ...new Set(
        records
          .filter((record) => record.targetType === 'TASK')
          .map((record) => record.targetId),
      ),
    ];
    const milestoneIds = [
      ...new Set(
        records
          .filter((record) => record.targetType === 'MILESTONE')
          .map((record) => record.targetId),
      ),
    ];

    const [tasks, milestones] = await Promise.all([
      taskIds.length
        ? this.prisma.task.findMany({
            where: { projectId, id: { in: taskIds } },
            select: { id: true, title: true },
          })
        : Promise.resolve([]),
      milestoneIds.length
        ? this.prisma.milestone.findMany({
            where: { projectId, id: { in: milestoneIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);

    const taskTitles = new Map(tasks.map((task) => [task.id, task.title]));
    const milestoneTitles = new Map(
      milestones.map((milestone) => [milestone.id, milestone.name]),
    );

    return records.map((record) => {
      const title =
        record.targetType === 'TASK'
          ? taskTitles.get(record.targetId)
          : milestoneTitles.get(record.targetId);

      return {
        ...this.toLogResponse(record),
        targetTitle: title ?? `Deleted ${record.targetType.toLowerCase()}`,
        loggedByName: record.loggedByName,
      };
    });
  }

  private toLogResponse(
    record: Prisma.ProjectDelayLogGetPayload<object>,
  ): DelayLogResponse {
    return {
      id: record.id,
      projectId: record.projectId,
      targetType: record.targetType,
      targetId: record.targetId,
      category: record.category,
      explanation: record.explanation,
      targetDateAtLog: toDateOnly(record.targetDateAtLog),
      loggedBy: record.loggedBy,
      createdAt: record.createdAt.toISOString(),
    };
  }
}
