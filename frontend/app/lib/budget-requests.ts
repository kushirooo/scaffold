/**
 * Request building for the US09 budget routes (contract §11.1, §11.2).
 *
 * No `@/` imports, so `node --test` can run it with a stubbed `fetch`.
 */

/** Safari can cancel a download if the object URL is revoked straight after click(). */
export const CSV_REVOKE_DELAY_MS = 1500;

const CSV_ERROR_FALLBACK = 'Failed to export budget summary CSV.';

export function budgetSummaryPath(projectId: string): string {
  return `/projects/${encodeURIComponent(projectId)}/budget-summary`;
}

export function budgetCsvPath(projectId: string): string {
  return `${budgetSummaryPath(projectId)}/export`;
}

export const BUDGET_SUMMARY_INIT: RequestInit = {
  method: 'GET',
  cache: 'no-store',
};

export type BudgetCsvResult =
  | { ok: true; blob: Blob }
  | { ok: false; status: number; message: string; code?: string };

/** GET the CSV; failures keep the backend message, code and status. */
export async function requestBudgetCsv(
  fetchImpl: typeof fetch,
  baseUrl: string,
  projectId: string,
): Promise<BudgetCsvResult> {
  const response = await fetchImpl(`${baseUrl}${budgetCsvPath(projectId)}`, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers: { Accept: 'text/csv' },
  });

  if (response.ok) {
    return { ok: true, blob: await response.blob() };
  }

  let message = CSV_ERROR_FALLBACK;
  let code: string | undefined;
  try {
    const body = (await response.json()) as {
      message?: unknown;
      code?: unknown;
    };
    if (typeof body?.message === 'string' && body.message.trim()) {
      message = body.message.trim();
    } else if (Array.isArray(body?.message)) {
      const parts = body.message.filter(
        (item): item is string => typeof item === 'string',
      );
      if (parts.length > 0) message = parts.join(' ');
    }
    if (typeof body?.code === 'string') code = body.code;
  } catch {
    // Keep the fallback message when the body is not JSON
  }
  return { ok: false, status: response.status, message, code };
}
