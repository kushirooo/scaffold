import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { AiService } from '../ai/ai.service.js';
import { apiError } from '../common/api-error.js';
import {
  RULES_BULLET_REASON,
  summaryNothingChangedText,
} from '../ai/guardrails/ai-texts.js';
import { AI_RATE_LIMITED_MESSAGE } from '../ai/ai-rate-limiter.js';
import { ConfigService } from '@nestjs/config';
import { startOfDayInTimeZone } from '../ai/day-start.js';
import { todayInTimeZone } from '../common/date.js';
import { cutToSentence } from '../ai/guardrails/text-limits.js';
import {
  collectChanges,
  selectBullets,
  supportsArea,
  type Snapshot,
} from './summary-changes.js';
import { BudgetSummaryService } from '../budget/budget-summary.service.js';
import { BASE_SYSTEM_RULES } from '../ai/guardrails/base-system-rules.js';
import { filterEvidence } from '../ai/guardrails/evidence.js';
import { numbersSupported } from '../ai/guardrails/numbers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AiSummary, Project, Prisma } from '../generated/prisma/client.js';
import {
  type GeneratedSummaryContent,
  type SummaryAreaValue,
  type SummaryBullet,
  type SummaryFocusValue,
  type SummaryFact,
} from './summary.types.js';

const WINDOW_MS = 24 * 60 * 60 * 1000;
const isManager = (user: AuthenticatedUser) => {
  if (user.role !== 'PROJECT_MANAGER') {
    throw new ForbiddenException('Project Manager access required.');
  }
};
type SummaryProject = Project & { owner: { id: string } };

// Pre-migration summaries sometimes have only a budget fact, without a snapshot.
function legacyBudget(facts: Prisma.JsonValue): number | undefined {
  if (!Array.isArray(facts)) return;
  for (const fact of facts) {
    if (
      !fact ||
      typeof fact !== 'object' ||
      Array.isArray(fact) ||
      fact.type !== 'BUDGET' ||
      typeof fact.text !== 'string'
    )
      continue;
    const match =
      /^(?:Budget for ".*": total RM |The total project budget is RM )(\d+\.\d{2})\b/.exec(
        fact.text,
      );
    if (match) return Number(match[1]);
  }
}

@Injectable()
export class SummariesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly budgets: BudgetSummaryService,
    private readonly config: ConfigService,
  ) {}

  async list(user: AuthenticatedUser, projectId: string) {
    isManager(user);
    await this.ownedProject(user.id, projectId);
    const rows = await this.prisma.aiSummary.findMany({
      where: { projectId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 10,
    });
    return { data: rows.map((row) => this.toResponse(row)) };
  }

  async generate(
    user: AuthenticatedUser,
    projectId: string,
    focus: SummaryFocusValue,
  ) {
    isManager(user);
    const project = await this.ownedProject(user.id, projectId);
    const now = new Date();
    await this.assertManualQuota(this.prisma, projectId, now);
    const row = await this.createSummary(project, 'MANUAL', focus, now, user);
    if (!row) throw new NotFoundException('Project not found');
    return { message: 'Summary created.', data: this.toResponse(row) };
  }

  private async assertManualQuota(
    db: Prisma.TransactionClient,
    projectId: string,
    now: Date,
  ) {
    const zone = this.config.getOrThrow<string>('APP_TIMEZONE');
    const count = await db.aiSummary.count({
      where: {
        projectId,
        trigger: 'MANUAL',
        createdAt: { gte: startOfDayInTimeZone(zone, now) },
      },
    });
    if (count >= 10)
      throw apiError(429, 'AI_RATE_LIMITED', AI_RATE_LIMITED_MESSAGE);
  }

  async generateDaily(projectId: string, now = new Date()) {
    return this.automatic(projectId, 'DAILY', now);
  }

  async generateEvent(projectId: string, now = new Date()) {
    return this.automatic(projectId, 'EVENT', now);
  }

  private async automatic(
    projectId: string,
    trigger: 'DAILY' | 'EVENT',
    now: Date,
  ) {
    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        isArchived: false,
        ...(trigger === 'DAILY' ? { status: 'ACTIVE' as const } : {}),
      },
      include: { owner: { select: { id: true } } },
    });
    if (!project) return null;
    const row = await this.createSummary(project, trigger, 'GENERAL', now);
    return row?.id ?? null;
  }

  private async createSummary(
    project: SummaryProject,
    trigger: 'DAILY' | 'EVENT' | 'MANUAL',
    focus: SummaryFocusValue,
    periodEnd: Date,
    user?: AuthenticatedUser,
  ) {
    const projectId = project.id;
    const zone = this.config.getOrThrow<string>('APP_TIMEZONE');
    const previous = await this.prisma.aiSummary.findFirst({
      where: { projectId },
      orderBy: { periodEnd: 'desc' },
      select: { periodEnd: true, snapshot: true, facts: true },
    });
    if (trigger === 'EVENT') {
      if (
        previous &&
        periodEnd.getTime() - previous.periodEnd.getTime() < 3 * 3600000
      )
        return null;
      const count = await this.prisma.aiSummary.count({
        where: {
          projectId,
          trigger: 'EVENT',
          periodEnd: { gte: startOfDayInTimeZone(zone, periodEnd) },
        },
      });
      if (count >= 3) return null;
    }
    const periodStart = new Date(
      Math.max(
        previous?.periodEnd.getTime() ?? periodEnd.getTime() - WINDOW_MS,
        periodEnd.getTime() - 7 * WINDOW_MS,
      ),
    );
    const range = { gt: periodStart, lte: periodEnd };
    const today = todayInTimeZone(zone, periodEnd);
    const [tasks, milestones, expenses, delays, budget] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          projectId,
          OR: [
            { createdAt: range },
            { completedAt: range },
            { deletedAt: range },
            {
              deletedAt: null,
              status: { not: 'COMPLETED' },
              dueDate: { lt: new Date(today) },
            },
          ],
        },
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          title: true,
          status: true,
          dueDate: true,
          createdAt: true,
          completedAt: true,
          deletedAt: true,
        },
      }),
      this.prisma.milestone.findMany({
        where: { projectId },
        orderBy: [{ targetDate: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          name: true,
          targetDate: true,
          createdAt: true,
          updatedAt: true,
          tasks: {
            where: { deletedAt: null },
            select: { status: true, completedAt: true },
          },
        },
      }),
      this.prisma.expense.findMany({
        where: {
          projectId,
          OR: [
            { createdAt: range },
            { decidedAt: range },
            { deletedAt: range },
          ],
        },
        orderBy: { updatedAt: 'desc' },
        select: {
          description: true,
          amount: true,
          status: true,
          createdAt: true,
          decidedAt: true,
          deletedAt: true,
        },
      }),
      this.prisma.projectDelayLog.findMany({
        where: { projectId, createdAt: range },
        orderBy: { createdAt: 'desc' },
        select: { category: true, explanation: true },
      }),
      this.budgets.figures(projectId, this.prisma, { budget: project.budget }),
    ]);
    const activity = collectChanges({
      project,
      tasks,
      milestones,
      expenses,
      delays,
      budget,
      previous: (previous?.snapshot as Snapshot | null) ?? null,
      legacyBudget:
        previous && !previous.snapshot
          ? legacyBudget(previous.facts)
          : undefined,
      start: periodStart,
      end: periodEnd,
      today,
      startDay: todayInTimeZone(zone, periodStart),
    });
    if (trigger === 'DAILY' && !activity.changed.size) return null;
    if (trigger === 'EVENT' && !activity.eventReason) return null;
    const content = await this.buildContent(
      activity,
      focus,
      periodStart,
      periodEnd,
      projectId,
    );

    // Keep provider latency outside the transaction. Serialize concurrent saves
    // for this project so two simultaneous requests cannot consume the last slot.
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM projects WHERE id = ${projectId}::uuid FOR UPDATE`;
      if (trigger === 'MANUAL')
        await this.assertManualQuota(tx, projectId, new Date());
      const row = await tx.aiSummary.create({
        data: {
          projectId,
          trigger,
          triggerReason: trigger === 'EVENT' ? activity.eventReason : null,
          focus,
          periodStart,
          periodEnd,
          snapshot: activity.snapshot,
          bullets: content.bullets as unknown as Prisma.InputJsonValue,
          facts: content.facts as unknown as Prisma.InputJsonValue,
          source: content.source,
          model: content.model,
          requestedBy: user?.id,
          requestedByName: user?.fullName ?? null,
        },
      });
      if (trigger !== 'MANUAL') {
        await tx.notification.create({
          data: {
            userId: project.owner.id,
            projectId,
            type: 'AI_SUMMARY_READY',
            title: 'New project summary',
            message: `A new summary of ${project.name} is ready.`,
          },
        });
      }
      return row;
    });
  }

  async digest(user: AuthenticatedUser) {
    isManager(user);
    const cutoff = new Date(Date.now() - 7 * WINDOW_MS);
    const rows = await this.prisma.aiSummary.findMany({
      where: {
        createdAt: { gte: cutoff },
        project: { ownerId: user.id, isArchived: false },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      distinct: ['projectId'],
      take: 10,
      include: { project: { select: { name: true } } },
    });
    const data = rows.map((row) => ({
      projectId: row.projectId,
      projectName: row.project.name,
      summary: {
        id: row.id,
        trigger: row.trigger,
        focus: row.focus,
        bullets: this.parseBullets(row.bullets).map(({ text }) => ({ text })),
        source: row.source,
        model: row.model,
        generatedAt: row.createdAt.toISOString(),
      },
    }));
    return { data };
  }

  private async ownedProject(userId: string, projectId: string) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, ownerId: userId, isArchived: false },
      include: { owner: { select: { id: true, fullName: true } } },
    });
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  private async buildContent(
    activity: ReturnType<typeof collectChanges>,
    focus: SummaryFocusValue,
    periodStart: Date,
    periodEnd: Date,
    projectId: string,
  ): Promise<GeneratedSummaryContent> {
    const { registry, changed } = activity;
    if (!changed.size) {
      const timeZone = this.config.getOrThrow<string>('APP_TIMEZONE');
      const time = new Intl.DateTimeFormat('en-GB', {
        timeZone,
        hourCycle: 'h23',
        hour: '2-digit',
        minute: '2-digit',
      }).format(periodStart);
      const text = summaryNothingChangedText(
        todayInTimeZone(timeZone, periodStart) + ' ' + time,
      );
      const id = registry.add('PROJECT', text);
      return {
        source: 'RULES',
        model: null,
        facts: registry.facts(),
        bullets: [
          {
            area: 'PROJECT',
            text,
            reason: RULES_BULLET_REASON,
            evidence: [id],
          },
        ],
      };
    }
    const facts = registry.facts();
    const fallback: GeneratedSummaryContent = {
      bullets: selectBullets(activity, focus),
      facts,
      source: 'RULES',
      model: null,
    };
    if (!this.ai.enabled) return fallback;
    const minimum = activity.changeFactCount >= 3 ? 3 : 1;
    const result = await this.ai.generateJson({
      feature: 'SUMMARY',
      projectId,
      model: this.config.getOrThrow<string>('DEEPSEEK_MODEL'),
      system: `${BASE_SYSTEM_RULES}\nFor this project digest, return JSON {"bullets":[{"text":"...","area":"TASKS|MILESTONES|BUDGET|DELAYS|PROJECT","reason":"...","evidence":["F1"]}]}. Cover all changed areas. Lead with the requested focus. Return 1 to 5 concise bullets (at least 3 for 3 or more change facts) of at most 200 characters, each with at least one evidence ID.`,
      data: {
        task: 'project_summary',
        periodStart: periodStart.toISOString(),
        periodEnd: periodEnd.toISOString(),
        focus,
        facts,
      },
      maxTokens: 700,
      thinking: { type: 'disabled' },
      temperature: 0.2,
      safetyCheck: 'low',
      timeoutMs: 20_000,
      validate: (value) => this.validate(value, activity, minimum),
    });
    if (!result.ok) return fallback;
    const bullets = result.value.bullets;
    const selected = selectBullets(activity, focus, bullets);
    if (!selected.some((b) => bullets.includes(b))) return fallback;
    return {
      bullets: selected,
      facts,
      source: 'AI',
      model: result.model,
    };
  }

  private validate(
    value: unknown,
    activity: ReturnType<typeof collectChanges>,
    minimum: number,
  ): { bullets: SummaryBullet[] } | null {
    if (
      !value ||
      typeof value !== 'object' ||
      !('bullets' in value) ||
      !Array.isArray(value.bullets)
    )
      return null;
    const { registry, changed } = activity;
    const bullets: SummaryBullet[] = [];
    for (const raw of value.bullets.slice(0, 5)) {
      if (
        !raw ||
        typeof raw.text !== 'string' ||
        !raw.text.trim() ||
        typeof raw.reason !== 'string' ||
        !raw.reason.trim() ||
        !changed.has(raw.area)
      )
        continue;
      const area: SummaryAreaValue = raw.area;
      const evidence = filterEvidence(raw.evidence, registry);
      if (!evidence.some((id) => supportsArea(area, registry.get(id)!.type)))
        continue;
      const text = cutToSentence(raw.text, 200);
      const reason = cutToSentence(raw.reason, 300);
      const cited = evidence.map((id) => registry.get(id)!.text);
      if (!numbersSupported(text, cited) || !numbersSupported(reason, cited))
        continue;
      if (!bullets.some((bullet) => bullet.text === text))
        bullets.push({ area, text, reason, evidence });
    }
    // Returning null asks the shared client to retry once before using templates.
    return bullets.length >= minimum ? { bullets } : null;
  }

  private parseBullets(value: unknown): SummaryBullet[] {
    return Array.isArray(value) ? (value as SummaryBullet[]) : [];
  }

  private toResponse(row: AiSummary) {
    return {
      id: row.id,
      projectId: row.projectId,
      trigger: row.trigger,
      triggerReason: row.triggerReason,
      focus: row.focus,
      periodStart: row.periodStart.toISOString(),
      periodEnd: row.periodEnd.toISOString(),
      bullets: this.parseBullets(row.bullets),
      facts: Array.isArray(row.facts)
        ? (row.facts as unknown as SummaryFact[])
        : [],
      source: row.source,
      model: row.model,
      generatedAt: row.createdAt.toISOString(),
      requestedByName: row.requestedByName,
    };
  }
}
