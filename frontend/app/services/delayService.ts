import { API_BASE_URL, ApiError, apiRequest } from '@/lib/api';
import type {
  CreateDelayInput,
  DelayAnalyticsData,
  DelayAnalyticsResponse,
  DelayCategory,
  DelayHistoryItem,
  DelayHistoryResponse,
  DelayMutationResult,
  DelayTargetType,
} from '@/types/delay';

export interface DelayHistoryFilters {
  category?: DelayCategory;
  targetType?: DelayTargetType;
  targetId?: string;
}

function buildQuery(filters: DelayHistoryFilters): string {
  const query = new URLSearchParams();

  if (filters.category) query.set('category', filters.category);
  if (filters.targetType) query.set('targetType', filters.targetType);
  if (filters.targetId) query.set('targetId', filters.targetId);

  const queryString = query.toString();
  return queryString ? `?${queryString}` : '';
}

/** POST /projects/:projectId/delays — US17-F1 */
export async function createProjectDelay(
  projectId: string,
  input: CreateDelayInput,
): Promise<DelayMutationResult> {
  return apiRequest<DelayMutationResult>(
    `/projects/${encodeURIComponent(projectId)}/delays`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

/** GET /projects/:projectId/delays — US17-F2 */
export async function fetchProjectDelayHistory(
  projectId: string,
  filters: DelayHistoryFilters = {},
): Promise<DelayHistoryItem[]> {
  if (filters.targetId && !filters.targetType) {
    throw new Error('Select a target type to filter by target.');
  }

  const suffix = buildQuery(filters);

  const response = await apiRequest<DelayHistoryResponse>(
    `/projects/${encodeURIComponent(projectId)}/delays${suffix}`,
  );

  return response.data;
}

/** GET /projects/:projectId/delays/analytics */
export async function fetchProjectDelayAnalytics(
  projectId: string,
): Promise<DelayAnalyticsData> {
  const response = await apiRequest<DelayAnalyticsResponse>(
    `/projects/${encodeURIComponent(projectId)}/delays/analytics`,
  );

  return response.data;
}

function filenameFromDisposition(header: string | null): string {
  if (!header) return 'delays.csv';
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      /* fall through to plain filename */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain?.[1].trim() || 'delays.csv';
}

/** GET /projects/:projectId/delays/export — owner PM only; saves the CSV in the browser. */
export async function downloadProjectDelaysCsv(
  projectId: string,
  filters: DelayHistoryFilters = {},
): Promise<void> {
  if (filters.targetId && !filters.targetType) {
    throw new Error('Select a target type to filter by target.');
  }

  let response: Response;
  try {
    response = await fetch(
      `${API_BASE_URL}/projects/${encodeURIComponent(projectId)}/delays/export${buildQuery(filters)}`,
      { method: 'GET', credentials: 'include', cache: 'no-store' },
    );
  } catch {
    throw new ApiError(
      'Unable to connect to the server. Please check that the backend is running and try again.',
      0,
      'NETWORK_ERROR',
    );
  }

  if (!response.ok) {
    let message = `Unable to export delay records (${response.status}).`;
    try {
      const payload: unknown = await response.json();
      const text = (payload as { message?: unknown } | null)?.message;
      if (typeof text === 'string' && text.trim()) message = text.trim();
    } catch {
      /* keep the generic message */
    }
    throw new ApiError(message, response.status);
  }

  const blob = await response.blob();
  const filename = filenameFromDisposition(
    response.headers.get('Content-Disposition'),
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
