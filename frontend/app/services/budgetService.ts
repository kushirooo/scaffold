import type { BudgetSummary } from '@/types/budget';
import { getBudgetCsvFilename } from '@/lib/budget';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? '';

function buildApiUrl(path: string): string {
  const base = API_BASE_URL.replace(/\/+$/, '');
  return `${base}${path}`;
}

export async function getProjectBudgetSummary(
  projectId: string
): Promise<BudgetSummary> {
  const response = await fetch(
    buildApiUrl(`/projects/${projectId}/budget-summary`),
    {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
      },
    }
  );

  if (!response.ok) {
    let message = 'Failed to load budget summary.';
    try {
      const errorBody = (await response.json()) as { message?: string };
      if (errorBody?.message) message = errorBody.message;
    } catch {
      // Keep default message if response body is not JSON
    }
    throw new Error(message);
  }

  const payload = (await response.json()) as { data: BudgetSummary };
  return payload.data;
}

export async function downloadBudgetSummaryCsv(
  projectId: string,
  today: string
): Promise<void> {
  const response = await fetch(
    buildApiUrl(`/projects/${projectId}/budget-summary/export`),
    {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'text/csv',
      },
    }
  );

  if (!response.ok) {
    let message = 'Failed to export budget summary CSV.';
    try {
      const errorBody = (await response.json()) as { message?: string };
      if (errorBody?.message) message = errorBody.message;
    } catch {
      // Keep default message if response body is not JSON
    }
    throw new Error(message);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);

  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = getBudgetCsvFilename(projectId, today);
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}