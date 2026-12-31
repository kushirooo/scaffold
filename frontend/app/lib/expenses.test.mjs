import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRM,
  formatFileSize,
  getTodayISO,
  isConflictError,
  expenseValuesUnchanged,
  planExpenseSave,
  expenseFeedbackReducer,
  INITIAL_EXPENSE_FEEDBACK,
  canEditExpense,
  validateExpenseForm,
  validateReceiptFile,
  validateRejectionReason,
  MAX_RECEIPT_SIZE_BYTES,
} from './expenses.ts';

test('formatRM formats numbers with RM prefix and 2 decimals', () => {
  assert.equal(formatRM(4250), 'RM 4,250.00');
  assert.equal(formatRM(512300.5), 'RM 512,300.50');
  assert.equal(formatRM(0), 'RM 0.00');
});

test('formatFileSize formats bytes, KB, and MB', () => {
  assert.equal(formatFileSize(500), '500 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(1024 * 1024 * 2), '2.00 MB');
});

test('canEditExpense blocks APPROVED and locked expenses', () => {
  assert.equal(canEditExpense({ status: 'PENDING', isLocked: false }), true);
  assert.equal(canEditExpense({ status: 'REJECTED', isLocked: false }), true);
  assert.equal(canEditExpense({ status: 'APPROVED', isLocked: true }), false);
  assert.equal(canEditExpense({ status: 'PENDING', isLocked: true }), false);
});

test('validateExpenseForm accepts valid input', () => {
  const errors = validateExpenseForm(
    {
      description: 'Cement, 200 bags',
      amount: '4250.50',
      expenseDate: '2026-12-10',
      category: 'MATERIALS',
    },
    '2026-12-20',
  );
  assert.deepEqual(errors, {});
});

test('validateExpenseForm rejects invalid fields', () => {
  const errors = validateExpenseForm(
    {
      description: '   ',
      amount: '10.123',
      expenseDate: '2026-12-25',
      category: 'INVALID',
    },
    '2026-12-20',
  );
  assert.ok(errors.description);
  assert.ok(errors.amount);
  assert.ok(errors.expenseDate);
  assert.ok(errors.category);
});

test('validateReceiptFile enforces type and 5 MB limit', () => {
  assert.equal(validateReceiptFile({ type: 'image/jpeg', size: 1024 }), null);
  assert.equal(
    validateReceiptFile({
      type: 'application/pdf',
      size: MAX_RECEIPT_SIZE_BYTES,
    }),
    null,
  );
  assert.ok(validateReceiptFile({ type: 'text/plain', size: 1024 }));
  assert.ok(
    validateReceiptFile({
      type: 'image/png',
      size: MAX_RECEIPT_SIZE_BYTES + 1,
    }),
  );
});

test('validateRejectionReason requires non-empty text <= 500 chars', () => {
  assert.equal(validateRejectionReason('Missing receipt'), null);
  assert.ok(validateRejectionReason('   '));
  assert.ok(validateRejectionReason('a'.repeat(501)));
});

test('getTodayISO uses the Asia/Kuala_Lumpur calendar day (UTC+8)', () => {
  // 17:00 UTC on the 20th is already 01:00 on the 21st in Kuala Lumpur.
  assert.equal(getTodayISO(new Date('2026-12-20T17:00:00Z')), '2026-12-21');
  // 15:59 UTC is 23:59 the same day in Kuala Lumpur.
  assert.equal(getTodayISO(new Date('2026-12-20T15:59:00Z')), '2026-12-20');
  assert.match(getTodayISO(), /^\d{4}-\d{2}-\d{2}$/);
});

test('isConflictError matches only HTTP 409 errors', () => {
  assert.equal(isConflictError({ status: 409, message: 'locked' }), true);
  assert.equal(
    isConflictError(Object.assign(new Error('x'), { status: 409 })),
    true,
  );
  assert.equal(isConflictError({ status: 400 }), false);
  assert.equal(isConflictError(new Error('plain')), false);
  assert.equal(isConflictError(null), false);
  assert.equal(isConflictError('409'), false);
});

test('expenseValuesUnchanged compares all four fields', () => {
  const saved = {
    description: 'Cement',
    amount: 10,
    expenseDate: '2026-12-01',
    category: 'MATERIALS',
  };
  assert.equal(expenseValuesUnchanged({ ...saved }, saved), true);
  assert.equal(expenseValuesUnchanged({ ...saved, amount: 11 }, saved), false);
  assert.equal(
    expenseValuesUnchanged({ ...saved, description: 'Sand' }, saved),
    false,
  );
});

test('planExpenseSave: first submit saves and uploads only when a file is chosen', () => {
  assert.deepEqual(
    planExpenseSave({
      receiptRetryOnly: false,
      valuesUnchanged: false,
      hasFile: true,
    }),
    { save: true, upload: true },
  );
  assert.deepEqual(
    planExpenseSave({
      receiptRetryOnly: false,
      valuesUnchanged: false,
      hasFile: false,
    }),
    { save: true, upload: false },
  );
});

test('planExpenseSave: retry after a failed upload with unchanged values uploads only', () => {
  assert.deepEqual(
    planExpenseSave({
      receiptRetryOnly: true,
      valuesUnchanged: true,
      hasFile: true,
    }),
    { save: false, upload: true },
  );
});

test('planExpenseSave: retry with changed values saves, then uploads', () => {
  assert.deepEqual(
    planExpenseSave({
      receiptRetryOnly: true,
      valuesUnchanged: false,
      hasFile: true,
    }),
    { save: true, upload: true },
  );
});

test('planExpenseSave: retry with no file saves only', () => {
  assert.deepEqual(
    planExpenseSave({
      receiptRetryOnly: true,
      valuesUnchanged: true,
      hasFile: false,
    }),
    { save: true, upload: false },
  );
});

test('a conflict message survives the reload that follows it', () => {
  let state = expenseFeedbackReducer(INITIAL_EXPENSE_FEEDBACK, {
    type: 'action-started',
  });
  state = expenseFeedbackReducer(state, {
    type: 'action-failed',
    message: 'Another admin already decided this expense.',
  });
  // The queue reloads after the 409 and the fetch succeeds.
  state = expenseFeedbackReducer(state, { type: 'load-succeeded' });
  assert.equal(
    state.actionError,
    'Another admin already decided this expense.',
  );
  assert.equal(state.loadError, null);
});

test('a load error clears on the next successful load, an action error does not', () => {
  let state = expenseFeedbackReducer(INITIAL_EXPENSE_FEEDBACK, {
    type: 'load-failed',
    message: 'Failed to load expenses.',
  });
  state = expenseFeedbackReducer(state, {
    type: 'action-failed',
    message: 'Locked.',
  });
  state = expenseFeedbackReducer(state, { type: 'load-succeeded' });
  assert.deepEqual(state, { loadError: null, actionError: 'Locked.' });
});

test('a new action or Dismiss clears the action error', () => {
  const failed = { loadError: null, actionError: 'Locked.' };
  assert.equal(
    expenseFeedbackReducer(failed, { type: 'action-started' }).actionError,
    null,
  );
  assert.equal(
    expenseFeedbackReducer(failed, { type: 'dismiss' }).actionError,
    null,
  );
});

test('every expense category has a Title Case label and a stable badge colour', async () => {
  const { EXPENSE_CATEGORY_DISPLAY, EXPENSE_CATEGORY_BADGE_INDEX, EXPENSE_STATUS_DISPLAY, VALID_EXPENSE_CATEGORIES } =
    await import('./expenses.ts');
  for (const category of VALID_EXPENSE_CATEGORIES) {
    assert.match(EXPENSE_CATEGORY_DISPLAY[category], /^[A-Z]/);
    const index = EXPENSE_CATEGORY_BADGE_INDEX[category];
    assert.ok(Number.isInteger(index) && index >= 0 && index < 6);
  }
  assert.equal(EXPENSE_CATEGORY_DISPLAY.PERMITS_FEES, 'Permits & Fees');
  assert.equal(EXPENSE_STATUS_DISPLAY.PENDING, 'Pending');
});
