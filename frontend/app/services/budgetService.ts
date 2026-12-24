import type { BudgetSummary } from '@/types/budget';
import { API_BASE_URL, ApiError, apiRequest } from '@/lib/api';
import { getBudgetCsvFilename } from '@/lib/budget';
import {
  BUDGET_SUMMARY_INIT,
  CSV_REVOKE_DELAY_MS,
  budgetSummaryPath,
  requestBudgetCsv,
} from '@/lib/budget-requests';

/** Contract §11.1. Fetched fresh every time (AC6); `apiRequest` sends `no-store`. */
export async function getProjectBudgetSummary(
  projectId: string
): Promise<BudgetSummary> {
  const payload = await apiRequest<{ data: BudgetSummary }>(
    budgetSummaryPath(projectId),
    BUDGET_SUMMARY_INIT
  );
  return payload.data;
}

/** Contract §11.2. The CSV is a file download, so it bypasses the JSON client. */
export async function downloadBudgetSummaryCsv(
  projectId: string,
  today: string
): Promise<void> {
  let result;
  try {
    result = await requestBudgetCsv(fetch, API_BASE_URL, projectId);
  } catch {
    throw new ApiError(
      'Unable to connect to the server. Please check that the backend is running and try again.',
      0,
      'NETWORK_ERROR'
    );
  }

  if (!result.ok) {
    throw new ApiError(result.message, result.status, result.code);
  }

  const objectUrl = URL.createObjectURL(result.blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = getBudgetCsvFilename(projectId, today);
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking straight after click() can cancel the download (Safari).
  setTimeout(() => URL.revokeObjectURL(objectUrl), CSV_REVOKE_DELAY_MS);
}
