import { FactRegistry, type FactType } from '../ai/guardrails/fact-registry.js';
import { RULES_BULLET_REASON } from '../ai/guardrails/ai-texts.js';
import { cutToSentence } from '../ai/guardrails/text-limits.js';
import { alertLevelRank, type BudgetFigures } from '../budget/budget.rules.js';
import { toDateOnly } from '../common/date.js';
import type {
  Expense,
  Milestone,
  Project,
  ProjectDelayLog,
  Task,
} from '../generated/prisma/client.js';
import {
  isMilestoneComplete,
  isMilestoneOverdue,
} from '../milestones/milestone.rules.js';
import { isTaskOverdue } from '../tasks/task.rules.js';
import type {
  SummaryAreaValue,
  SummaryBullet,
  SummaryFocusValue,
} from './summary.types.js';

export type Snapshot = {
  budget: number;
  alertLevel: BudgetFigures['alertLevel'];
  status: string;
  endDate: string;
  overdueTaskIds: string[];
  milestones: {
    id: string;
    targetDate: string;
    isCompleted: boolean;
    isOverdue: boolean;
  }[];
};

type Activity = {
  project: Pick<Project, 'updatedAt' | 'status' | 'endDate'>;
  tasks: Pick<
    Task,
    | 'id'
    | 'title'
    | 'dueDate'
    | 'status'
    | 'createdAt'
    | 'completedAt'
    | 'deletedAt'
  >[];
  milestones: (Pick<
    Milestone,
    'id' | 'name' | 'targetDate' | 'createdAt' | 'updatedAt'
  > & { tasks: Pick<Task, 'status' | 'completedAt'>[] })[];
  expenses: Pick<
    Expense,
    | 'description'
    | 'amount'
    | 'status'
    | 'createdAt'
    | 'deletedAt'
    | 'decidedAt'
  >[];
  delays: Pick<ProjectDelayLog, 'category' | 'explanation'>[];
  budget: BudgetFigures;
  previous: Snapshot | null;
  legacyBudget?: number;
  start: Date;
  end: Date;
  startDay: string;
  today: string;
};

const types: Record<SummaryAreaValue, FactType> = {
  PROJECT: 'PROJECT',
  TASKS: 'TASK',
  MILESTONES: 'MILESTONE',
  BUDGET: 'BUDGET',
  DELAYS: 'DELAY_LOG',
};

export function supportsArea(area: SummaryAreaValue, type: FactType) {
  return types[area] === type || (area === 'BUDGET' && type === 'EXPENSE');
}

export function collectChanges(input: Activity) {
  const {
    project,
    tasks,
    milestones,
    expenses,
    delays,
    budget,
    previous,
    today,
    startDay,
  } = input;
  const recent = (at: Date | null) =>
    !!at && at > input.start && at <= input.end;
  const created = tasks.filter((t) => recent(t.createdAt));
  const completed = tasks.filter((t) => recent(t.completedAt));
  const deleted = tasks.filter((t) => recent(t.deletedAt));
  const overdue = tasks.filter(
    (t) =>
      !t.deletedAt && isTaskOverdue(toDateOnly(t.dueDate), t.status, today),
  );
  const oldOverdue = new Set(previous?.overdueTaskIds);
  const newlyLate = overdue.filter((t) =>
    previous
      ? !oldOverdue.has(t.id)
      : toDateOnly(t.dueDate) >= startDay || recent(t.createdAt),
  );
  const priorMilestones = new Map(previous?.milestones.map((m) => [m.id, m]));
  const changes: string[] = [];
  let eventReason: string | null = null;
  let lateMilestones = 0;
  const states = milestones.map((m) => {
    const old = priorMilestones.get(m.id);
    const targetDate = toDateOnly(m.targetDate);
    const isCompleted = isMilestoneComplete(
      m.tasks.filter((t) => t.status === 'COMPLETED').length,
      m.tasks.length,
    );
    const isOverdue = isMilestoneOverdue(targetDate, isCompleted, today);
    if (isOverdue) lateMilestones++;
    const becameComplete =
      isCompleted &&
      (old
        ? !old.isCompleted
        : m.tasks.some((t) => recent(t.completedAt)) || recent(m.createdAt));
    const becameLate =
      isOverdue &&
      (old ? !old.isOverdue : targetDate >= startDay || recent(m.createdAt));
    const label = 'Milestone "' + m.name + '"';
    if (becameComplete || becameLate) {
      const reason =
        label + (becameComplete ? ' was completed.' : ' became overdue.');
      eventReason ??= reason;
      changes.push(reason);
    } else if (recent(m.createdAt))
      changes.push(label + ' was created, due ' + targetDate + '.');
    else if (old && old.targetDate !== targetDate)
      changes.push(
        label + ' moved from ' + old.targetDate + ' to ' + targetDate + '.',
      );
    else if (
      recent(m.updatedAt) ||
      (old && (old.isCompleted !== isCompleted || old.isOverdue !== isOverdue))
    )
      changes.push(label + ' was updated, due ' + targetDate + '.');
    return { id: m.id, targetDate, isCompleted, isOverdue };
  });
  const snapshot: Snapshot = {
    budget: budget.total.toNumber(),
    alertLevel: budget.alertLevel,
    status: project.status,
    endDate: toDateOnly(project.endDate),
    overdueTaskIds: overdue.map((t) => t.id),
    milestones: states.slice(0, 100),
  };
  const statusChanged = previous && previous.status !== project.status;
  const alertChanged = previous && previous.alertLevel !== budget.alertLevel;
  const previousBudget = previous?.budget ?? input.legacyBudget;
  const budgetChanged =
    previousBudget !== undefined && previousBudget !== snapshot.budget;
  if (
    alertChanged &&
    alertLevelRank(budget.alertLevel) > alertLevelRank(previous.alertLevel)
  )
    eventReason ??= 'Budget alert increased to ' + budget.alertLevel + '.';
  if (delays.length) eventReason ??= 'A project delay was logged.';
  if (statusChanged)
    eventReason ??= 'Project status changed to ' + project.status + '.';
  if (newlyLate.length >= 3)
    eventReason ??= newlyLate.length + ' tasks became overdue.';

  const registry = new FactRegistry();
  const changed = new Set<SummaryAreaValue>();
  const rows: SummaryBullet[] = [];
  const add = (area: SummaryAreaValue, text: string, hasChanges: boolean) => {
    if (hasChanges) changed.add(area);
    const id = registry.add(types[area], text);
    rows.push({
      area,
      text: cutToSentence(registry.get(id)!.text, 200),
      reason: RULES_BULLET_REASON,
      evidence: [id],
    });
  };
  const taskChanges =
    created.length + completed.length + deleted.length + newlyLate.length;
  add(
    'TASKS',
    `Tasks: ${created.length} new, ${completed.length} completed, ${deleted.length} deleted, ${newlyLate.length} newly overdue. ${overdue.length} currently overdue.`,
    taskChanges > 0,
  );
  add(
    'MILESTONES',
    `${lateMilestones} overdue milestones. ${changes.length} milestone changes. ${changes[0] ?? ''}`,
    changes.length > 0,
  );

  const spending = [
    ['recorded', expenses.filter((e) => recent(e.createdAt))],
    [
      'approved',
      expenses.filter((e) => recent(e.decidedAt) && e.status === 'APPROVED'),
    ],
    [
      'rejected',
      expenses.filter((e) => recent(e.decidedAt) && e.status === 'REJECTED'),
    ],
    ['deleted', expenses.filter((e) => recent(e.deletedAt))],
  ] as const;
  const amounts = new Map<string, string>();
  for (const [kind, items] of spending) {
    if (!items.length) continue;
    const total = items.map((e) => e.amount).reduce((a, b) => a.plus(b));
    amounts.set(kind, `${items.length} ${kind} (RM ${total.toFixed(2)})`);
  }
  const limit = budgetChanged
    ? `Budget changed from RM ${previousBudget.toFixed(2)} to RM ${budget.total.toFixed(2)}.`
    : `Budget RM ${budget.total.toFixed(2)}.`;
  add(
    'BUDGET',
    `${limit} Remaining RM ${budget.remaining.toFixed(2)}. Alert: ${budget.alertLevel}.` +
      (amounts.size
        ? ' Expenses: ' + [...amounts.values()].join(', ') + '.'
        : ''),
    // The first summary can show the current budget without claiming a delta.
    !!(
      budgetChanged ||
      alertChanged ||
      amounts.size ||
      (previousBudget === undefined && recent(project.updatedAt))
    ),
  );
  const categories = new Map<string, number>();
  for (const delay of delays)
    categories.set(delay.category, (categories.get(delay.category) ?? 0) + 1);
  add(
    'DELAYS',
    `${delays.length} delays logged` +
      (delays.length
        ? ' — ' +
          [...categories]
            .map(
              ([key, n]) =>
                key.replaceAll('_', ' ').toLowerCase() + ' (' + n + ')',
            )
            .join(', ')
        : '') +
      '.',
    delays.length > 0,
  );
  const endChanged = previous && previous.endDate !== snapshot.endDate;
  add(
    'PROJECT',
    `Project status: ${statusChanged ? previous.status + ' to ' : ''}${project.status}. End date: ${endChanged ? previous.endDate + ' to ' : ''}${snapshot.endDate}.`,
    !!(statusChanged || endChanged),
  );

  // Keep the totals and all coverage bullets even when the model's input is capped.
  const details = (type: FactType, items: string[]) =>
    items.slice(0, 10).forEach((text) => registry.add(type, text));
  details('MILESTONE', changes);
  for (const [kind, items] of [
    ['created', created],
    ['completed', completed],
    ['deleted', deleted],
    ['newly overdue', newlyLate],
  ] as const)
    details(
      'TASK',
      items.map(
        (t) => `Task ${kind}: "${t.title}", due ${toDateOnly(t.dueDate)}.`,
      ),
    );
  registry.add(
    'BUDGET',
    `Approved RM ${budget.approved.toFixed(2)}, pending RM ${budget.pending.toFixed(2)}, spent RM ${budget.spent.toFixed(2)}.`,
  );
  for (const [kind, items] of spending) {
    if (items.length) registry.add('EXPENSE', amounts.get(kind)!);
    details(
      'EXPENSE',
      items.map(
        (e) =>
          `Expense ${kind}: RM ${e.amount.toFixed(2)} for ${e.description}.`,
      ),
    );
  }
  details(
    'DELAY_LOG',
    delays.map((d) => d.category + ' ' + (d.explanation ?? '')),
  );
  registry.fitToBudget(22000, (fact) =>
    rows.some((r) => r.evidence.includes(fact.id)) ? 2 : 1,
  );

  const risks: SummaryAreaValue[] = [];
  if (budget.alertLevel !== 'NONE') risks.push('BUDGET');
  if (lateMilestones) risks.push('MILESTONES');
  if (overdue.length) risks.push('TASKS');
  if (delays.length) risks.push('DELAYS');
  if (project.status === 'ON_HOLD') risks.push('PROJECT');
  return { snapshot, registry, rows, changed, risks, eventReason };
}

// Reserve a slot per changed area before filling spare slots with model details.
export function selectBullets(
  activity: ReturnType<typeof collectChanges>,
  focus: SummaryFocusValue,
  ai: SummaryBullet[] = [],
) {
  const { rows, changed, risks } = activity;
  const priorities: Record<SummaryFocusValue, SummaryAreaValue[]> = {
    GENERAL: [],
    RISKS: risks,
    DELAYS: ['DELAYS'],
    BUDGET: ['BUDGET'],
    PROGRESS: ['TASKS', 'MILESTONES'],
  };
  const areas = new Set([...priorities[focus], ...changed]);
  const result: SummaryBullet[] = [];
  const remaining = [...ai];
  for (const area of areas) {
    const index = remaining.findIndex((b) => b.area === area);
    const fallback = rows.find((r) => r.area === area)!;
    if (focus === 'RISKS' && risks.includes(area) && index < 0) {
      result.push({
        ...fallback,
        text: cutToSentence('Risk: ' + fallback.text, 200),
      });
    } else result.push(index < 0 ? fallback : remaining.splice(index, 1)[0]!);
  }
  if (focus === 'RISKS' && !risks.length && result.length < 5) {
    result.unshift({
      area: 'PROJECT',
      text: 'No overdue tasks, overdue milestones, new delays or active budget alerts were found.',
      reason: RULES_BULLET_REASON,
      evidence: rows.flatMap((row) => row.evidence),
    });
  }
  for (const bullet of remaining) {
    if (result.length >= 5) break;
    if (!result.some((b) => b.text === bullet.text)) result.push(bullet);
  }
  for (const row of rows) {
    if (result.length >= 3) break;
    if (!result.some((b) => b.area === row.area)) result.push(row);
  }
  return result;
}
