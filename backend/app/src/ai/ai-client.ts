import type { AiFeature } from '../generated/prisma/client.js';

/** DI token for the provider client, chosen once at boot (`AiModule`). */
export const AI_CLIENT = Symbol('AI_CLIENT');

/** DeepSeek thinking mode (Sprint 3 §5.2). */
export type AiThinking =
  { type: 'disabled' } | { type: 'enabled'; effort: 'low' | 'high' };

export interface AiImage {
  mimeType: string;
  /** Base64 of the file bytes, without the `data:` prefix. */
  base64: string;
}

export interface AiChatRequest {
  feature: AiFeature;
  model: string;
  /** The fixed system prompt of the feature. It never contains data. */
  system: string;
  /** The user message: one JSON data block, already serialised. */
  user: string;
  image?: AiImage;
  maxTokens: number;
  thinking: AiThinking;
  /** Ignored by the provider when thinking is on, so it is not sent then. */
  temperature?: number;
  safetyCheck?: 'low' | 'high';
  /** Already hashed (`AiService.hashUserId`); never an email or a raw ID. */
  userId: string;
  timeoutMs: number;
}

export interface AiChatUsage {
  promptTokens: number;
  cacheHitTokens: number;
  completionTokens: number;
}

export interface AiChatResponse {
  content: string;
  finishReason: string;
  usage: AiChatUsage;
  model: string;
}

export interface AiOcrRequest {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  timeoutMs: number;
}

export interface AiOcrResponse {
  /** The pages' text, with layout tokens removed. */
  text: string;
  /** True when a page hit the output limit, so its text is cut short. */
  incomplete: boolean;
  usage: AiChatUsage;
}

export type AiProviderErrorKind =
  'http' | 'timeout' | 'network' | 'refused' | 'invalid';

/**
 * A failed provider call. The message never carries a request or response body,
 * because both can hold project data or the key.
 */
export class AiProviderError extends Error {
  readonly retryable: boolean;
  readonly status?: number;

  constructor(
    readonly kind: AiProviderErrorKind,
    message: string,
    options: { retryable: boolean; status?: number },
  ) {
    super(message);
    this.name = 'AiProviderError';
    this.retryable = options.retryable;
    this.status = options.status;
  }
}

export interface AiClient {
  /** False when no key is configured. Callers then use the fallback. */
  readonly enabled: boolean;
  chat(request: AiChatRequest): Promise<AiChatResponse>;
  ocr(request: AiOcrRequest): Promise<AiOcrResponse>;
}
