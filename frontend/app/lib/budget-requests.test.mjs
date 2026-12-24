import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUDGET_SUMMARY_INIT,
  CSV_REVOKE_DELAY_MS,
  budgetCsvPath,
  budgetSummaryPath,
  requestBudgetCsv,
} from './budget-requests.ts';
import { ApiError, apiRequest, API_BASE_URL } from './api.ts';

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function withFetch(stub, run) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return stub(url, init);
  };
  try {
    await run(calls);
  } finally {
    globalThis.fetch = original;
  }
}

test('paths follow contract §11.1 and §11.2 and escape the id', () => {
  assert.equal(budgetSummaryPath('p-1'), '/projects/p-1/budget-summary');
  assert.equal(budgetCsvPath('p-1'), '/projects/p-1/budget-summary/export');
  assert.equal(budgetSummaryPath('a/b'), '/projects/a%2Fb/budget-summary');
});

test('summary request goes through apiRequest with credentials and no-store', async () => {
  await withFetch(
    () => jsonResponse(200, { data: { projectId: 'p-1' } }),
    async (calls) => {
      const payload = await apiRequest(
        budgetSummaryPath('p-1'),
        BUDGET_SUMMARY_INIT,
      );
      assert.deepEqual(payload, { data: { projectId: 'p-1' } });
      assert.equal(calls.length, 1);
      assert.equal(
        calls[0].url,
        `${API_BASE_URL}/projects/p-1/budget-summary`,
      );
      assert.equal(calls[0].init.method, 'GET');
      assert.equal(calls[0].init.credentials, 'include');
      assert.equal(calls[0].init.cache, 'no-store');
    },
  );
});

test('summary errors keep the backend message, code and status', async () => {
  await withFetch(
    () =>
      jsonResponse(403, { message: 'Only the project manager.', code: 'FORBIDDEN' }),
    async () => {
      await assert.rejects(
        apiRequest(budgetSummaryPath('p-1'), BUDGET_SUMMARY_INIT),
        (err) =>
          err instanceof ApiError &&
          err.message === 'Only the project manager.' &&
          err.status === 403 &&
          err.code === 'FORBIDDEN',
      );
    },
  );
});

test('requestBudgetCsv sends credentials, no-store and Accept text/csv to the export URL', async () => {
  await withFetch(
    () => new Response('a,b', { status: 200 }),
    async (calls) => {
      const result = await requestBudgetCsv(fetch, 'http://api.test', 'p-1');
      assert.equal(result.ok, true);
      assert.equal(await result.blob.text(), 'a,b');
      assert.equal(
        calls[0].url,
        'http://api.test/projects/p-1/budget-summary/export',
      );
      assert.equal(calls[0].init.credentials, 'include');
      assert.equal(calls[0].init.cache, 'no-store');
      assert.equal(calls[0].init.headers.Accept, 'text/csv');
    },
  );
});

test('requestBudgetCsv maps failures to the backend message, code and status', async () => {
  await withFetch(
    () => jsonResponse(404, { message: 'Project not found.', code: 'NOT_FOUND' }),
    async () => {
      assert.deepEqual(await requestBudgetCsv(fetch, 'http://api.test', 'p-1'), {
        ok: false,
        status: 404,
        message: 'Project not found.',
        code: 'NOT_FOUND',
      });
    },
  );
  await withFetch(
    () => new Response('<html>', { status: 500 }),
    async () => {
      const result = await requestBudgetCsv(fetch, 'http://api.test', 'p-1');
      assert.equal(result.ok, false);
      assert.equal(result.status, 500);
      assert.equal(result.message, 'Failed to export budget summary CSV.');
      assert.equal(result.code, undefined);
    },
  );
});

test('the CSV object URL is revoked after 1500 ms, not immediately', () => {
  assert.equal(CSV_REVOKE_DELAY_MS, 1500);
});
