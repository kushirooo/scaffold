import { apiRequest } from '../lib/api.ts';
import { mockAiSummaryService } from './aiSummaryMockService.ts';
import type {
  AiStatus,
  AiSummary,
  AiSummaryDigestResponse,
  AiSummaryListResponse,
  AiSummaryService,
  AiSummaryServiceMode,
  AiStatusResponse,
  GenerateAiSummaryInput,
  GenerateAiSummaryResponse,
  SummaryFocus,
} from '../types/ai-summary';

/** Injectable request signature keeps the contract wrappers testable without a server. */
export type AiSummaryApiRequest = <T>(
  path: string,
  init?: RequestInit,
) => Promise<T>;

export function createAiSummaryApiService(
  request: AiSummaryApiRequest,
): AiSummaryService {
  return {
    async getAiStatus(): Promise<AiStatus> {
      const response = await request<AiStatusResponse>('/ai/status');
      return response.data;
    },

    async fetchProjectAiSummaries(projectId: string): Promise<AiSummary[]> {
      const response = await request<AiSummaryListResponse>(
        `/projects/${encodeURIComponent(projectId)}/ai-summaries`,
      );
      return response.data;
    },

    async generateProjectAiSummary(
      projectId: string,
      focus: SummaryFocus,
    ): Promise<AiSummary> {
      const input: GenerateAiSummaryInput = { focus };
      const response = await request<GenerateAiSummaryResponse>(
        `/projects/${encodeURIComponent(projectId)}/ai-summaries`,
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      );
      return response.data;
    },

    async fetchAiSummaryDigest() {
      const response = await request<AiSummaryDigestResponse>(
        '/ai-summaries/digest',
      );
      return response.data;
    },
  };
}

/** The API-backed implementation always uses the shared apiRequest client. */
export const apiAiSummaryService: AiSummaryService =
  createAiSummaryApiService(apiRequest);

/**
 * Local development uses mocks unless explicitly configured for the HTTP API.
 * No call falls back between implementations after a request fails.
 */
export const AI_SUMMARY_SERVICE_MODE: AiSummaryServiceMode =
  process.env.NEXT_PUBLIC_AI_SUMMARY_SERVICE_MODE === 'api' ? 'api' : 'mock';

export function isAiSummaryDemoMode(
  mode: AiSummaryServiceMode = AI_SUMMARY_SERVICE_MODE,
): boolean {
  return mode === 'mock';
}

export function getAiSummaryService(
  mode: AiSummaryServiceMode = AI_SUMMARY_SERVICE_MODE,
): AiSummaryService {
  return isAiSummaryDemoMode(mode) ? mockAiSummaryService : apiAiSummaryService;
}
