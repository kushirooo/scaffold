import type { BudgetSummary } from '@/types/budget';
import { API_BASE_URL, ApiError, apiRequest } from '@/lib/api';
import { getBudgetCsvFilename } from '@/lib/budget';

/** Contract §11.1. Fetched fresh every time (AC6); `apiRequest` sends `no-store`. */
export async function getProjectBudgetSummary(
  projectId: string
): Promise<BudgetSummary> {
  const payload = await apiRequest<{ data: BudgetSummary }>(
    `/projects/${encodeURIComponent(projectId)}/budget-summary`,
    { method: 'GET', cache: 'no-store' }
  );
  return payload.data;
}

/** Contract §11.2. The CSV is a file download, so it bypasses the JSON client. */
export async function downloadBudgetSummaryCsv(
  projectId: string,
  today: string
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(
      `${API_BASE_URL}/projects/${encodeURIComponent(projectId)}/budget-summary/export`,
      {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          Accept: 'text/csv',
        },
      }
    );
  } catch {
    throw new ApiError(
      'Unable to connect to the server. Please check that the backend is running and try again.',
      0,
      'NETWORK_ERROR'
    );
  }

  if (!response.ok) {
    let message = 'Failed to export budget summary CSV.';
    let code: string | undefined;
    try {
      const errorBody = (await response.json()) as {
        message?: unknown;
        code?: unknown;
      };
      if (typeof errorBody?.message === 'string' && errorBody.message) {
        message = errorBody.message;
      }
      if (typeof errorBody?.code === 'string') code = errorBody.code;
    } catch {
      // Keep default message if response body is not JSON
    }
    throw new ApiError(message, response.status, code);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = getBudgetCsvFilename(projectId, today);
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking straight after click() can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
}
