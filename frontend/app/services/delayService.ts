import { apiRequest } from '@/lib/api';
import type {
  CreateDelayInput,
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
    throw new Error('Target type is required when filtering by target ID.');
  }

  const query = new URLSearchParams();

  if (filters.category) query.set('category', filters.category);
  if (filters.targetType) query.set('targetType', filters.targetType);
  if (filters.targetId) query.set('targetId', filters.targetId);

  const queryString = query.toString();
  const suffix = queryString ? `?${queryString}` : '';

  const response = await apiRequest<DelayHistoryResponse>(
    `/projects/${encodeURIComponent(projectId)}/delays${suffix}`,
  );

  return response.data;
}