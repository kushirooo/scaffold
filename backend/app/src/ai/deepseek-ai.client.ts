import {
  AiProviderError,
  type AiChatRequest,
  type AiChatResponse,
  type AiChatUsage,
  type AiClient,
  type AiOcrRequest,
  type AiOcrResponse,
} from './ai-client.js';

/** The fetch surface this client uses, so tests can pass a fake. */
export type AiFetch = typeof fetch;

export interface DeepSeekAiClientOptions {
  apiKey: string;
  /** An `https:` origin with no path (validated at boot). */
  baseUrl: string;
}

const OCR_PURPOSE = 'text_recognition';

/**
 * Layout tokens of the OCR API. The bar is the full-width `｜` (U+FF5C).
 * `<｜ref｜>text<｜/ref｜>` keeps its text; `<｜box｜>[[…]]<｜/box｜>` is dropped.
 */
const BOX_TOKEN = /<｜box｜>[\s\S]*?<｜\/box｜>/g;
const REF_TOKEN = /<｜ref｜>([\s\S]*?)<｜\/ref｜>/g;
/** Any other special token left over, for example `<｜det｜>`. */
const STRAY_TOKEN = /<｜[^｜>]{1,32}｜>/g;

/** Transient OCR messages that the provider says are worth retrying. */
const TRANSIENT_OCR_MESSAGE =
  /temporarily unavailable|internal server error|try again later/i;

const NO_USAGE: AiChatUsage = {
  promptTokens: 0,
  cacheHitTokens: 0,
  completionTokens: 0,
};

/** Removes OCR layout tokens, keeping the text inside `<｜ref｜>` tokens. */
export function stripOcrLayoutTokens(text: string): string {
  return text
    .replace(BOX_TOKEN, '')
    .replace(REF_TOKEN, '$1')
    .replace(STRAY_TOKEN, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function numberOr0(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.trunc(value)
    : 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTimeout(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  );
}

/**
 * DeepSeek over plain `fetch` (no SDK), like `ResendEmailSender`.
 *
 * Privacy rules (Sprint 3 §5.8, G1, G11): this class never sends `tools`,
 * `tool_choice` or web tools; it never logs or puts a request or response body
 * in an error message; the key only goes into the Authorization header.
 */
export class DeepSeekAiClient implements AiClient {
  readonly enabled = true;
  private readonly baseUrl: string;

  constructor(
    private readonly options: DeepSeekAiClientOptions,
    private readonly fetchImpl: AiFetch = globalThis.fetch,
  ) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
  }

  async chat(request: AiChatRequest): Promise<AiChatResponse> {
    const response = await this.send(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(this.chatBody(request)),
      signal: AbortSignal.timeout(request.timeoutMs),
    });

    const body = await this.readJson(response);
    return this.parseChat(body, request.model);
  }

  async ocr(request: AiOcrRequest): Promise<AiOcrResponse> {
    const form = new FormData();
    form.append(
      'file',
      new Blob([request.bytes as BlobPart], { type: request.mimeType }),
      request.fileName,
    );
    form.append('purpose', OCR_PURPOSE);

    const response = await this.send(`${this.baseUrl}/v1/tools/ocr`, {
      method: 'POST',
      // No Content-Type: fetch adds the multipart boundary itself.
      headers: { Authorization: `Bearer ${this.options.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(request.timeoutMs),
    });

    const body = await this.readJson(response);
    return this.parseOcr(body);
  }

  private chatBody(request: AiChatRequest): Record<string, unknown> {
    const userContent = request.image
      ? [
          { type: 'text', text: request.user },
          {
            type: 'image_url',
            image_url: {
              url: `data:${request.image.mimeType};base64,${request.image.base64}`,
            },
          },
        ]
      : request.user;

    const thinkingOn = request.thinking.type === 'enabled';
    const body: Record<string, unknown> = {
      model: request.model,
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: userContent },
      ],
      stream: false,
      response_format: { type: 'json_object' },
      max_tokens: request.maxTokens,
      thinking: { type: request.thinking.type },
      user_id: request.userId,
    };

    if (request.thinking.type === 'enabled') {
      body.reasoning_effort = request.thinking.effort;
    }
    if (!thinkingOn && request.temperature !== undefined) {
      body.temperature = request.temperature;
    }
    if (request.safetyCheck) {
      body.safety_check = { level: request.safetyCheck };
    }

    return body;
  }

  /** One HTTP round trip. Maps fetch failures and non-2xx statuses to errors. */
  private async send(url: string, init: RequestInit): Promise<Response> {
    let response: Response;
    try {
      response = await this.fetchImpl(url, init);
    } catch (error) {
      throw this.transportError(error);
    }

    if (!response.ok) {
      // The body is never read into the error: it can echo project data.
      // 408 is a request timeout (OCR upload too slow): worth one more try.
      const retryable =
        response.status === 408 ||
        response.status === 429 ||
        response.status >= 500;
      throw new AiProviderError(
        'http',
        `DeepSeek answered with status ${response.status}`,
        { retryable, status: response.status },
      );
    }

    return response;
  }

  private transportError(error: unknown): AiProviderError {
    if (isTimeout(error)) {
      return new AiProviderError('timeout', 'DeepSeek request timed out', {
        retryable: true,
      });
    }
    return new AiProviderError('network', 'DeepSeek request failed', {
      retryable: true,
    });
  }

  /**
   * Reads the body as text, then parses it. The OCR API sends newline
   * keep-alive characters before the JSON, which `JSON.parse` already skips as
   * leading whitespace; trimming makes that explicit.
   */
  private async readJson(response: Response): Promise<unknown> {
    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      throw this.transportError(error);
    }

    try {
      return JSON.parse(text.trim());
    } catch {
      throw new AiProviderError('invalid', 'DeepSeek reply was not JSON', {
        retryable: true,
      });
    }
  }

  private parseChat(body: unknown, requestedModel: string): AiChatResponse {
    if (!isRecord(body)) {
      throw new AiProviderError('invalid', 'DeepSeek reply had no body', {
        retryable: true,
      });
    }

    const choices = body.choices;
    const choice =
      Array.isArray(choices) && isRecord(choices[0]) ? choices[0] : undefined;
    if (!choice) {
      throw new AiProviderError('invalid', 'DeepSeek reply had no choices', {
        retryable: true,
      });
    }

    const finishReason =
      typeof choice.finish_reason === 'string' ? choice.finish_reason : '';
    const message = isRecord(choice.message) ? choice.message : {};
    const refusal =
      typeof message.refusal === 'string' && message.refusal.trim() !== '';

    if (finishReason === 'content_filter' || refusal) {
      throw new AiProviderError('refused', 'DeepSeek refused the request', {
        retryable: false,
      });
    }

    const usage = isRecord(body.usage) ? body.usage : {};
    return {
      content: typeof message.content === 'string' ? message.content : '',
      finishReason,
      usage: {
        promptTokens: numberOr0(usage.prompt_tokens),
        cacheHitTokens: numberOr0(usage.prompt_cache_hit_tokens),
        completionTokens: numberOr0(usage.completion_tokens),
      },
      model: typeof body.model === 'string' ? body.model : requestedModel,
    };
  }

  private parseOcr(body: unknown): AiOcrResponse {
    if (!isRecord(body)) {
      throw new AiProviderError('invalid', 'DeepSeek OCR reply had no body', {
        retryable: true,
      });
    }

    // A 200 can still carry `{ error: {...} }` once recognition has started.
    if (body.error !== undefined && body.error !== null) {
      const message =
        isRecord(body.error) && typeof body.error.message === 'string'
          ? body.error.message
          : '';
      throw new AiProviderError('http', 'DeepSeek OCR reported an error', {
        retryable: TRANSIENT_OCR_MESSAGE.test(message),
      });
    }

    if (!Array.isArray(body.pages)) {
      throw new AiProviderError('invalid', 'DeepSeek OCR reply had no pages', {
        retryable: true,
      });
    }

    const incomplete = body.pages.some(
      (page) => isRecord(page) && page.finish_reason === 'length',
    );
    const text = body.pages
      .map((page) =>
        isRecord(page) && typeof page.text === 'string'
          ? stripOcrLayoutTokens(page.text)
          : '',
      )
      .filter((pageText) => pageText !== '')
      .join('\n\n');

    const usage = isRecord(body.usage) ? body.usage : undefined;
    return {
      text,
      incomplete,
      usage: usage
        ? {
            ...NO_USAGE,
            promptTokens: numberOr0(usage.input_tokens),
            completionTokens: numberOr0(usage.output_tokens),
          }
        : NO_USAGE,
    };
  }
}
