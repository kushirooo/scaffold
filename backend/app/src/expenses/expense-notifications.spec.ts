import { Prisma } from '../generated/prisma/client.js';
import {
  buildDecisionNotification,
  cutText,
  formatAmount,
} from './expense-notifications.js';

const D = (value: string) => new Prisma.Decimal(value);

describe('formatAmount', () => {
  it.each([
    ['4250', '4,250.00'],
    ['0.5', '0.50'],
    ['1234567.891', '1,234,567.89'],
    ['999999999999.99', '999,999,999,999.99'],
    ['12.005', '12.01'],
  ])('formats %s as %s', (amount, text) => {
    expect(formatAmount(D(amount))).toBe(text);
  });
});

describe('cutText', () => {
  it('keeps text of 120 characters or fewer', () => {
    expect(cutText('a'.repeat(120))).toBe('a'.repeat(120));
    expect(cutText('short')).toBe('short');
  });

  it('cuts longer text to 120 characters', () => {
    expect(cutText('a'.repeat(121))).toBe('a'.repeat(120));
  });

  it('does not split an emoji', () => {
    const text = '😀'.repeat(121);
    expect(Array.from(cutText(text))).toHaveLength(120);
  });
});

describe('buildDecisionNotification', () => {
  it('builds the approved notification', () => {
    expect(
      buildDecisionNotification({
        decision: 'APPROVED',
        description: 'Cement, 200 bags',
        amount: D('4250'),
        reason: null,
      }),
    ).toEqual({
      type: 'EXPENSE_APPROVED',
      title: 'Expense approved',
      message: '"Cement, 200 bags" (RM 4,250.00) was approved.',
    });
  });

  it('builds the rejected notification with the reason', () => {
    expect(
      buildDecisionNotification({
        decision: 'REJECTED',
        description: 'Cement',
        amount: D('12.5'),
        reason: 'The receipt total does not match.',
      }),
    ).toEqual({
      type: 'EXPENSE_REJECTED',
      title: 'Expense rejected',
      message:
        '"Cement" (RM 12.50) was rejected: The receipt total does not match.',
    });
  });

  it('cuts a long description and a long reason to 120 characters each', () => {
    const approved = buildDecisionNotification({
      decision: 'APPROVED',
      description: 'd'.repeat(300),
      amount: D('1'),
      reason: null,
    });
    expect(approved.message).toBe(
      `"${'d'.repeat(120)}" (RM 1.00) was approved.`,
    );

    const rejected = buildDecisionNotification({
      decision: 'REJECTED',
      description: 'd'.repeat(300),
      amount: D('1'),
      reason: 'r'.repeat(500),
    });
    expect(rejected.message).toBe(
      `"${'d'.repeat(120)}" (RM 1.00) was rejected: ${'r'.repeat(120)}`,
    );
  });
});
