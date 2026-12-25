import { apiRequest } from '../lib/api.ts';
import type {
  AiSummary,
  AiSummaryDigestResponse,
  AiSummaryListResponse,
  AiSummaryService,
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
