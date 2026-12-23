import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { AiService } from '../ai/ai.service.js';
import { AiRateLimiter } from '../ai/ai-rate-limiter.js';
import { FactRegistry } from '../ai/guardrails/fact-registry.js';
import { BudgetSummaryService } from '../budget/budget-summary.service.js';
import { BASE_SYSTEM_RULES } from '../ai/guardrails/base-system-rules.js';
import { filterEvidence } from '../ai/guardrails/evidence.js';
import { numbersSupported } from '../ai/guardrails/numbers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import {
  type GeneratedSummaryContent,
  type SummaryAreaValue,
  type SummaryBullet,
  type SummaryFocusValue,
  type SummaryFact,
  type SummaryTriggerValue,
} from './summary.types.js';

const WINDOW_MS = 24 * 60 * 60 * 1000;
const isManager = (user: AuthenticatedUser) => {
  if (user.role !== 'PROJECT_MANAGER') {
    throw new ForbiddenException('Project Manager access required.');
  }
};
const isoDate = (date: Date) => date.toISOString().slice(0, 10);

@Injectable()
export class SummariesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly rateLimiter: AiRateLimiter,
    private readonly budgets: BudgetSummaryService,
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
    trigger: SummaryTriggerValue = 'MANUAL',
  ) {
    isManager(user);
    this.rateLimiter.assertAllowed(`summary:${user.id}`, 10, 60 * 60 * 1000);
    const project = await this.ownedProject(user.id, projectId);
    const periodEnd = new Date();
    const periodStart = new Date(periodEnd.getTime() - WINDOW_MS);
    const content = await this.buildContent(
      project,
      periodStart,
      periodEnd,
      focus,
    );
    const row = await this.prisma.aiSummary.create({
      data: {
        projectId,
        trigger,
        focus,
        periodStart,
        periodEnd,
        bullets: content.bullets as unknown as Prisma.InputJsonValue,
        facts: content.facts as unknown as Prisma.InputJsonValue,
        source: content.source,
        model: content.model,
        requestedBy: user.id,
        requestedByName: user.fullName,
      },
    });
    await this.notifyOwner(project, row.id, content.bullets);
    return { message: 'Summary created.', data: this.toResponse(row) };
  }

  async generateDaily(projectId: string, now = new Date()) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, isArchived: false },
      include: { owner: { select: { id: true, fullName: true } } },
    });
    if (!project) return null;
    const periodEnd = now;
    const periodStart = new Date(now.getTime() - WINDOW_MS);
    const content = await this.buildContent(
      project,
      periodStart,
      periodEnd,
      'GENERAL',
    );
    const row = await this.prisma.aiSummary.create({
      data: {
        projectId,
        trigger: 'DAILY',
        focus: 'GENERAL',
        periodStart,
        periodEnd,
        bullets: content.bullets as unknown as Prisma.InputJsonValue,
        facts: content.facts as unknown as Prisma.InputJsonValue,
        source: content.source,
        model: content.model,
        requestedByName: null,
      },
    });
    await this.notifyOwner(project, row.id, content.bullets);
    return row.id;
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
    project: { id: string; name: string; budget: Prisma.Decimal },
    periodStart: Date,
    periodEnd: Date,
    focus: SummaryFocusValue,
  ): Promise<GeneratedSummaryContent> {
    const registry = new FactRegistry();
    const [tasks, milestones, delays, expenses] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          projectId: project.id,
          deletedAt: null,
          updatedAt: { gte: periodStart, lte: periodEnd },
        },
        orderBy: { updatedAt: 'desc' },
        take: 20,
        select: {
          id: true,
          title: true,
          status: true,
          dueDate: true,
          assignee: { select: { fullName: true } },
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.milestone.findMany({
        where: {
          projectId: project.id,
          updatedAt: { gte: periodStart, lte: periodEnd },
        },
        orderBy: { updatedAt: 'desc' },
        take: 10,
        select: {
          id: true,
          name: true,
          targetDate: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.projectDelayLog.findMany({
        where: {
          projectId: project.id,
          createdAt: { gte: periodStart, lte: periodEnd },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          category: true,
          explanation: true,
          createdAt: true,
        },
      }),
      this.prisma.expense.findMany({
        where: {
          projectId: project.id,
          deletedAt: null,
          updatedAt: { gte: periodStart, lte: periodEnd },
        },
        orderBy: { updatedAt: 'desc' },
        take: 20,
        select: {
          id: true,
          description: true,
          amount: true,
          category: true,
          status: true,
          expenseDate: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
    ]);
    for (const task of tasks) {
      const change =
        task.createdAt >= periodStart ? 'created' : `updated to ${task.status}`;
      registry.add(
        'TASK',
        `Task "${task.title}" was ${change} on ${isoDate(task.updatedAt)}; status ${task.status}; due ${isoDate(task.dueDate)}; assigned to ${task.assignee.fullName}.`,
        { recordType: 'TASK', id: task.id, projectId: project.id },
      );
    }
    if (!tasks.length) {
      registry.add(
        'TASK',
        `No tasks were created or updated from ${isoDate(periodStart)} to ${isoDate(periodEnd)}.`,
        { recordType: 'PROJECT', id: project.id, projectId: project.id },
      );
    }
    for (const milestone of milestones) {
      registry.add(
        'MILESTONE',
        `Milestone "${milestone.name}" was ${milestone.createdAt >= periodStart ? 'created' : 'updated'} on ${isoDate(milestone.updatedAt)}; target date ${isoDate(milestone.targetDate)}.`,
        { recordType: 'MILESTONE', id: milestone.id, projectId: project.id },
      );
    }
    if (!milestones.length) {
      registry.add(
        'MILESTONE',
        `No milestones were created or updated from ${isoDate(periodStart)} to ${isoDate(periodEnd)}.`,
        { recordType: 'PROJECT', id: project.id, projectId: project.id },
      );
    }
    for (const delay of delays) {
      registry.add(
        'DELAY_LOG',
        `A ${delay.category} delay was logged on ${isoDate(delay.createdAt)}. ${delay.explanation ?? ''}`,
        { recordType: 'DELAY_LOG', id: delay.id, projectId: project.id },
      );
    }
    if (!delays.length) {
      registry.add(
        'DELAY_LOG',
        `No project delays were logged from ${isoDate(periodStart)} to ${isoDate(periodEnd)}.`,
        { recordType: 'PROJECT', id: project.id, projectId: project.id },
      );
    }
    for (const expense of expenses) {
      registry.add(
        'EXPENSE',
        `Expense "${expense.description}" was ${expense.createdAt >= periodStart ? 'recorded' : 'updated'} on ${isoDate(expense.updatedAt)}: RM ${expense.amount.toFixed(2)}, ${expense.category}, ${expense.status}, expense date ${isoDate(expense.expenseDate)}.`,
        { recordType: 'EXPENSE', id: expense.id, projectId: project.id },
      );
    }
    if (!expenses.length) {
      registry.add(
        'EXPENSE',
        `No expenses were recorded or updated from ${isoDate(periodStart)} to ${isoDate(periodEnd)}.`,
        { recordType: 'PROJECT', id: project.id, projectId: project.id },
      );
    }
    registry.add(
      'PROJECT',
      `Task, milestone, and delay activity for "${project.name}" was checked from ${isoDate(periodStart)} to ${isoDate(periodEnd)}.`,
      { recordType: 'PROJECT', id: project.id, projectId: project.id },
    );
    const budget = await this.budgets.figures(project.id, this.prisma, {
      budget: project.budget,
    });
    const budgetText = `Budget for "${project.name}": total RM ${budget.total.toFixed(2)}, approved expenses RM ${budget.approved.toFixed(2)}, pending expenses RM ${budget.pending.toFixed(2)}, total spent RM ${budget.spent.toFixed(2)}, remaining RM ${budget.remaining.toFixed(2)}.`;
    const previous = await this.prisma.aiSummary.findFirst({
      where: { projectId: project.id, generatedAt: { lt: periodEnd } },
      orderBy: { generatedAt: 'desc' },
      select: { facts: true },
    });
    const previousBudget = Array.isArray(previous?.facts)
      ? (previous.facts as unknown as SummaryFact[]).find(
          (fact) =>
            fact.type === 'BUDGET' && fact.text.startsWith('Budget for '),
        )
      : undefined;
    registry.add('BUDGET', budgetText, {
      recordType: 'BUDGET',
      id: project.id,
      projectId: project.id,
    });
    registry.add(
      'BUDGET',
      `The total project budget is RM ${budget.total.toFixed(2)}.`,
      { recordType: 'BUDGET', id: project.id, projectId: project.id },
    );
    registry.add(
      'BUDGET',
      `Approved expenses are RM ${budget.approved.toFixed(2)} and pending expenses are RM ${budget.pending.toFixed(2)}.`,
      { recordType: 'BUDGET', id: project.id, projectId: project.id },
    );
    registry.add(
      'BUDGET',
      `Total spent is RM ${budget.spent.toFixed(2)} and remaining budget is RM ${budget.remaining.toFixed(2)}.`,
      { recordType: 'BUDGET', id: project.id, projectId: project.id },
    );
    if (previousBudget && previousBudget.text !== budgetText) {
      registry.add(
        'BUDGET',
        `Budget figures changed since the previous summary. Previous: ${previousBudget.text} Current: ${budgetText}`,
        { recordType: 'BUDGET', id: project.id, projectId: project.id },
      );
    }

    const facts = registry.facts();
    const fallback = this.ruleFallback(facts, focus);
    if (!facts.length || !this.ai.enabled)
      return { bullets: fallback, facts, source: 'RULES', model: null };
    const result = await this.ai.generateJson({
      feature: 'SUMMARY',
      model: 'deepseek-flash',
      system: `${BASE_SYSTEM_RULES}\nFor this project digest, return JSON {"bullets":[{"text":"...","area":"TASKS|MILESTONES|BUDGET|DELAYS|PROJECT","reason":"...","evidence":["F1"]}]}. Return 3 to 5 concise bullets, each with at least one evidence ID. Focus: ${focus}.`,
      data: {
        project: project.name,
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
    if (!result.ok)
      return { bullets: fallback, facts, source: 'RULES', model: null };
    const bullets = result.value.bullets
      .map((bullet) => ({
        ...bullet,
        evidence: filterEvidence(bullet.evidence, registry),
      }))
      .filter(
        (bullet) =>
          bullet.evidence.length &&
          numbersSupported(
            bullet.text,
            bullet.evidence.map((id) => registry.get(id)!.text),
          ),
      )
      .slice(0, 5);
    if (bullets.length < 3)
      return { bullets: fallback, facts, source: 'RULES', model: null };
    const used = new Set(bullets.flatMap((bullet) => bullet.evidence));
    return {
      bullets,
      facts: facts.filter((fact) => used.has(fact.id)),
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
          Array.isArray(bullet.evidence),
      )
      .map((bullet: any) => ({
        text: bullet.text.trim().slice(0, 400),
        area: bullet.area as SummaryAreaValue,
        reason: bullet.reason.trim().slice(0, 300),
        evidence: bullet.evidence.filter(
          (id: unknown) => typeof id === 'string',
        ),
      }));
    return bullets.length >= 3 ? { bullets: bullets.slice(0, 5) } : null;
  }

  private ruleFallback(
    facts: SummaryFact[],
    focus: SummaryFocusValue,
  ): SummaryBullet[] {
    const selected =
      focus === 'DELAYS'
        ? facts.filter((fact) => fact.type === 'DELAY_LOG')
        : focus === 'BUDGET'
          ? facts.filter((fact) => fact.type === 'BUDGET')
          : focus === 'PROGRESS'
            ? facts.filter(
                (fact) => fact.type === 'TASK' || fact.type === 'MILESTONE',
              )
            : facts;
    const selectedIds = new Set(selected.map((fact) => fact.id));
    const rows = [
      ...selected,
      ...facts.filter((fact) => !selectedIds.has(fact.id)),
    ].slice(0, 5);
    return rows.map((fact) => ({
      text: fact.text,
      area:
        fact.type === 'TASK'
          ? 'TASKS'
          : fact.type === 'MILESTONE'
            ? 'MILESTONES'
            : fact.type === 'BUDGET'
              ? 'BUDGET'
              : fact.type === 'EXPENSE'
                ? 'BUDGET'
                : fact.type === 'DELAY_LOG'
                  ? 'DELAYS'
                  : 'PROJECT',
      reason: 'Generated without AI from the recorded project data.',
      evidence: [fact.id],
    }));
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
