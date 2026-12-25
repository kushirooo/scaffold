import { HttpException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { toMoney } from '../budget/budget.rules.js';
import { todayInTimeZone } from '../common/date.js';
import {
  canChangeExpense,
  isExpenseLockedDbError,
  isFutureExpenseDate,
  mapExpenseDbError,
  toStoredAmount,
} from './expense.rules.js';

describe('isFutureExpenseDate', () => {
  it('allows today and the past, rejects tomorrow', () => {
    expect(isFutureExpenseDate('2026-12-23', '2026-12-23')).toBe(false);
    expect(isFutureExpenseDate('2026-12-22', '2026-12-23')).toBe(false);
    expect(isFutureExpenseDate('2020-01-01', '2026-12-23')).toBe(false);
    expect(isFutureExpenseDate('2026-12-24', '2026-12-23')).toBe(true);
  });

  it('uses the Asia/Kuala_Lumpur day at the boundary', () => {
    // 16:30 UTC on 23 Dec is 00:30 on 24 Dec in Kuala Lumpur.
    const afterMidnight = new Date('2026-12-23T16:30:00.000Z');
    const beforeMidnight = new Date('2026-12-23T15:30:00.000Z');

    const todayKl = todayInTimeZone('Asia/Kuala_Lumpur', afterMidnight);
    expect(todayKl).toBe('2026-12-24');
    expect(isFutureExpenseDate('2026-12-24', todayKl)).toBe(false);
    expect(isFutureExpenseDate('2026-12-25', todayKl)).toBe(true);

    const earlierKl = todayInTimeZone('Asia/Kuala_Lumpur', beforeMidnight);
    expect(earlierKl).toBe('2026-12-23');
    expect(isFutureExpenseDate('2026-12-24', earlierKl)).toBe(true);
  });
});

describe('canChangeExpense', () => {
  it('allows PENDING and REJECTED, blocks APPROVED', () => {
    expect(canChangeExpense('PENDING')).toBe(true);
    expect(canChangeExpense('REJECTED')).toBe(true);
    expect(canChangeExpense('APPROVED')).toBe(false);
  });
});

describe('money', () => {
  it('stores an amount at exactly 2 places', () => {
    expect(toStoredAmount(4250).toFixed(2)).toBe('4250.00');
    expect(toStoredAmount(0.1 + 0.2 - 0.2).toFixed(2)).toBe('0.10');
    expect(toStoredAmount(999999999999.99).toFixed(2)).toBe('999999999999.99');
  });

  it('rounds a response amount half-up to 2 places (toMoney)', () => {
    expect(toMoney(new Prisma.Decimal('4250'))).toBe(4250);
    expect(toMoney(new Prisma.Decimal('512300.50'))).toBe(512300.5);
    expect(toMoney(new Prisma.Decimal('1.005'))).toBe(1.01);
    expect(toMoney(new Prisma.Decimal('1.004'))).toBe(1);
    expect(toMoney(new Prisma.Decimal('2.675'))).toBe(2.68);
  });
});

describe('trigger error mapping', () => {
  it('recognises the EXPENSE_LOCKED database error', () => {
    expect(
      isExpenseLockedDbError(
        new Error('Raw query failed. Code: `P0001`. Message: `EXPENSE_LOCKED`'),
      ),
    ).toBe(true);
    expect(isExpenseLockedDbError(new Error('connection reset'))).toBe(false);
    expect(isExpenseLockedDbError('EXPENSE_LOCKED')).toBe(false);
  });

  it('maps it to 409 EXPENSE_LOCKED', () => {
    const mapped = mapExpenseDbError(new Error('ERROR: EXPENSE_LOCKED'));
    expect(mapped).toBeInstanceOf(HttpException);
    const exception = mapped as HttpException;
    expect(exception.getStatus()).toBe(409);
    expect(exception.getResponse()).toEqual({
      code: 'EXPENSE_LOCKED',
      message: 'An approved expense cannot be changed.',
    });
  });

  it('returns any other error unchanged', () => {
    const other = new Error('connection reset');
    expect(mapExpenseDbError(other)).toBe(other);
  });
});
