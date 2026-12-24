import { apiRequest } from '@/lib/api';
import { isDelayAnalysis, isDelayIndicators } from '@/lib/delay-analysis';
import type { DelayAnalysis, DelayIndicators } from '@/types/delay-analysis';

const UNEXPECTED_REPLY =
  'The server sent a delay analysis in a format this page does not understand.';

function projectPath(projectId: string): string {
  return `/projects/${encodeURIComponent(projectId)}`;
}

/** `GET /projects/:id/delay-indicators` (§13.1). No AI is used. */
export async function getDelayIndicators(
  projectId: string,
): Promise<DelayIndicators> {
  const response = await apiRequest<{ data?: unknown }>(
    `${projectPath(projectId)}/delay-indicators`,
  );
  if (!isDelayIndicators(response?.data)) throw new Error(UNEXPECTED_REPLY);
  return response.data;
}

/** `GET /projects/:id/delay-analyses` (§13.2): newest first, at most 5. */
export async function listDelayAnalyses(
  projectId: string,
): Promise<DelayAnalysis[]> {
  const response = await apiRequest<{ data?: unknown }>(
    `${projectPath(projectId)}/delay-analyses`,
  );
  const list = response?.data;
  if (!Array.isArray(list) || !list.every(isDelayAnalysis)) {
    throw new Error(UNEXPECTED_REPLY);
  }
  return list;
}

/**
 * `POST /projects/:id/delay-analyses` (§13.3) with an empty body. It can take
 * up to 90 seconds (§1.1); the caller shows progress and never retries by itself.
 */
export async function analyseNow(projectId: string): Promise<DelayAnalysis> {
  const response = await apiRequest<{ data?: unknown }>(
    `${projectPath(projectId)}/delay-analyses`,
    { method: 'POST', body: JSON.stringify({}) },
  );
  if (!isDelayAnalysis(response?.data)) throw new Error(UNEXPECTED_REPLY);
  return response.data;
}
