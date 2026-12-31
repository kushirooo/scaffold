import { AiAvailabilityService } from './ai-availability.service.js';
import { AiSwitchService } from './ai-switch.service.js';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiFeature, AiOutcome } from '../generated/prisma/client.js';
import {
  AI_CLIENT,
  AiProviderError,
  type AiChatUsage,
  type AiClient,
  type AiImage,
  type AiThinking,
} from './ai-client.js';
import { AiUsageService, type AiUsageRecord } from './ai-usage.service.js';
import { parseJsonObject } from './guardrails/json.js';
import { hashUserId } from './hash-user-id.js';

/** One try plus one retry (Sprint 3 §5.2). */
export const AI_MAX_ATTEMPTS = 2;
/** The OCR call is bounded to 60 s (Sprint 3 §5.2). */
export const AI_OCR_TIMEOUT_MS = 60_000;
/** Model name written to `AiRequestLog` for the OCR API. */
export const AI_OCR_LOG_MODEL = 'ocr';

export type AiFailureReason = 'DISABLED' | 'CEILING' | 'FAILED' | 'REFUSED';

export interface GenerateJsonParams<T> {
  feature: AiFeature;
  model: string;
  /** The fixed system prompt. It never contains data. */
  system: string;
  /** The data block. It is serialised with `JSON.stringify`. */
  data: unknown;
  image?: AiImage;
  maxTokens: number;
  thinking: AiThinking;
  temperature?: number;
  safetyCheck?: 'low' | 'high';
  /** The signed-in user (assistant only). Hashed here; omit for jobs. */
  userId?: string | null;
  projectId?: string | null;
  timeoutMs: number;
  /** Checks the parsed object. Return null when the reply is not valid. */
  validate: (parsed: unknown) => T | null;
}

export type GenerateJsonResult<T> =
  | { ok: true; value: T; model: string; attempts: number }
  | { ok: false; reason: AiFailureReason };

export interface OcrTextParams {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  projectId?: string | null;
  /** `RECEIPT_OCR` (default) or `IMAGE_READ` for a policy image. */
  feature?: Extract<AiFeature, 'RECEIPT_OCR' | 'IMAGE_READ'>;
  timeoutMs?: number;
}

export type OcrTextResult =
  | { ok: true; text: string; attempts: number; incomplete: boolean }
  | { ok: false; reason: AiFailureReason };

/** Why one attempt did not give a usable reply. */
interface AttemptFailure {
  outcome: AiOutcome;
  retryable: boolean;
  reason: AiFailureReason;
}

function outcomeOfError(error: unknown): AttemptFailure {
  if (error instanceof AiProviderError) {
    if (error.kind === 'refused') {
      return { outcome: 'REFUSED', retryable: false, reason: 'REFUSED' };
    }
    return {
      outcome: error.kind === 'timeout' ? 'TIMEOUT' : 'PROVIDER_ERROR',
      retryable: error.retryable,
      reason: 'FAILED',
    };
  }
  // An unexpected error is a bug, not a provider hiccup: do not retry it.
  return { outcome: 'PROVIDER_ERROR', retryable: false, reason: 'FAILED' };
}

/**
 * The single entry point for the AI stories (US10, US11, US12). It decides
 * whether a call may happen (key, daily ceiling), retries once, logs every
 * attempt, and returns a plain result: it never throws for a provider problem,
 * so a route can always fall back (Sprint 3 §5.5).
 *
 * It never logs a prompt, a reply or the key.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    @Inject(AI_CLIENT) private readonly client: AiClient,
    private readonly usage: AiUsageService,
    private readonly config: ConfigService,
    private readonly availability?: AiAvailabilityService,
    private readonly aiSwitch?: AiSwitchService,
  ) {}

  /** True when a key is set. The Admin switch is checked per call, not here. */
  get enabled(): boolean {
    return this.client.enabled;
  }

  /** The `user_id` for the provider (G11). Pass nothing for a job. */
  hashUserId(id?: string | null): string {
    return hashUserId(this.config.getOrThrow<string>('JWT_SECRET'), id);
  }

  /**
   * Never rejects: any unexpected error (a failing ceiling check, data that
   * cannot be serialised) becomes `{ ok: false, reason: 'FAILED' }`.
   */
  async generateJson<T>(
    params: GenerateJsonParams<T>,
  ): Promise<GenerateJsonResult<T>> {
    try {
      return await this.runJson(params);
    } catch (error) {
      this.logUnexpected('ai_generate_failed', params.feature, error);
      return { ok: false, reason: 'FAILED' };
    }
  }

  private async runJson<T>(
    params: GenerateJsonParams<T>,
  ): Promise<GenerateJsonResult<T>> {
    if (!this.client.enabled || !(await this.switchedOn())) {
      return { ok: false, reason: 'DISABLED' };
    }
    const ceiling = await this.checkCeiling(params.feature);
    if (ceiling !== 'under') {
      return {
        ok: false,
        reason: ceiling === 'over' ? 'CEILING' : 'FAILED',
      };
    }

    // Only the assistant sends a (hashed) user; jobs and every other feature
    // send `mars-system` (Sprint 3 §5.2).
    const userId =
      params.feature === 'ASSISTANT'
        ? this.hashUserId(params.userId)
        : this.hashUserId();
    const user = JSON.stringify(params.data);
    let lastFailure: AttemptFailure = {
      outcome: 'PROVIDER_ERROR',
      retryable: true,
      reason: 'FAILED',
    };

    let transient = false;
    for (let attempt = 1; attempt <= AI_MAX_ATTEMPTS; attempt += 1) {
      // An Admin may turn AI off between two attempts: no call after that.
      if (attempt > 1 && !(await this.switchedOn())) {
        return { ok: false, reason: 'DISABLED' };
      }
      const startedAt = Date.now();
      let usage: AiChatUsage | undefined;
      let model = params.model;

      try {
        const response = await this.client.chat({
          feature: params.feature,
          model: params.model,
          system: params.system,
          user,
          image: params.image,
          maxTokens: params.maxTokens,
          thinking: params.thinking,
          temperature: params.temperature,
          safetyCheck: params.safetyCheck,
          userId,
          timeoutMs: params.timeoutMs,
        });
        usage = response.usage;
        model = response.model || params.model;

        const reply = this.readReply(
          response.content,
          response.finishReason,
          params.validate,
        );
        transient = false;
        if (reply !== null) {
          this.availability?.succeeded();
          await this.record({
            feature: params.feature,
            model,
            projectId: params.projectId,
            usage,
            latencyMs: Date.now() - startedAt,
            outcome: 'OK',
          });
          return { ok: true, value: reply.value, model, attempts: attempt };
        }

        lastFailure = {
          outcome: 'INVALID_OUTPUT',
          retryable: true,
          reason: 'FAILED',
        };
      } catch (error) {
        transient = this.availability?.failed(error, transient) ?? false;
        lastFailure = outcomeOfError(error);
        this.logger.warn({
          event: 'ai_call_failed',
          feature: params.feature,
          attempt,
          outcome: lastFailure.outcome,
          ...(error instanceof AiProviderError
            ? { kind: error.kind, status: error.status }
            : {}),
        });
      }

      await this.record({
        feature: params.feature,
        model,
        projectId: params.projectId,
        usage,
        latencyMs: Date.now() - startedAt,
        outcome: lastFailure.outcome,
      });

      if (!lastFailure.retryable) {
        return { ok: false, reason: lastFailure.reason };
      }
    }

    return { ok: false, reason: 'FAILED' };
  }

  /**
   * Reads text from a file with the OCR API (receipts and policy images). The
   * same key, ceiling and retry rules apply. A file with no text gives an
   * empty string, which is a valid answer and is not retried.
   */
  async ocrText(params: OcrTextParams): Promise<OcrTextResult> {
    try {
      return await this.runOcr(params);
    } catch (error) {
      this.logUnexpected(
        'ai_ocr_unexpected',
        params.feature ?? 'RECEIPT_OCR',
        error,
      );
      return { ok: false, reason: 'FAILED' };
    }
  }

  private async runOcr(params: OcrTextParams): Promise<OcrTextResult> {
    if (!this.client.enabled || !(await this.switchedOn())) {
      return { ok: false, reason: 'DISABLED' };
    }
    const feature = params.feature ?? 'RECEIPT_OCR';
    const ceiling = await this.checkCeiling(feature);
    if (ceiling !== 'under') {
      return {
        ok: false,
        reason: ceiling === 'over' ? 'CEILING' : 'FAILED',
      };
    }

    let lastFailure: AttemptFailure = {
      outcome: 'PROVIDER_ERROR',
      retryable: true,
      reason: 'FAILED',
    };

    let transient = false;
    for (let attempt = 1; attempt <= AI_MAX_ATTEMPTS; attempt += 1) {
      // An Admin may turn AI off between two attempts: no call after that.
      if (attempt > 1 && !(await this.switchedOn())) {
        return { ok: false, reason: 'DISABLED' };
      }
      const startedAt = Date.now();

      try {
        const result = await this.client.ocr({
          bytes: params.bytes,
          fileName: params.fileName,
          mimeType: params.mimeType,
          timeoutMs: params.timeoutMs ?? AI_OCR_TIMEOUT_MS,
        });
        this.availability?.succeeded();
        await this.record({
          feature,
          model: AI_OCR_LOG_MODEL,
          projectId: params.projectId,
          usage: result.usage,
          latencyMs: Date.now() - startedAt,
          outcome: 'OK',
        });
        return {
          ok: true,
          text: result.text,
          attempts: attempt,
          incomplete: result.incomplete,
        };
      } catch (error) {
        transient = this.availability?.failed(error, transient) ?? false;
        lastFailure = outcomeOfError(error);
        this.logger.warn({
          event: 'ai_ocr_failed',
          feature,
          attempt,
          outcome: lastFailure.outcome,
          ...(error instanceof AiProviderError
            ? { kind: error.kind, status: error.status }
            : {}),
        });
      }

      await this.record({
        feature,
        model: AI_OCR_LOG_MODEL,
        projectId: params.projectId,
        latencyMs: Date.now() - startedAt,
        outcome: lastFailure.outcome,
      });

      if (!lastFailure.retryable) {
        return { ok: false, reason: lastFailure.reason };
      }
    }

    return { ok: false, reason: 'FAILED' };
  }

  /**
   * The Admin switch. On when there is no switch service (a bare unit test).
   * Never rejects. Callers that load data before an AI call check it first.
   */
  async switchedOn(): Promise<boolean> {
    return this.aiSwitch ? this.aiSwitch.isEnabled() : true;
  }

  /** Asks the usage service; an error is logged and reported as `error`. */
  private async checkCeiling(
    feature: AiFeature,
  ): Promise<'under' | 'over' | 'error'> {
    try {
      return (await this.usage.isOverDailyLimit()) ? 'over' : 'under';
    } catch (error) {
      this.logUnexpected('ai_ceiling_check_failed', feature, error);
      return 'error';
    }
  }

  /** A failed log write is logged and never changes the result. */
  private async record(entry: AiUsageRecord): Promise<void> {
    try {
      await this.usage.record(entry);
    } catch (error) {
      this.logUnexpected('ai_usage_log_failed', entry.feature, error);
    }
  }

  /** Logs only the event, the feature and the error name: never a body or message. */
  private logUnexpected(
    event: string,
    feature: AiFeature,
    error: unknown,
  ): void {
    this.logger.warn({
      event,
      feature,
      error: error instanceof Error ? error.name : 'unknown',
    });
  }

  /**
   * Turns a reply into a value, or null when it is unusable: blank content, a
   * reply cut short by `max_tokens`, text that is not a JSON object, or an
   * object that `validate` rejects. The caller retries on null.
   */
  private readReply<T>(
    content: string,
    finishReason: string,
    validate: (parsed: unknown) => T | null,
  ): { value: T } | null {
    // Only a reply that ended by itself counts. `length` (cut short),
    // `insufficient_system_resource`, `aborted` and anything else are retried.
    if (content.trim() === '' || finishReason !== 'stop') {
      return null;
    }

    const parsed = parseJsonObject(content);
    if (parsed === null) {
      return null;
    }

    let value: T | null;
    try {
      value = validate(parsed);
    } catch {
      value = null;
    }
    return value === null ? null : { value };
  }
}
