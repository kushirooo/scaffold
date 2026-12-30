import type { FactRegistry } from '../ai/guardrails/fact-registry.js';
import {
  quoteTitle,
  redactPii,
  sanitizeText,
} from '../ai/guardrails/sanitize.js';
import { workerLeak } from '../ai/guardrails/worker-leak.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { formatRm, type BudgetAlertLevel } from '../budget/budget.rules.js';
import type { BudgetSummaryService } from '../budget/budget-summary.service.js';
import { addDays, toDateOnly } from '../common/date.js';
import {
  DUE_SOON_DAYS,
  milestoneHealth,
  projectHealth,
  taskHealth,
} from '../dashboard/dashboard.rules.js';
import type { HealthStatus } from '../dashboard/dashboard.types.js';
import {
  isMilestoneComplete,
  isMilestoneOverdue,
} from '../milestones/milestone.rules.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { isTaskOverdue } from '../tasks/task.rules.js';

const topic =
  /\b(tasks?|milestones?|deadlines?|due|overdue|late|delays?|budgets?|expenses?|spend(?:ing)?|costs?|receipts?|projects?|progress|teams?|workers?|assign(?:ed|ments?)?|schedules?|status(?:es)?|health|undone|unfinished|incomplete|open|remaining|pending|completed|done|summary|overview|members?)\b/i;

const FOLLOW_UP_HINT =
  /\b(?:it|its|this|that|them|those|there|green|yellow|amber|red|how many|which|who|what about|tell me more|more details)\b/i;

const HEALTH_LABELS: Record<HealthStatus, string> = {
  GREEN: 'Green (on track)',
  YELLOW: 'Yellow (due soon)',
  RED: 'Red (overdue)',
};

const PROJECT_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Active',
  ON_HOLD: 'On Hold',
  COMPLETED: 'Completed',
};

const TASK_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
};

const ALERT_LEVEL_LABELS: Record<BudgetAlertLevel, string> = {
  NONE: 'None',
  BELOW_25: 'Below 25%',
  BELOW_10: 'Below 10%',
  EXHAUSTED: 'Exhausted',
};

// Remove identifiers even when they occur in user-written text.
export function assistantText(value: string, max: number) {
  return sanitizeText(redactPii(value), max);
}

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

interface ProjectCandidate {
  id: string;
  name: string;
  words: string[];
}

function matchProjectByName(
  candidates: readonly ProjectCandidate[],
  text: string,
): ProjectCandidate | undefined {
  const tokens = words(text);
  const phrase = ' ' + tokens.join(' ') + ' ';
  const full = candidates
    .filter(
      (p) => p.words.length && phrase.includes(' ' + p.words.join(' ') + ' '),
    )
    .sort((a, b) => b.name.length - a.name.length)[0];
  return (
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
    )
  );
}

interface TitleRow {
  projectId: string;
  title: string;
}

const letters = (text: string) => (text.match(/\p{L}/gu) ?? []).length;

/**
 * A question may name a task or a milestone instead of the project. The title
 * needs 2 or more words and 8 or more letters, so a generic title such as
 * "Roof on" never pulls a project in. It must also be unique in the caller's
 * scope, unless the question has a topic word too. One project is returned:
 * the most recently updated one. The scope (PM: owned and not archived;
 * Worker: member and not archived; live tasks only) and the first match
 * on the question both run in SQL, and the question is only a bound parameter.
 */
async function matchTitle(
  db: PrismaService,
  user: AuthenticatedUser,
  question: string,
  phrase: string,
  hasTopic: boolean,
): Promise<string | undefined> {
  const manager = user.role === 'PROJECT_MANAGER';
  const rows = await db.$queryRaw<TitleRow[]>`
    SELECT project.id AS "projectId", title.title
    FROM projects AS project
    JOIN LATERAL (
      SELECT task.title FROM tasks AS task
      WHERE task.project_id = project.id AND task.deleted_at IS NULL
      UNION ALL
      SELECT milestone.name FROM milestones AS milestone
      WHERE milestone.project_id = project.id
    ) AS title ON true
    WHERE NOT project.is_archived
      AND (
        (${manager} AND project.owner_id = ${user.id}::uuid)
        OR (NOT ${manager} AND EXISTS (
          SELECT 1 FROM project_members AS member
          WHERE member.project_id = project.id AND member.user_id = ${user.id}::uuid))
      )
      AND length(title.title) >= 8
      AND position(lower(title.title) IN lower(${question}::text)) > 0
    ORDER BY project.updated_at DESC, project.id ASC
    LIMIT 200
  `;
  // The SQL finds the candidates. Whole words and the title rules are
  // checked here, in the same way as for the project name.
  const usable = rows.filter((row) => {
    const list = words(row.title);
    return (
      list.length >= 2 &&
      letters(row.title) >= 8 &&
      phrase.includes(' ' + list.join(' ') + ' ')
    );
  });
  const owners = new Map<string, Set<string>>();
  for (const row of usable) {
    const key = words(row.title).join(' ');
    owners.set(key, (owners.get(key) ?? new Set()).add(row.projectId));
  }
  return usable.find(
    (row) => hasTopic || owners.get(words(row.title).join(' '))?.size === 1,
  )?.projectId;
}

export async function addProjectContext(
  db: PrismaService,
  budgets: BudgetSummaryService,
  user: AuthenticatedUser,
  question: string,
  registry: FactRegistry,
  today: string,
  history: readonly { role: string; text: string }[] = [],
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
    select: { id: true, name: true },
  });
  const tokens = words(question);
  const phrase = ' ' + tokens.join(' ') + ' ';
  const candidates: ProjectCandidate[] = names.map((p) => ({
    ...p,
    words: words(p.name),
  }));
  const hasTopic = topic.test(question);
  const byName = matchProjectByName(candidates, question);
  const byTitle = byName
    ? undefined
    : await matchTitle(db, user, question, phrase, hasTopic);
  let fromHistory: ProjectCandidate | undefined;
  if (
    !byName &&
    !byTitle &&
    history.length > 0 &&
    (hasTopic || FOLLOW_UP_HINT.test(question))
  ) {
    for (let i = history.length - 1; i >= 0; i -= 1) {
      const matched = matchProjectByName(candidates, history[i]!.text);
      if (matched) {
        fromHistory = matched;
        break;
      }
    }
  }
  const matchedId = byName?.id ?? byTitle ?? fromHistory?.id;
  const matchedIds = new Set(matchedId ? [matchedId] : []);
  const ids = matchedIds.size
    ? [...matchedIds]
    : hasTopic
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
          assigneeId: true,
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
  const dueSoonCutoff = addDays(today, DUE_SOON_DAYS);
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

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((t) => t.status === 'COMPLETED').length;
    const pendingTasks = tasks.filter((t) => t.status === 'PENDING').length;
    const inProgressTasks = tasks.filter(
      (t) => t.status === 'IN_PROGRESS',
    ).length;
    const undoneTasks = totalTasks - completedTasks;
    const overdueTasks = tasks.filter((t) => t.overdue).length;
    const dueSoonTasks = tasks.filter(
      (t) =>
        t.status !== 'COMPLETED' && t.due >= today && t.due <= dueSoonCutoff,
    ).length;

    const totalMilestones = milestones.length;
    const doneMilestones = milestones.filter((m) => m.done).length;
    const undoneMilestones = totalMilestones - doneMilestones;
    const overdueMilestones = milestones.filter((m) => m.overdue).length;

    const name = title(project.name);
    const shortName = quoteTitle(assistantText(project.name, 40), 40);
    // Citation labels carry the project name and the record's own title,
    // never the figures or the text of the fact (contract 9.3, 16.9).
    const projectLabel = assistantText(project.name, 64);
    const labelled = (kind: string, value: string) =>
      `${projectLabel} · ${kind} "${assistantText(value, 64)}"`;
    const statusLabel = PROJECT_STATUS_LABELS[project.status] ?? project.status;
    const healthLabel = HEALTH_LABELS[health];
    const overview = `Project ${name}: ${statusLabel}, ${toDateOnly(project.startDate)} to ${toDateOnly(project.endDate)}.`;
    const unmatchedCounts = matchedIds.has(projectId)
      ? ''
      : ` Tasks: ${undoneTasks} undone of ${totalTasks} (${overdueTasks} overdue).`;
    add(
      'PROJECT',
      projectId,
      overview +
        (manager
          ? ` Health: ${healthLabel}. Members: ${project.members.map((m) => assistantText(m.user.fullName, 46)).join(', ') || 'none'}.`
          : ` Health: ${healthLabel}.`) +
        unmatchedCounts,
      projectLabel,
    );
    // A matched project states exact code-computed counts for tasks,
    // milestones and delay entries in a fact of its own, so a count in an
    // answer cites a fact instead of relying on the model to count.
    if (matchedIds.has(projectId)) {
      const delayCount = project._count.delayLogs;
      const workerCount = manager
        ? ''
        : (() => {
            const myTasks = tasks.filter((t) => t.assigneeId === user.id);
            const myUndone = myTasks.filter(
              (t) => t.status !== 'COMPLETED',
            ).length;
            return ` Assigned to you: ${myTasks.length} (${myUndone} undone).`;
          })();
      add(
        'PROJECT',
        projectId,
        `Counts for ${shortName}: tasks ${totalTasks} total, ${undoneTasks} undone (${pendingTasks} pending, ${inProgressTasks} in progress), ${completedTasks} completed, ${overdueTasks} overdue, ${dueSoonTasks} due soon; milestones ${totalMilestones} total, ${undoneMilestones} undone, ${doneMilestones} completed, ${overdueMilestones} overdue; delay entries logged: ${delayCount}${delayCount > 20 ? ' (newest 20 listed)' : ''}.${workerCount}`,
        projectLabel,
      );
    }
    if (manager) {
      const figures = await budgets.figures(projectId, db, {
        budget: project.budget,
      });
      const pct = (n: typeof figures.percentUsed) =>
        n === null ? 'n/a' : n.toFixed(1) + '%';
      let expenseSummary = '';
      if (matchedIds.has(projectId)) {
        const grouped = await db.expense.groupBy({
          by: ['status'],
          where: { projectId, deletedAt: null },
          _count: { _all: true },
        });
        let expTotal = 0;
        let expPending = 0;
        let expApproved = 0;
        let expRejected = 0;
        for (const row of grouped) {
          const c = row._count._all;
          expTotal += c;
          if (row.status === 'PENDING') expPending = c;
          else if (row.status === 'APPROVED') expApproved = c;
          else if (row.status === 'REJECTED') expRejected = c;
        }
        expenseSummary = ` Expenses: ${expTotal} total (${expPending} pending, ${expApproved} approved, ${expRejected} rejected).`;
      }
      add(
        'BUDGET',
        projectId,
        `Budget for ${shortName}: total RM ${formatRm(figures.total)}, approved RM ${formatRm(figures.approved)}, pending RM ${formatRm(figures.pending)}, spent RM ${formatRm(figures.spent)}, remaining RM ${formatRm(figures.remaining)}. Used ${pct(figures.percentUsed)}, remaining ${pct(figures.remainingPercent)}, alert ${ALERT_LEVEL_LABELS[figures.alertLevel]}.${expenseSummary}`,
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
      const taskStatus = TASK_STATUS_LABELS[task.status] ?? task.status;
      add(
        'TASK',
        task.id,
        `Task ${title(task.title)}: ${taskStatus}, due ${task.due}, overdue: ${task.overdue ? 'yes' : 'no'}, assigned to ${assistantText(task.assignee.fullName, 45)}, milestone ${milestone ? title(milestone) : 'none'}.`,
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
          `Expense on ${toDateOnly(e.expenseDate)}: RM ${formatRm(e.amount)}, ${e.category}, ${e.status}, ${title(e.description, 140)}.`,
          labelled('expense', e.description),
        );
    }
  }
}
