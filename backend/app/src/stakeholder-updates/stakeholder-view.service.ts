import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { toDateOnly, todayInTimeZone } from '../common/date.js';
import type {
  Prisma,
  PublicMilestoneStatus,
} from '../generated/prisma/client.js';
import {
  isMilestoneComplete,
  milestoneCompletionPercent,
} from '../milestones/milestone.rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  completionBand,
  defaultNextAction,
  publicMilestoneStatus,
} from './stakeholder.rules.js';

/** What the views need to know about one shared milestone. */
export interface MilestoneViewInput {
  milestoneId: string;
  projectId: string;
  name: string;
  targetDate: Date;
  /** The PM's own text, or null. */
  nextAction: string | null;
  responsibleId: string | null;
  ownerId: string;
  ownerName: string;
}

/** The current public values of one milestone (contract 4.1, 4.4). */
export interface MilestoneView {
  name: string;
  /** `YYYY-MM-DD`. */
  targetDate: string;
  completionPercent: number;
  band: number;
  isCompleted: boolean;
  status: PublicMilestoneStatus;
  resolvedNextAction: string;
  responsibleName: string;
}

/** A client that reads inside or outside a transaction. */
export type ReadClient = Prisma.TransactionClient;

/**
 * Computes the current public values of milestones (US13 4.1 and 4.4) in a
 * fixed number of queries, whatever the number of milestones.
 */
@Injectable()
export class StakeholderViewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  today(): string {
    return todayInTimeZone(this.config.getOrThrow<string>('APP_TIMEZONE'));
  }

  /** Views for `inputs`, keyed by milestone id. Three queries at most. */
  async build(
    inputs: readonly MilestoneViewInput[],
    db: ReadClient = this.prisma,
    today: string = this.today(),
  ): Promise<Map<string, MilestoneView>> {
    const views = new Map<string, MilestoneView>();
    if (inputs.length === 0) {
      return views;
    }

    const counts = await this.taskCounts(
      db,
      inputs.map((input) => input.milestoneId),
    );
    const responsible = await this.activeMemberNames(db, inputs);

    for (const input of inputs) {
      const count = counts.get(input.milestoneId) ?? {
        total: 0,
        completed: 0,
      };
      const targetDate = toDateOnly(input.targetDate);
      const isCompleted = isMilestoneComplete(count.completed, count.total);
      const completionPercent = milestoneCompletionPercent(
        count.completed,
        count.total,
      );
      const name = input.responsibleId
        ? responsible.get(`${input.projectId}:${input.responsibleId}`)
        : undefined;

      views.set(input.milestoneId, {
        name: input.name,
        targetDate,
        completionPercent,
        band: completionBand(completionPercent),
        isCompleted,
        status: publicMilestoneStatus(targetDate, isCompleted, today),
        resolvedNextAction:
          input.nextAction ??
          defaultNextAction({
            isCompleted,
            totalTasks: count.total,
            completedTasks: count.completed,
            targetDate,
          }),
        responsibleName: name ?? input.ownerName,
      });
    }
    return views;
  }

  async buildOne(
    input: MilestoneViewInput,
    db: ReadClient = this.prisma,
  ): Promise<MilestoneView> {
    const views = await this.build([input], db);
    const view = views.get(input.milestoneId);
    if (!view) {
      throw new Error('Milestone view was not built');
    }
    return view;
  }

  /** One grouped query for every milestone; deleted tasks do not count. */
  private async taskCounts(
    db: ReadClient,
    milestoneIds: string[],
  ): Promise<Map<string, { total: number; completed: number }>> {
    const counts = new Map<string, { total: number; completed: number }>();
    const grouped = await db.task.groupBy({
      by: ['milestoneId', 'status'],
      where: { milestoneId: { in: milestoneIds }, deletedAt: null },
      _count: { _all: true },
    });
    for (const row of grouped) {
      if (row.milestoneId === null) {
        continue;
      }
      const current = counts.get(row.milestoneId) ?? { total: 0, completed: 0 };
      current.total += row._count._all;
      if (row.status === 'COMPLETED') {
        current.completed += row._count._all;
      }
      counts.set(row.milestoneId, current);
    }
    return counts;
  }

  /**
   * Full names of responsible people who are still project members and
   * active, keyed by `projectId:userId` (contract 4.4). One query.
   */
  private async activeMemberNames(
    db: ReadClient,
    inputs: readonly MilestoneViewInput[],
  ): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    const withResponsible = inputs.filter((input) => input.responsibleId);
    if (withResponsible.length === 0) {
      return names;
    }

    const members = await db.projectMember.findMany({
      where: {
        projectId: {
          in: [...new Set(withResponsible.map((i) => i.projectId))],
        },
        userId: {
          in: [
            ...new Set(
              withResponsible.flatMap((i) =>
                i.responsibleId ? [i.responsibleId] : [],
              ),
            ),
          ],
        },
        user: { isActive: true },
      },
      select: {
        projectId: true,
        userId: true,
        user: { select: { fullName: true } },
      },
    });
    for (const member of members) {
      names.set(`${member.projectId}:${member.userId}`, member.user.fullName);
    }
    return names;
  }
}
