import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiFeature, AiOutcome } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AiChatUsage } from './ai-client.js';
import { startOfDayInTimeZone } from './day-start.js';

export interface AiUsageRecord {
  feature: AiFeature;
  /** `ocr` for the OCR API. */
  model: string;
  projectId?: string | null;
  usage?: AiChatUsage;
  latencyMs: number;
  outcome: AiOutcome;
}

/**
 * One `AiRequestLog` row per provider call (Sprint 3 §5.8), and the daily token
 * ceiling (§5.7). A row never holds the prompt, the reply, the key or who asked.
 */
@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async record(entry: AiUsageRecord): Promise<void> {
    try {
      await this.prisma.aiRequestLog.create({
        data: {
          feature: entry.feature,
          model: entry.model,
          projectId: entry.projectId ?? null,
          promptTokens: entry.usage?.promptTokens ?? 0,
          cacheHitTokens: entry.usage?.cacheHitTokens ?? 0,
          completionTokens: entry.usage?.completionTokens ?? 0,
          latencyMs: Math.max(0, Math.round(entry.latencyMs)),
          outcome: entry.outcome,
        },
      });
    } catch (error) {
      // A failed log write must not fail the feature. Only the feature and
      // the error name are logged, never any request data.
      this.logger.warn({
        event: 'ai_usage_log_failed',
        feature: entry.feature,
        error: error instanceof Error ? error.name : 'unknown',
      });
    }
  }

  /** Prompt plus completion tokens logged since today began in `APP_TIMEZONE`. */
  async tokensUsedToday(now: Date = new Date()): Promise<number> {
    const since = startOfDayInTimeZone(
      this.config.getOrThrow<string>('APP_TIMEZONE'),
      now,
    );
    const total = await this.prisma.aiRequestLog.aggregate({
      where: { createdAt: { gte: since } },
      _sum: { promptTokens: true, completionTokens: true },
    });

    return (total._sum.promptTokens ?? 0) + (total._sum.completionTokens ?? 0);
  }

  /** True when today's tokens have reached `AI_DAILY_TOKEN_LIMIT`. */
  async isOverDailyLimit(now: Date = new Date()): Promise<boolean> {
    const limit = this.config.getOrThrow<number>('AI_DAILY_TOKEN_LIMIT');
    return (await this.tokensUsedToday(now)) >= limit;
  }
}
