import {
  ALERT_LEVEL_LABELS,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_STATUS_LABELS,
  HEALTH_LABELS,
} from './budget.labels.js';
import type {
  BudgetExportExpense,
  BudgetSummary,
} from './budget-summary.types.js';

/** Contract 11.2. Columns of the export. */
export const BUDGET_CSV_HEADER = [
  'section',
  'item',
  'detail',
  'value',
] as const;

const FORMULA_START = /^[\t\r ]*[=+\-@]/;

function quote(text: string): string {
  return `"${text.replaceAll('"', '""')}"`;
}

/**
 * A text cell (`item`, `detail`): a leading `'` when a spreadsheet could read
 * it as a formula (Sprint 2 11.4).
 */
export function textCell(text: string): string {
  return quote(FORMULA_START.test(text) ? `'${text}` : text);
}

/** A value cell is quoted but never guarded, so `-1.00` stays a number. */
export function valueCell(text: string): string {
  return quote(text);
}

/** Amounts: 2 decimals, no thousands separator, no currency symbol. */
function money(amount: number): string {
  return amount.toFixed(2);
}

/** Percentages: 1 decimal, or empty when there is none. */
function percent(value: number | null): string {
  return value === null ? '' : value.toFixed(1);
}

type Row = readonly [
  section: string,
  item: string,
  detail: string,
  value: string,
];

/** The rows of the export, in contract order. */
export function budgetCsvRows(
  summary: BudgetSummary,
  expenses: readonly BudgetExportExpense[],
): Row[] {
  const { budget, progress, milestones, timeline } = summary;
  const rows: Row[] = [
    ['Budget', 'Total budget (RM)', '', money(budget.total)],
    ['Budget', 'Approved (RM)', '', money(budget.approved)],
    ['Budget', 'Pending approval (RM)', '', money(budget.pending)],
    ['Budget', 'Spent: approved + pending (RM)', '', money(budget.spent)],
    ['Budget', 'Remaining (RM)', '', money(budget.remaining)],
    ['Budget', 'Used (%)', '', percent(budget.percentUsed)],
    ['Budget', 'Remaining (%)', '', percent(budget.remainingPercent)],
    ['Budget', 'Alert level', '', ALERT_LEVEL_LABELS[budget.alertLevel]],

    ['Progress', 'Completion (%)', '', String(progress.completionPercent)],
    ['Progress', 'Tasks', '', String(progress.totalTasks)],
    ['Progress', 'Completed tasks', '', String(progress.completedTasks)],
    ['Progress', 'Overdue tasks', '', String(progress.overdueTasks)],

    ['Milestones', 'Total', '', String(milestones.total)],
    ['Milestones', 'Completed', '', String(milestones.completed)],
    ['Milestones', 'Overdue', '', String(milestones.overdue)],
    ['Milestones', 'On track', '', String(milestones.onTrack)],

    ['Timeline', 'Start date', '', timeline.startDate],
    ['Timeline', 'End date', '', timeline.endDate],
    ['Timeline', 'Days remaining', '', String(timeline.daysRemaining)],
    ['Timeline', 'Time elapsed (%)', '', String(timeline.elapsedPercent)],
    ['Timeline', 'Past end date', '', timeline.isPastEndDate ? 'Yes' : 'No'],
    ['Timeline', 'Health', '', HEALTH_LABELS[timeline.healthStatus]],
  ];

  for (const entry of summary.byCategory) {
    rows.push([
      'Category',
      `${EXPENSE_CATEGORY_LABELS[entry.category]} (RM)`,
      `Approved ${money(entry.approved)} · Pending ${money(entry.pending)}`,
      money(entry.total),
    ]);
  }
  for (const entry of summary.byMonth) {
    rows.push(['Month', `${entry.month} (RM)`, '', money(entry.total)]);
  }
  rows.push([
    'Equipment',
    'Equipment cost, not deducted (RM)',
    `${summary.equipment.assignedQuantity} units assigned`,
    money(summary.equipment.cost),
  ]);
  for (const expense of expenses) {
    rows.push([
      'Expense',
      expense.description,
      `${expense.expenseDate} · ${EXPENSE_CATEGORY_LABELS[expense.category]} · ${EXPENSE_STATUS_LABELS[expense.status]}`,
      money(expense.amount),
    ]);
  }
  return rows;
}

/** UTF-8 BOM, CRLF line ends, every cell quoted (contract 11.2). */
export function toBudgetCsv(
  summary: BudgetSummary,
  expenses: readonly BudgetExportExpense[],
): string {
  const lines = [
    BUDGET_CSV_HEADER.map(quote).join(','),
    ...budgetCsvRows(summary, expenses).map(([section, item, detail, value]) =>
      [quote(section), textCell(item), textCell(detail), valueCell(value)].join(
        ',',
      ),
    ),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
