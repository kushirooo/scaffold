import type {
  AiChatRequest,
  AiChatResponse,
  AiClient,
  AiOcrRequest,
  AiOcrResponse,
} from './ai-client.js';

/**
 * Used when `DEEPSEEK_API_KEY` is blank. `AiService` checks `enabled` first, so
 * these methods are never expected to run; they throw to make a stray call
 * obvious instead of silently doing nothing.
 */
export class DisabledAiClient implements AiClient {
  readonly enabled = false;

  chat(_request: AiChatRequest): Promise<AiChatResponse> {
    return Promise.reject(
      new Error('AI is disabled: DEEPSEEK_API_KEY is blank'),
    );
  }

  ocr(_request: AiOcrRequest): Promise<AiOcrResponse> {
    return Promise.reject(
      new Error('AI is disabled: DEEPSEEK_API_KEY is blank'),
    );
  }
}
