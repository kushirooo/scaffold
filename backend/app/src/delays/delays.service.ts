import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import { toDateOnly, todayInTimeZone } from '../common/date.js';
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

function targetNotInProject(): never {
  throw apiError(
    HttpStatus.BAD_REQUEST,
    'TARGET_NOT_IN_PROJECT',
    'The selected task or milestone is not in this project.',
  );
}

function targetTypeRequired(): never {
  throw apiError(
    HttpStatus.BAD_REQUEST,
    'TARGET_TYPE_REQUIRED',
    'Select a target type to filter by target.',
  );
}

interface TargetInfo {
  title: string;
  isDeleted: boolean;
}

const TREND_MONTHS = 6;
const TOP_TARGET_LIMIT = 5;

function targetKey(targetType: string, targetId: string): string {
  return `${targetType}:${targetId}`;
}

/** The last `count` months ending at `currentMonth` (`YYYY-MM`), oldest first. */
function trailingMonths(currentMonth: string, count: number): string[] {
  const [year, month] = currentMonth.split('-').map(Number);
  const months: string[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const index = year * 12 + (month - 1) - offset;
    const y = Math.floor(index / 12);
    const m = (index % 12) + 1;
    months.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return months;
}

function csvCell(value: string | number | boolean | null): string {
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
    'targetIsDeleted',
    'explanation',
    'targetDateAtLog',
    'loggedBy',
    'loggedByName',
    'createdAt',
  ];

  const rows = [
    columns.map(csvCell).join(','),
    ...items.map((item) =>
      columns.map((column) => csvCell(item[column])).join(','),
    ),
  ];

  // The BOM helps spreadsheet programs recognise UTF-8 explanations.
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}

@Injectable()
export class DelaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    private readonly config: ConfigService,
  ) {}

  async create(
    user: AuthenticatedUser,
    projectId: string,
    input: CreateDelayDto,
  ): Promise<DelayLogResponse> {
    await this.projectAccess.requireProjectManager(user, projectId);

    const target = await this.findTarget(
      projectId,
      input.targetType,
      input.targetId,
    );
    if (!target) {
      targetNotInProject();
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
    await this.projectAccess.requireProjectMember(user, projectId);

    const timeZone = this.config.getOrThrow<string>('APP_TIMEZONE');
    const months = trailingMonths(
      todayInTimeZone(timeZone).slice(0, 7),
      TREND_MONTHS,
    );
    // Start one day before the first month so zone offsets never lose a row.
    const since = new Date(`${months[0]}-01T00:00:00.000Z`);
    since.setUTCDate(since.getUTCDate() - 1);

    const where: Prisma.ProjectDelayLogWhereInput = { projectId };
    const [
      totalDelayLogs,
      categoryRows,
      targetRows,
      patternRows,
      targetGroups,
      recent,
    ] = await Promise.all([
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
      this.prisma.projectDelayLog.groupBy({
        by: ['targetType', 'targetId'],
        where,
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      this.prisma.projectDelayLog.findMany({
        where: { projectId, createdAt: { gte: since } },
        select: { createdAt: true },
      }),
    ]);

    const monthFormat = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
    });
    const monthOf = (date: Date): string => {
      const parts = monthFormat.formatToParts(date);
      const part = (type: string) =>
        parts.find((item) => item.type === type)?.value ?? '';
      return `${part('year')}-${part('month')}`;
    };

    const monthCounts = new Map<string, number>();
    for (const row of recent) {
      const month = monthOf(row.createdAt);
      monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1);
    }

    const infos = await this.resolveTargets(projectId, targetGroups);
    const topTargets = targetGroups
      .map((group) => {
        const info = infos.get(targetKey(group.targetType, group.targetId));
        return {
          targetType: group.targetType,
          targetId: group.targetId,
          targetTitle:
            info?.title ?? `Deleted ${group.targetType.toLowerCase()}`,
          targetIsDeleted: info?.isDeleted ?? true,
          count: group._count._all,
          latest: group._max.createdAt?.getTime() ?? 0,
        };
      })
      .sort(
        (a, b) =>
          b.count - a.count ||
          b.latest - a.latest ||
          a.targetTitle.localeCompare(b.targetTitle),
      )
      .slice(0, TOP_TARGET_LIMIT)
      .map(({ latest: _latest, ...rest }) => rest);

    const categoryCounts = new Map(
      categoryRows.map((row) => [row.category, row._count._all]),
    );
    const targetTypeCounts = new Map(
      targetRows.map((row) => [row.targetType, row._count._all]),
    );

    return {
      projectId,
      totalDelayLogs,
      monthlyTrend: months.map((month) => ({
        month,
        count: monthCounts.get(month) ?? 0,
      })),
      topTargets,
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
        .sort(
          (left, right) =>
            right._count._all - left._count._all ||
            DELAY_CATEGORIES.indexOf(left.category) -
              DELAY_CATEGORIES.indexOf(right.category) ||
            DELAY_TARGET_TYPES.indexOf(left.targetType) -
              DELAY_TARGET_TYPES.indexOf(right.targetType),
        )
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
      targetTypeRequired();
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

    const infos = await this.resolveTargets(projectId, records);

    return records.map((record) => {
      const info = infos.get(targetKey(record.targetType, record.targetId));

      return {
        ...this.toLogResponse(record),
        targetTitle:
          info?.title ?? `Deleted ${record.targetType.toLowerCase()}`,
        targetIsDeleted: info?.isDeleted ?? true,
        loggedByName: record.loggedByName,
      };
    });
  }

  /** Batched title lookup; soft-deleted tasks keep their real title. */
  private async resolveTargets(
    projectId: string,
    refs: Array<{ targetType: DelayTargetType; targetId: string }>,
  ): Promise<Map<string, TargetInfo>> {
    const idsOf = (type: DelayTargetType): string[] => [
      ...new Set(
        refs.filter((r) => r.targetType === type).map((r) => r.targetId),
      ),
    ];
    const taskIds = idsOf('TASK');
    const milestoneIds = idsOf('MILESTONE');

    const [tasks, milestones] = await Promise.all([
      taskIds.length
        ? this.prisma.task.findMany({
            where: { projectId, id: { in: taskIds } },
            select: { id: true, title: true, deletedAt: true },
          })
        : Promise.resolve([]),
      milestoneIds.length
        ? this.prisma.milestone.findMany({
            where: { projectId, id: { in: milestoneIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);

    const infos = new Map<string, TargetInfo>();
    for (const task of tasks) {
      infos.set(targetKey('TASK', task.id), {
        title: task.title,
        isDeleted: task.deletedAt !== null,
      });
    }
    for (const milestone of milestones) {
      infos.set(targetKey('MILESTONE', milestone.id), {
        title: milestone.name,
        isDeleted: false,
      });
    }
    return infos;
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
