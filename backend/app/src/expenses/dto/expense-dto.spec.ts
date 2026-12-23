import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { buildErrorBody } from '../../common/error-body.js';
import { ApprovalsQueryDto } from './approvals-query.dto.js';
import { ApproveExpenseDto } from './approve-expense.dto.js';
import { CreateExpenseDto } from './create-expense.dto.js';
import { ListExpensesQueryDto } from './list-expenses-query.dto.js';
import { RejectExpenseDto } from './reject-expense.dto.js';
import { UpdateExpenseDto } from './update-expense.dto.js';

const VALID = {
  description: 'Cement, 200 bags',
  amount: 4250,
  expenseDate: '2026-12-10',
  category: 'MATERIALS',
};

/** The first error body for `payload`, as the API would return it. */
async function firstError<T extends object>(
  type: new () => T,
  payload: Record<string, unknown>,
): Promise<{ message: string | string[]; code: string } | null> {
  const instance = plainToInstance(type, payload);
  const errors = await validate(instance, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length === 0) {
    return null;
  }
  const messages = errors.flatMap((error) =>
    Object.values(error.constraints ?? {}),
  );
  const body = buildErrorBody(new BadRequestException(messages), {
    flatten: true,
  });
  return { message: body.message, code: body.code };
}

const AMOUNT = {
  message: 'Enter an amount greater than 0 with no more than 2 decimal places.',
  code: 'INVALID_AMOUNT',
};
const DATE = {
  message: 'Enter a valid expense date.',
  code: 'INVALID_EXPENSE_DATE',
};
const CATEGORY = {
  message: 'Select a valid expense category.',
  code: 'INVALID_EXPENSE_CATEGORY',
};
const DESCRIPTION = {
  message: 'Enter a description of up to 300 characters.',
  code: 'VALIDATION_FAILED',
};

describe('CreateExpenseDto', () => {
  it('accepts a valid body and trims strings', async () => {
    const instance = plainToInstance(CreateExpenseDto, {
      ...VALID,
      description: '  Cement  ',
      category: ' MATERIALS ',
    });
    expect(await validate(instance)).toHaveLength(0);
    expect(instance.description).toBe('Cement');
    expect(instance.category).toBe('MATERIALS');
  });

  it.each([
    ['zero', 0],
    ['three decimals', 0.001],
    ['negative', -5],
    ['a string', '12'],
    ['missing', undefined],
    ['above the maximum', 1_000_000_000_000],
    ['in exponent notation (1e-7)', 1e-7],
    ['in exponent notation (5e-8)', 5e-8],
    ['1e12', 1e12],
    ['not finite (NaN)', Number.NaN],
    ['not finite (Infinity)', Number.POSITIVE_INFINITY],
    ['float noise', 0.1 + 0.2],
  ])('maps an amount that is %s to INVALID_AMOUNT', async (_name, amount) => {
    expect(await firstError(CreateExpenseDto, { ...VALID, amount })).toEqual(
      AMOUNT,
    );
  });

  it('accepts the smallest and largest amounts', async () => {
    expect(
      await firstError(CreateExpenseDto, { ...VALID, amount: 0.01 }),
    ).toBeNull();
    expect(
      await firstError(CreateExpenseDto, {
        ...VALID,
        amount: 999999999999.99,
      }),
    ).toBeNull();
  });

  it('accepts 1900-01-01 as the earliest date', async () => {
    expect(
      await firstError(CreateExpenseDto, {
        ...VALID,
        expenseDate: '1900-01-01',
      }),
    ).toBeNull();
  });

  it.each([
    ['malformed', '10/12/2026'],
    ['not a calendar day', '2026-02-30'],
    ['missing', undefined],
    ['a number', 20261210],
    ['year 0', '0000-01-01'],
    ['before 1900', '1899-12-31'],
  ])(
    'maps a date that is %s to INVALID_EXPENSE_DATE',
    async (_n, expenseDate) => {
      expect(
        await firstError(CreateExpenseDto, { ...VALID, expenseDate }),
      ).toEqual(DATE);
    },
  );

  it('maps a bad category to INVALID_EXPENSE_CATEGORY', async () => {
    expect(
      await firstError(CreateExpenseDto, { ...VALID, category: 'FOOD' }),
    ).toEqual(CATEGORY);
    expect(
      await firstError(CreateExpenseDto, { ...VALID, category: undefined }),
    ).toEqual(CATEGORY);
  });

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['301 characters', 'a'.repeat(301)],
    ['missing', undefined],
    ['a number', 5],
  ])(
    'maps a description that is %s to VALIDATION_FAILED',
    async (_n, description) => {
      expect(
        await firstError(CreateExpenseDto, { ...VALID, description }),
      ).toEqual(DESCRIPTION);
    },
  );

  it('accepts a 300 character description', async () => {
    expect(
      await firstError(CreateExpenseDto, {
        ...VALID,
        description: 'a'.repeat(300),
      }),
    ).toBeNull();
  });
});

describe('UpdateExpenseDto', () => {
  it('accepts an empty body (the service rejects it)', async () => {
    expect(await firstError(UpdateExpenseDto, {})).toBeNull();
  });

  it('accepts one valid field', async () => {
    expect(await firstError(UpdateExpenseDto, { amount: 10 })).toBeNull();
  });

  it('applies the create rules to each field', async () => {
    expect(await firstError(UpdateExpenseDto, { amount: 0 })).toEqual(AMOUNT);
    expect(await firstError(UpdateExpenseDto, { amount: 1e-7 })).toEqual(
      AMOUNT,
    );
    expect(await firstError(UpdateExpenseDto, { amount: 5e-8 })).toEqual(
      AMOUNT,
    );
    expect(await firstError(UpdateExpenseDto, { amount: 1e12 })).toEqual(
      AMOUNT,
    );
    expect(
      await firstError(UpdateExpenseDto, { amount: 999999999999.99 }),
    ).toBeNull();
    expect(await firstError(UpdateExpenseDto, { amount: 0.01 })).toBeNull();
    expect(
      await firstError(UpdateExpenseDto, { expenseDate: '0000-01-01' }),
    ).toEqual(DATE);
    expect(await firstError(UpdateExpenseDto, { expenseDate: 'x' })).toEqual(
      DATE,
    );
    expect(await firstError(UpdateExpenseDto, { category: 'X' })).toEqual(
      CATEGORY,
    );
    expect(await firstError(UpdateExpenseDto, { description: '' })).toEqual(
      DESCRIPTION,
    );
  });

  it('treats null as invalid, not as absent', async () => {
    expect(await firstError(UpdateExpenseDto, { amount: null })).toEqual(
      AMOUNT,
    );
    expect(await firstError(UpdateExpenseDto, { description: null })).toEqual(
      DESCRIPTION,
    );
  });
});

describe('ListExpensesQueryDto', () => {
  it('accepts no filters and valid filters', async () => {
    expect(await firstError(ListExpensesQueryDto, {})).toBeNull();
    expect(
      await firstError(ListExpensesQueryDto, {
        status: 'PENDING',
        category: 'OTHER',
        order: 'asc',
      }),
    ).toBeNull();
  });

  it('maps each bad filter to its code', async () => {
    expect(await firstError(ListExpensesQueryDto, { status: 'DONE' })).toEqual({
      message: 'Select a valid status.',
      code: 'INVALID_STATUS',
    });
    expect(await firstError(ListExpensesQueryDto, { category: 'X' })).toEqual(
      CATEGORY,
    );
    expect(await firstError(ListExpensesQueryDto, { order: 'up' })).toEqual({
      message: 'Select a valid sort order.',
      code: 'VALIDATION_FAILED',
    });
  });
});

const STAMP = {
  message: 'Send the updatedAt value you last saw.',
  code: 'VALIDATION_FAILED',
};
const REASON_REQUIRED = {
  message: 'Enter a reason for rejecting this expense.',
  code: 'REJECTION_REASON_REQUIRED',
};
const UPDATED_AT = '2026-12-10T03:20:02.481Z';

describe('ApproveExpenseDto', () => {
  it('accepts a full ISO 8601 timestamp', async () => {
    expect(
      await firstError(ApproveExpenseDto, { expectedUpdatedAt: UPDATED_AT }),
    ).toBeNull();
    expect(
      await firstError(ApproveExpenseDto, {
        expectedUpdatedAt: '2026-12-10T11:20:02.481+08:00',
      }),
    ).toBeNull();
  });

  it.each([
    [undefined],
    [null],
    [''],
    ['2026-12-10'],
    ['not a date'],
    ['2026-13-40T03:20:02.481Z'],
    [1765336802481],
  ])(
    'rejects %s as VALIDATION_FAILED, not a registered code',
    async (value) => {
      expect(
        await firstError(ApproveExpenseDto, { expectedUpdatedAt: value }),
      ).toEqual(STAMP);
    },
  );
});

describe('RejectExpenseDto', () => {
  const base = { expectedUpdatedAt: UPDATED_AT };

  it('accepts a reason of 1 to 500 characters and trims it', async () => {
    expect(
      await firstError(RejectExpenseDto, { ...base, reason: '  Wrong total ' }),
    ).toBeNull();
    expect(
      await firstError(RejectExpenseDto, { ...base, reason: 'r'.repeat(500) }),
    ).toBeNull();
    const instance = plainToInstance(RejectExpenseDto, {
      ...base,
      reason: '  Wrong total ',
    });
    expect(instance.reason).toBe('Wrong total');
  });

  it.each([[undefined], [null], [''], ['   '], [42]])(
    'maps a missing, blank or non-text reason (%s) to REJECTION_REASON_REQUIRED',
    async (reason) => {
      expect(await firstError(RejectExpenseDto, { ...base, reason })).toEqual(
        REASON_REQUIRED,
      );
    },
  );

  it('gives VALIDATION_FAILED for a reason over 500 characters', async () => {
    expect(
      await firstError(RejectExpenseDto, { ...base, reason: 'r'.repeat(501) }),
    ).toEqual({
      message: 'The reason must be 500 characters or fewer.',
      code: 'VALIDATION_FAILED',
    });
  });

  it('still checks expectedUpdatedAt', async () => {
    expect(
      await firstError(RejectExpenseDto, {
        expectedUpdatedAt: 'x',
        reason: 'ok',
      }),
    ).toEqual(STAMP);
  });
});

describe('ApprovalsQueryDto', () => {
  it('accepts no filters and valid filters', async () => {
    expect(await firstError(ApprovalsQueryDto, {})).toBeNull();
    expect(
      await firstError(ApprovalsQueryDto, {
        status: 'REJECTED',
        projectId: '7d1c0a52-3b8e-4f6a-9c21-5e4a8b7f1d30',
      }),
    ).toBeNull();
  });

  it('maps a bad status and a bad projectId to their codes', async () => {
    expect(await firstError(ApprovalsQueryDto, { status: 'DONE' })).toEqual({
      message: 'Select a valid status.',
      code: 'INVALID_STATUS',
    });
    expect(await firstError(ApprovalsQueryDto, { projectId: 'abc' })).toEqual({
      message: 'The identifier is not valid.',
      code: 'INVALID_ID',
    });
  });
});
