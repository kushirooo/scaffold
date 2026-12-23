import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { AiService } from '../ai/ai.service.js';
import { AiRateLimiter } from '../ai/ai-rate-limiter.js';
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
import type { Project, Prisma } from '../generated/prisma/client.js';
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
    private readonly rateLimiter: AiRateLimiter,
    private readonly budgets: BudgetSummaryService,
    private readonly config: ConfigService,
  ) {}

  async list(user: AuthenticatedUser, projectId: string) {
    isManager(user);
    await this.ownedProject(user.id, projectId);
    const rows = await this.prisma.aiSummary.findMany({
      where: { projectId },
      orderBy: { generatedAt: 'desc' },
      take: 100,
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
    this.rateLimiter.assertAllowed(`summary:${projectId}`, 10, WINDOW_MS);
    const row = await this.createSummary(
      project,
      'MANUAL',
      focus,
      new Date(),
      user,
    );
    return { message: 'Summary created.', data: this.toResponse(row) };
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
    );
    const row = await this.prisma.aiSummary.create({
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
    await this.notifyOwner(project, row.id, content.bullets);
    return row;
  }

  async digest(user: AuthenticatedUser) {
    isManager(user);
    const cutoff = new Date(Date.now() - 7 * WINDOW_MS);
    const rows = await this.prisma.aiSummary.findMany({
      where: {
        generatedAt: { gte: cutoff },
        project: { ownerId: user.id, isArchived: false },
      },
      orderBy: { generatedAt: 'desc' },
      take: 200,
      include: { project: { select: { name: true } } },
    });
    const seen = new Set<string>();
    const data = [];
    for (const row of rows) {
      if (seen.has(row.projectId)) continue;
      seen.add(row.projectId);
      data.push({
        projectId: row.projectId,
        projectName: row.project.name,
        summary: {
          id: row.id,
          trigger: row.trigger,
          focus: row.focus,
          bullets: this.parseBullets(row.bullets).map(({ text }) => ({ text })),
          source: row.source,
          model: row.model,
          generatedAt: row.generatedAt.toISOString(),
        },
      });
      if (data.length === 10) break;
    }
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
  ): Promise<GeneratedSummaryContent> {
    const { registry, changed } = activity;
    const facts = registry.facts();
    const fallback: GeneratedSummaryContent = {
      bullets: selectBullets(activity, focus),
      facts,
      source: 'RULES',
      model: null,
    };
    if (!changed.size || !this.ai.enabled) return fallback;
    const result = await this.ai.generateJson({
      feature: 'SUMMARY',
      model: 'deepseek-flash',
      system: `${BASE_SYSTEM_RULES}\nFor this project digest, return JSON {"bullets":[{"text":"...","area":"TASKS|MILESTONES|BUDGET|DELAYS|PROJECT","reason":"...","evidence":["F1"]}]}. Cover all changed areas. Lead with the requested focus. Return 3 to 5 concise bullets of at most 200 characters, each with at least one evidence ID. Focus: ${focus}.`,
      data: {
        changedAreas: [...changed],
        riskAreas: activity.risks,
        periodStart: periodStart.toISOString(),
        periodEnd: periodEnd.toISOString(),
        focus,
        facts,
      },
      maxTokens: 900,
      thinking: { type: 'disabled' },
      temperature: 0.2,
      safetyCheck: 'low',
      timeoutMs: 20_000,
      validate: (value) => this.validate(value),
    });
    if (!result.ok) return fallback;
    const bullets = result.value.bullets
      .map((bullet) => ({
        ...bullet,
        evidence: filterEvidence(bullet.evidence, registry),
      }))
      .filter(
        (bullet) =>
          bullet.evidence.some((id) =>
            supportsArea(bullet.area, registry.get(id)!.type),
          ) &&
          numbersSupported(
            bullet.text,
            bullet.evidence.map((id) => registry.get(id)!.text),
          ),
      )
      .slice(0, 5);
    if (bullets.length < 3) return fallback;
    const selected = selectBullets(activity, focus, bullets);
    const used = new Set(selected.flatMap((b) => b.evidence));
    if (!selected.some((b) => bullets.includes(b))) return fallback;
    return {
      bullets: selected,
      facts: facts.filter((f) => used.has(f.id)),
      source: 'AI',
      model: result.model,
    };
  }

  private validate(value: unknown): { bullets: SummaryBullet[] } | null {
    if (
      !value ||
      typeof value !== 'object' ||
      !Array.isArray((value as any).bullets)
    )
      return null;
    const bullets = (value as any).bullets
      .filter(
        (bullet: any) =>
          bullet &&
          typeof bullet.text === 'string' &&
          bullet.text.trim() &&
          ['TASKS', 'MILESTONES', 'BUDGET', 'DELAYS', 'PROJECT'].includes(
            bullet.area,
          ) &&
          typeof bullet.reason === 'string' &&
          bullet.reason.trim() &&
          Array.isArray(bullet.evidence),
      )
      .map((bullet: any) => ({
        text: cutToSentence(bullet.text, 200),
        area: bullet.area as SummaryAreaValue,
        reason: bullet.reason.trim().slice(0, 300),
        evidence: bullet.evidence.filter(
          (id: unknown) => typeof id === 'string',
        ),
      }));
    return bullets.length >= 3 ? { bullets: bullets.slice(0, 5) } : null;
  }

  private async notifyOwner(
    project: { id: string; name: string; owner: { id: string } },
    summaryId: string,
    bullets: SummaryBullet[],
  ) {
    const headline = bullets[0]?.text ?? 'A new project summary is ready.';
    await this.prisma.notification.create({
      data: {
        userId: project.owner.id,
        projectId: project.id,
        type: 'AI_SUMMARY_READY',
        title: `Project summary ready: ${project.name}`,
        message: `${headline}\nSummary ID: ${summaryId}`,
      },
    });
  }

  private parseBullets(value: unknown): SummaryBullet[] {
    return Array.isArray(value) ? (value as SummaryBullet[]) : [];
  }

  private toResponse(row: any) {
    return {
      id: row.id,
      projectId: row.projectId,
      trigger: row.trigger,
      triggerReason: row.triggerReason,
      focus: row.focus,
      periodStart: row.periodStart.toISOString(),
      periodEnd: row.periodEnd.toISOString(),
      bullets: this.parseBullets(row.bullets),
      facts: Array.isArray(row.facts) ? (row.facts as SummaryFact[]) : [],
      source: row.source,
      model: row.model,
      generatedAt: row.generatedAt.toISOString(),
      requestedByName: row.requestedByName,
    };
  }
}
