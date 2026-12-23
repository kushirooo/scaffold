import { Prisma } from '../generated/prisma/client.js';
import { alertTransition, budgetAlertMessage } from './budget-alert.rules.js';
import { BUDGET_ALERT_LEVELS, type BudgetAlertLevel } from './budget.rules.js';

const D = (value: string) => new Prisma.Decimal(value);

describe('alertTransition', () => {
  const expected: Record<BudgetAlertLevel, Record<BudgetAlertLevel, string>> = {
    NONE: {
      NONE: 'unchanged',
      BELOW_25: 'raised',
      BELOW_10: 'raised',
      EXHAUSTED: 'raised',
    },
    BELOW_25: {
      NONE: 'lowered',
      BELOW_25: 'unchanged',
      BELOW_10: 'raised',
      EXHAUSTED: 'raised',
    },
    BELOW_10: {
      NONE: 'lowered',
      BELOW_25: 'lowered',
      BELOW_10: 'unchanged',
      EXHAUSTED: 'raised',
    },
    EXHAUSTED: {
      NONE: 'lowered',
      BELOW_25: 'lowered',
      BELOW_10: 'lowered',
      EXHAUSTED: 'unchanged',
    },
  };

  it.each(
    BUDGET_ALERT_LEVELS.flatMap((stored) =>
      BUDGET_ALERT_LEVELS.map((next) => [stored, next] as const),
    ),
  )('from %s to %s', (stored, next) => {
    expect(alertTransition(stored, next)).toBe(expected[stored][next]);
  });
});

describe('budgetAlertMessage', () => {
  const project = 'Taman Melati School Block B';

  it('words BELOW_25', () => {
    expect(
      budgetAlertMessage('BELOW_25', {
        projectName: project,
        remaining: D('24000'),
        budget: D('100000'),
      }),
    ).toBe(
      'Taman Melati School Block B: less than 25% of the budget is left (RM 24,000.00 of RM 100,000.00).',
    );
  });

  it('words BELOW_10', () => {
    expect(
      budgetAlertMessage('BELOW_10', {
        projectName: project,
        remaining: D('9999.99'),
        budget: D('100000'),
      }),
    ).toBe(
      'Taman Melati School Block B: less than 10% of the budget is left (RM 9,999.99 of RM 100,000.00).',
    );
  });

  it('words EXHAUSTED, with zero and a negative remaining', () => {
    expect(
      budgetAlertMessage('EXHAUSTED', {
        projectName: project,
        remaining: D('0'),
        budget: D('850000'),
      }),
    ).toBe(
      'Taman Melati School Block B: the budget is used up (RM 0.00 left of RM 850,000.00).',
    );
    expect(
      budgetAlertMessage('EXHAUSTED', {
        projectName: project,
        remaining: D('-1000'),
        budget: D('850000'),
      }),
    ).toBe(
      'Taman Melati School Block B: the budget is used up (RM -1,000.00 left of RM 850,000.00).',
    );
  });
});
