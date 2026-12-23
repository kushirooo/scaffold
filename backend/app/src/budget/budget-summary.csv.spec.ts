import {
  budgetCsvRows,
  textCell,
  toBudgetCsv,
  valueCell,
} from './budget-summary.csv.js';
import type {
  BudgetExportExpense,
  BudgetSummary,
} from './budget-summary.types.js';
import { EXPENSE_CATEGORIES } from '../expenses/expense.types.js';

function summary(overrides: Partial<BudgetSummary> = {}): BudgetSummary {
  return {
    projectId: '7d1c0a52-3b8e-4f6a-9c21-5e4a8b7f1d30',
    projectName: 'Taman Melati School Block B',
    currency: 'RM',
    today: '2026-12-13',
    budget: {
      total: 850000,
      approved: 512300.5,
      pending: 40200,
      spent: 552500.5,
      remaining: 297499.5,
      percentUsed: 65,
      remainingPercent: 35,
      alertLevel: 'NONE',
    },
    progress: {
      completionPercent: 48,
      totalTasks: 25,
      completedTasks: 12,
      overdueTasks: 2,
    },
    milestones: { total: 6, completed: 2, overdue: 1, onTrack: 3 },
    timeline: {
      startDate: '2026-09-01',
      endDate: '2027-06-30',
      daysRemaining: 199,
      elapsedPercent: 34,
      isPastEndDate: false,
      healthStatus: 'RED',
    },
    byCategory: EXPENSE_CATEGORIES.map((category) => ({
      category,
      approved: category === 'MATERIALS' ? 300000 : 0,
      pending: category === 'MATERIALS' ? 20000.5 : 0,
      total: category === 'MATERIALS' ? 320000.5 : 0,
    })),
    byMonth: [
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ].map((month) => ({ month, total: month === '2026-12' ? 40200 : 0 })),
    equipment: { assignedQuantity: 4, cost: 32340, deducted: false },
    expenseCounts: { pending: 3, approved: 41, rejected: 2 },
    ...overrides,
  };
}

const EXPENSES: BudgetExportExpense[] = [
  {
    description: 'Cement, 200 bags (Grade 42.5)',
    expenseDate: '2026-12-10',
    category: 'MATERIALS',
    status: 'PENDING',
    amount: 4250,
  },
];

function lines(text: string): string[] {
  return text.slice(1).split('\r\n');
}

describe('cell guards', () => {
  it('guards a text cell that a spreadsheet could read as a formula', () => {
    expect(textCell('=SUM(A1)')).toBe(`"'=SUM(A1)"`);
    expect(textCell('+1')).toBe(`"'+1"`);
    expect(textCell('-1')).toBe(`"'-1"`);
    expect(textCell('@cmd')).toBe(`"'@cmd"`);
    expect(textCell('  =1+1')).toBe(`"'  =1+1"`);
    expect(textCell('\t=1+1')).toBe(`"'\t=1+1"`);
  });

  it('leaves ordinary text alone and doubles quotes', () => {
    expect(textCell('Cement, 200 bags')).toBe('"Cement, 200 bags"');
    expect(textCell('a-b = c')).toBe('"a-b = c"');
    expect(textCell('say "hi"')).toBe('"say ""hi"""');
    expect(textCell('')).toBe('""');
  });

  it('never guards a value cell', () => {
    expect(valueCell('-1.00')).toBe('"-1.00"');
    expect(valueCell('=1')).toBe('"=1"');
    expect(valueCell('')).toBe('""');
  });
});

describe('toBudgetCsv', () => {
  it('starts with a BOM and the header, and ends each line with CRLF', () => {
    const csv = toBudgetCsv(summary(), EXPENSES);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(lines(csv)[0]).toBe('"section","item","detail","value"');
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
  });

  it('writes the rows in contract order', () => {
    const rows = budgetCsvRows(summary(), EXPENSES);
    expect(rows.map(([section, item]) => `${section}|${item}`)).toEqual([
      'Budget|Total budget (RM)',
      'Budget|Approved (RM)',
      'Budget|Pending approval (RM)',
      'Budget|Spent: approved + pending (RM)',
      'Budget|Remaining (RM)',
      'Budget|Used (%)',
      'Budget|Remaining (%)',
      'Budget|Alert level',
      'Progress|Completion (%)',
      'Progress|Tasks',
      'Progress|Completed tasks',
      'Progress|Overdue tasks',
      'Milestones|Total',
      'Milestones|Completed',
      'Milestones|Overdue',
      'Milestones|On track',
      'Timeline|Start date',
      'Timeline|End date',
      'Timeline|Days remaining',
      'Timeline|Time elapsed (%)',
      'Timeline|Past end date',
      'Timeline|Health',
      'Category|Materials (RM)',
      'Category|Labour (RM)',
      'Category|Equipment (RM)',
      'Category|Subcontractor (RM)',
      'Category|Transport (RM)',
      'Category|Permits & fees (RM)',
      'Category|Professional services (RM)',
      'Category|Other (RM)',
      'Month|2026-07 (RM)',
      'Month|2026-08 (RM)',
      'Month|2026-09 (RM)',
      'Month|2026-10 (RM)',
      'Month|2026-11 (RM)',
      'Month|2026-12 (RM)',
      'Equipment|Equipment cost, not deducted (RM)',
      'Expense|Cement, 200 bags (Grade 42.5)',
    ]);
  });

  it('formats amounts, percentages, counts and labels', () => {
    const csv = lines(toBudgetCsv(summary(), EXPENSES));
    expect(csv).toContain('"Budget","Total budget (RM)","","850000.00"');
    expect(csv).toContain('"Budget","Approved (RM)","","512300.50"');
    expect(csv).toContain('"Budget","Used (%)","","65.0"');
    expect(csv).toContain('"Budget","Alert level","","On budget"');
    expect(csv).toContain('"Progress","Completion (%)","","48"');
    expect(csv).toContain('"Milestones","On track","","3"');
    expect(csv).toContain('"Timeline","Days remaining","","199"');
    expect(csv).toContain('"Timeline","Past end date","","No"');
    expect(csv).toContain('"Timeline","Health","","Urgent"');
    expect(csv).toContain(
      '"Category","Materials (RM)","Approved 300000.00 · Pending 20000.50","320000.50"',
    );
    expect(csv).toContain('"Month","2026-12 (RM)","","40200.00"');
    expect(csv).toContain(
      '"Equipment","Equipment cost, not deducted (RM)","4 units assigned","32340.00"',
    );
    expect(csv).toContain(
      '"Expense","Cement, 200 bags (Grade 42.5)","2026-12-10 · Materials · Pending approval","4250.00"',
    );
  });

  it('leaves the percentages empty for a zero budget', () => {
    const csv = lines(
      toBudgetCsv(
        summary({
          budget: {
            total: 0,
            approved: 0,
            pending: 0,
            spent: 0,
            remaining: 0,
            percentUsed: null,
            remainingPercent: null,
            alertLevel: 'NONE',
          },
        }),
        [],
      ),
    );
    expect(csv).toContain('"Budget","Used (%)","",""');
    expect(csv).toContain('"Budget","Remaining (%)","",""');
    expect(csv.at(-2)).toBe(
      '"Equipment","Equipment cost, not deducted (RM)","4 units assigned","32340.00"',
    );
  });

  it('writes a negative remaining as an unguarded number', () => {
    const base = summary();
    const csv = lines(
      toBudgetCsv(
        summary({
          budget: {
            ...base.budget,
            remaining: -1,
            remainingPercent: -0.5,
            alertLevel: 'EXHAUSTED',
          },
        }),
        [],
      ),
    );
    expect(csv).toContain('"Budget","Remaining (RM)","","-1.00"');
    expect(csv).toContain('"Budget","Remaining (%)","","-0.5"');
    expect(csv).toContain('"Budget","Alert level","","Budget used up"');
  });

  it('guards the item and detail of an expense row, not its value', () => {
    const csv = lines(
      toBudgetCsv(summary(), [
        {
          description: '=SUM(A1)',
          expenseDate: '2026-12-10',
          category: 'OTHER',
          status: 'REJECTED',
          amount: 12.5,
        },
        {
          description: 'He said "ok"',
          expenseDate: '2026-12-09',
          category: 'PERMITS_FEES',
          status: 'APPROVED',
          amount: 1,
        },
      ]),
    );
    expect(csv).toContain(
      `"Expense","'=SUM(A1)","2026-12-10 · Other · Rejected","12.50"`,
    );
    expect(csv).toContain(
      '"Expense","He said ""ok""","2026-12-09 · Permits & fees · Approved","1.00"',
    );
  });

  it('lists expense rows last, in the order given', () => {
    const csv = lines(
      toBudgetCsv(summary(), [
        { ...EXPENSES[0], description: 'First' },
        { ...EXPENSES[0], description: 'Second' },
      ]),
    ).filter((line) => line.startsWith('"Expense"'));
    expect(csv[0]).toContain('"First"');
    expect(csv[1]).toContain('"Second"');
  });
});
