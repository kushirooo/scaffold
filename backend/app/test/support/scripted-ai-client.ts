import {
  AiProviderError,
  type AiChatRequest,
  type AiChatResponse,
  type AiClient,
  type AiOcrRequest,
  type AiOcrResponse,
} from '../../src/ai/ai-client.js';

type Scripted<T> = { response: T } | { error: Error };

const EMPTY_USAGE = { promptTokens: 0, cacheHitTokens: 0, completionTokens: 0 };

/**
 * Scripted stand-in for the AI provider, like `ScriptedEmailSender`. Tests
 * queue what each call returns, replace the `AI_CLIENT` provider with an
 * instance, and read back the requests it received. It never touches the
 * network. Calls with an empty queue throw, so a test cannot pass by accident
 * on a call it did not script.
 */
export class ScriptedAiClient implements AiClient {
  readonly enabled = true;
  readonly chatRequests: AiChatRequest[] = [];
  readonly ocrRequests: AiOcrRequest[] = [];
  private readonly chatQueue: Array<Scripted<AiChatResponse>> = [];
  private readonly ocrQueue: Array<Scripted<AiOcrResponse>> = [];

  /** The next chat call returns this full response. */
  queueChat(response: Partial<AiChatResponse> & { content: string }): this {
    this.chatQueue.push({
      response: {
        finishReason: 'stop',
        usage: { ...EMPTY_USAGE },
        model: 'deepseek-flash',
        ...response,
      },
    });
    return this;
  }

  /** The next chat call returns this raw content. */
  queueContent(content: string): this {
    return this.queueChat({ content });
  }

  /** The next chat call returns this value as JSON. */
  queueJson(value: unknown): this {
    return this.queueChat({ content: JSON.stringify(value) });
  }

  /** The next chat call fails with this error. */
  queueError(error: Error): this {
    this.chatQueue.push({ error });
    return this;
  }

  /** The next chat call fails with a provider error. */
  queueProviderError(
    kind: AiProviderError['kind'],
    options: { retryable: boolean; status?: number },
  ): this {
    return this.queueError(
      new AiProviderError(kind, `scripted ${kind} error`, options),
    );
  }

  /** The next OCR call returns this text. */
  queueOcr(text: string, usage = EMPTY_USAGE, incomplete = false): this {
    this.ocrQueue.push({ response: { text, incomplete, usage: { ...usage } } });
    return this;
  }

  /** The next OCR call fails with this error. */
  queueOcrError(error: Error): this {
    this.ocrQueue.push({ error });
    return this;
  }

  clear(): void {
    this.chatRequests.length = 0;
    this.ocrRequests.length = 0;
    this.chatQueue.length = 0;
    this.ocrQueue.length = 0;
  }

  async chat(request: AiChatRequest): Promise<AiChatResponse> {
    this.chatRequests.push({ ...request });
    const next = this.chatQueue.shift();
    if (!next) {
      throw new Error('ScriptedAiClient: no chat response queued');
    }
    if ('error' in next) {
      throw next.error;
    }
    return next.response;
  }

  async ocr(request: AiOcrRequest): Promise<AiOcrResponse> {
    this.ocrRequests.push({ ...request });
    const next = this.ocrQueue.shift();
    if (!next) {
      throw new Error('ScriptedAiClient: no OCR result queued');
    }
    if ('error' in next) {
      throw next.error;
    }
    return next.response;
  }
}
