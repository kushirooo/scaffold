import type { FactRegistry } from '../ai/guardrails/fact-registry.js';
import { quoteTitle, sanitizeText } from '../ai/guardrails/sanitize.js';
import { workerLeak } from '../ai/guardrails/worker-leak.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import type { BudgetSummaryService } from '../budget/budget-summary.service.js';
import { toDateOnly } from '../common/date.js';
import {
  milestoneHealth,
  projectHealth,
  taskHealth,
} from '../dashboard/dashboard.rules.js';
import {
  isMilestoneComplete,
  isMilestoneOverdue,
} from '../milestones/milestone.rules.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { isTaskOverdue } from '../tasks/task.rules.js';

const topic =
  /\b(tasks?|milestones?|deadlines?|due|overdue|late|delays?|budgets?|expenses?|spend(?:ing)?|costs?|receipts?|projects?|progress|teams?|workers?|assign(?:ed|ments?)?|schedules?|status)\b/i;

// Remove identifiers even when they occur in user-written text.
export function assistantText(value: string, max: number) {
  return sanitizeText(
    value
      .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email]')
      .replace(/\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b/gi, '[id]'),
    max,
  );
}

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

export async function addProjectContext(
  db: PrismaService,
  budgets: BudgetSummaryService,
  user: AuthenticatedUser,
  question: string,
  registry: FactRegistry,
  today: string,
) {
  const manager = user.role === 'PROJECT_MANAGER';
  const scope = {
    isArchived: false,
    ...(manager
      ? { ownerId: user.id }
      : { members: { some: { userId: user.id } } }),
  };
  // Match against all authorized names before limiting the overview to ten.
  const names = await db.project.findMany({
    where: scope,
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      tasks: { where: { deletedAt: null }, select: { title: true } },
      milestones: { select: { name: true } },
    },
  });
  const tokens = words(question);
  const phrase = ' ' + tokens.join(' ') + ' ';
  const candidates = names.map((p) => ({ ...p, words: words(p.name) }));
  const full = candidates
    .filter(
      (p) => p.words.length && phrase.includes(' ' + p.words.join(' ') + ' '),
    )
    .sort((a, b) => b.name.length - a.name.length)[0];
  const byName =
    full ??
    candidates.find((p) =>
      p.words.some(
        (w) =>
          w.length >= 4 &&
          tokens.includes(w) &&
          !candidates.some(
            (other) => other.id !== p.id && other.words.includes(w),
          ),
      ),
    );
  // A question may name a task or a milestone instead of the project: the
  // full title (4 or more characters) must appear. A name match wins.
  const named = (title: string) => {
    const list = words(title);
    return (
      title.trim().length >= 4 &&
      list.length > 0 &&
      phrase.includes(' ' + list.join(' ') + ' ')
    );
  };
  const byTitle = byName
    ? []
    : names
        .filter(
          (p) =>
            p.tasks.some((t) => named(t.title)) ||
            p.milestones.some((m) => named(m.name)),
        )
        .slice(0, 3);
  const matchedIds = new Set(byName ? [byName.id] : byTitle.map((p) => p.id));
  const ids = matchedIds.size
    ? [...matchedIds]
    : topic.test(question)
      ? names.slice(0, 10).map((p) => p.id)
      : [];
  if (!ids.length) return;

  const projects = await db.project.findMany({
    where: { ...scope, id: { in: ids } },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      status: true,
      startDate: true,
      endDate: true,
      budget: manager,
      members: {
        where: manager ? {} : { userId: { in: [] } },
        select: { user: { select: { fullName: true } } },
      },
      tasks: {
        where: { deletedAt: null },
        orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          title: true,
          dueDate: true,
          status: true,
          milestoneId: true,
          assignee: { select: { fullName: true } },
        },
      },
      milestones: {
        orderBy: [{ targetDate: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, targetDate: true },
      },
      _count: { select: { delayLogs: true } },
      delayLogs: matchedIds.size
        ? {
            orderBy: { createdAt: 'desc' },
            take: 20,
            select: {
              id: true,
              category: true,
              targetId: true,
              targetType: true,
              createdAt: true,
              explanation: true,
            },
          }
        : false,
    },
  });
  const title = (s: string, max = 64) => quoteTitle(assistantText(s, max), max);
  for (const project of projects) {
    const projectId = project.id;
    const add = (
      type:
        'PROJECT' | 'TASK' | 'MILESTONE' | 'DELAY_LOG' | 'BUDGET' | 'EXPENSE',
      id: string,
      text: string,
      label: string,
    ) => {
      if (!manager && workerLeak(text, [type])) return;
      registry.add(type, text, { recordType: type, id, projectId, label });
    };
    const counts = new Map<string, { total: number; done: number }>();
    const tasks = project.tasks.map((task) => {
      if (task.milestoneId) {
        const count = counts.get(task.milestoneId) ?? { total: 0, done: 0 };
        count.total++;
        if (task.status === 'COMPLETED') count.done++;
        counts.set(task.milestoneId, count);
      }
      const due = toDateOnly(task.dueDate);
      return { ...task, due, overdue: isTaskOverdue(due, task.status, today) };
    });
    const milestones = project.milestones.map((m) => {
      const count = counts.get(m.id);
      const done = !!count && isMilestoneComplete(count.done, count.total);
      const due = toDateOnly(m.targetDate);
      return { ...m, due, done, overdue: isMilestoneOverdue(due, done, today) };
    });
    const health = projectHealth([
      ...tasks.map((t) => taskHealth(t.due, t.status, today)),
      ...milestones.map((m) => milestoneHealth(m.due, m.done, today)),
    ]);
    const name = title(project.name);
    // Citation labels carry the project name and the record's own title,
    // never the figures or the text of the fact (contract 9.3, 16.9).
    const projectLabel = assistantText(project.name, 64);
    const labelled = (kind: string, value: string) =>
      `${projectLabel} · ${kind} "${assistantText(value, 64)}"`;
    // A matched project states how many delay entries it has, so a count in
    // an answer is a number of the cited facts and not one the model counted.
    const delayCount = matchedIds.has(projectId)
      ? ` Delay entries logged: ${project._count.delayLogs}${project._count.delayLogs > 20 ? ' (the newest 20 are listed)' : ''}.`
      : '';
    const overview = `Project ${name}: ${project.status}, ${toDateOnly(project.startDate)} to ${toDateOnly(project.endDate)}.${delayCount}`;
    add(
      'PROJECT',
      projectId,
      overview +
        (manager
          ? ` Health ${health}. Members: ${project.members.map((m) => title(m.user.fullName, 46)).join(', ') || 'none'}.`
          : ''),
      projectLabel,
    );
    if (manager) {
      const figures = await budgets.figures(projectId, db, {
        budget: project.budget,
      });
      const pct = (n: typeof figures.percentUsed) =>
        n === null ? 'n/a' : n.toFixed(1) + '%';
      add(
        'BUDGET',
        projectId,
        `Budget for ${name}: total RM ${figures.total.toFixed(2)}, approved RM ${figures.approved.toFixed(2)}, pending RM ${figures.pending.toFixed(2)}, spent RM ${figures.spent.toFixed(2)}, remaining RM ${figures.remaining.toFixed(2)}. Used ${pct(figures.percentUsed)}, remaining ${pct(figures.remainingPercent)}, alert ${figures.alertLevel}.`,
        `${projectLabel} · budget`,
      );
    }
    if (!matchedIds.has(projectId)) continue;
    const milestoneNames = new Map(milestones.map((m) => [m.id, m.name]));
    const taskNames = new Map(tasks.map((t) => [t.id, t.title]));
    // The database already sorted by due date. Stable partition puts overdue tasks first.
    tasks.sort((a, b) => Number(b.overdue) - Number(a.overdue));
    for (const task of tasks.slice(0, 40)) {
      const milestone =
        task.milestoneId && milestoneNames.get(task.milestoneId);
      add(
        'TASK',
        task.id,
        `Task ${title(task.title)}: ${task.status}, due ${task.due}, overdue: ${task.overdue ? 'yes' : 'no'}, assigned to ${title(task.assignee.fullName, 45)}, milestone ${milestone ? title(milestone) : 'none'}.`,
        labelled('task', task.title),
      );
    }
    for (const m of milestones.slice(0, 20)) {
      add(
        'MILESTONE',
        m.id,
        `Milestone ${title(m.name)}: target ${m.due}, completed: ${m.done ? 'yes' : 'no'}, overdue: ${m.overdue ? 'yes' : 'no'}.`,
        labelled('milestone', m.name),
      );
    }
    for (const d of project.delayLogs) {
      const target = (d.targetType === 'TASK' ? taskNames : milestoneNames).get(
        d.targetId,
      );
      add(
        'DELAY_LOG',
        d.id,
        `Delay on ${toDateOnly(d.createdAt)}: ${d.category}, ${d.targetType} ${target ? title(target) : '(unavailable)'}. ${assistantText(d.explanation ?? '', 160)}`,
        `${projectLabel} · delay logged ${toDateOnly(d.createdAt)}`,
      );
    }
    if (manager) {
      const expenses = await db.expense.findMany({
        where: { projectId, deletedAt: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 20,
        select: {
          id: true,
          description: true,
          category: true,
          status: true,
          amount: true,
          expenseDate: true,
        },
      });
      for (const e of expenses)
        add(
          'EXPENSE',
          e.id,
          `Expense on ${toDateOnly(e.expenseDate)}: RM ${e.amount.toFixed(2)}, ${e.category}, ${e.status}, ${title(e.description, 140)}.`,
          labelled('expense', e.description),
        );
    }
  }
}
