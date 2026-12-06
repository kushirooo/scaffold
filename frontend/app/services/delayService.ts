import {
  API_BASE_URL,
  ApiError,
  apiRequest,
} from '@/lib/api';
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

/** GET /projects/:projectId/delays/export — US17 CSV Export */
export async function exportProjectDelayHistory(
  projectId: string,
  filters: DelayHistoryFilters = {},
): Promise<Blob> {
  if (filters.targetId && !filters.targetType) {
    throw new Error('Target type is required when filtering by target ID.');
  }

  const suffix = buildQuery(filters);
  const path = `/projects/${encodeURIComponent(projectId)}/delays/export${suffix}`;

  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'text/csv',
      },
    });
  } catch {
    throw new ApiError(
      'Unable to connect to the server. Please check that the backend is running.',
      0,
      'NETWORK_ERROR',
    );
  }

  if (!response.ok) {
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let message = `Request failed (${response.status}).`;
    let code: string | undefined;

    try {
      const payload = JSON.parse(text) as {
        message?: string | string[];
        error?: string;
        code?: string;
      };

      const apiMessage = payload.message ?? payload.error;

      if (typeof apiMessage === 'string') {
        message = apiMessage;
      } else if (Array.isArray(apiMessage)) {
        message = apiMessage.join(' ');
      }

      code = payload.code;
    } catch {
      if (text.trim() && text.length <= 300 && !text.includes('<')) {
        message = text.trim();
      }
    }

    throw new ApiError(message, response.status, code);
  }

  return response.blob();
}