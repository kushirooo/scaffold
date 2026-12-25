import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiFeature } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { startOfDayInTimeZone } from './day-start.js';
import { AiUsageService } from './ai-usage.service.js';

export interface AiFeatureUsage {
  feature: AiFeature;
  calls: number;
  tokens: number;
}

export interface AiUsageSummary {
  tokensToday: number;
  dailyLimit: number;
  /** Share of the daily ceiling used, to one decimal. */
  percentOfLimit: number;
  callsToday: number;
  byFeature: AiFeatureUsage[];
}

/** Today's AI use, counted from `AiRequestLog` since the day began in `APP_TIMEZONE`. */
@Injectable()
export class AiUsageSummaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly usage: AiUsageService,
  ) {}

  async today(now: Date = new Date()): Promise<AiUsageSummary> {
    const since = startOfDayInTimeZone(
      this.config.getOrThrow<string>('APP_TIMEZONE'),
      now,
    );
    const dailyLimit = this.config.getOrThrow<number>('AI_DAILY_TOKEN_LIMIT');
    const [tokensToday, groups] = await Promise.all([
      this.usage.tokensUsedToday(now),
      this.prisma.aiRequestLog.groupBy({
        by: ['feature'],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
        _sum: { promptTokens: true, completionTokens: true },
      }),
    ]);

    // Listed in the order of the `AiFeature` enum, only features used today.
    const byFeature = Object.values(AiFeature).flatMap((feature) => {
      const group = groups.find((entry) => entry.feature === feature);
      if (!group) return [];
      return [
        {
          feature,
          calls: group._count._all,
          tokens:
            (group._sum.promptTokens ?? 0) + (group._sum.completionTokens ?? 0),
        },
      ];
    });

    return {
      tokensToday,
      dailyLimit,
      percentOfLimit:
        dailyLimit > 0 ? Math.round((tokensToday / dailyLimit) * 1000) / 10 : 0,
      callsToday: byFeature.reduce((sum, entry) => sum + entry.calls, 0),
      byFeature,
    };
  }
}
