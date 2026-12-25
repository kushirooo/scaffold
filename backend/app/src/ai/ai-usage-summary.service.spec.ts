import { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { AiUsageService } from './ai-usage.service.js';
import { AiUsageSummaryService } from './ai-usage-summary.service.js';

function setup(tokens: number, groups: unknown[]) {
  const groupBy = vi.fn().mockResolvedValue(groups);
  const service = new AiUsageSummaryService(
    { aiRequestLog: { groupBy } } as unknown as PrismaService,
    new ConfigService({
      APP_TIMEZONE: 'Asia/Kuala_Lumpur',
      AI_DAILY_TOKEN_LIMIT: 1_000_000,
    }),
    {
      tokensUsedToday: vi.fn().mockResolvedValue(tokens),
    } as unknown as AiUsageService,
  );
  return { service, groupBy };
}

describe('AiUsageSummaryService', () => {
  it('counts calls and tokens per feature since the start of today', async () => {
    const { service, groupBy } = setup(12_400, [
      {
        feature: 'ASSISTANT',
        _count: { _all: 3 },
        _sum: { promptTokens: 5000, completionTokens: 1000 },
      },
      {
        feature: 'SUMMARY',
        _count: { _all: 2 },
        _sum: { promptTokens: 4000, completionTokens: 2400 },
      },
    ]);

    const result = await service.today(new Date('2026-05-10T04:00:00Z'));

    expect(result).toEqual({
      tokensToday: 12_400,
      dailyLimit: 1_000_000,
      percentOfLimit: 1.2,
      callsToday: 5,
      byFeature: [
        { feature: 'SUMMARY', calls: 2, tokens: 6400 },
        { feature: 'ASSISTANT', calls: 3, tokens: 6000 },
      ],
    });
    expect(groupBy.mock.calls[0]?.[0].where.createdAt.gte).toEqual(
      new Date('2026-05-09T16:00:00Z'),
    );
  });

  it('is all zero when nothing was logged', async () => {
    const { service } = setup(0, []);
    expect(await service.today()).toMatchObject({
      tokensToday: 0,
      percentOfLimit: 0,
      callsToday: 0,
      byFeature: [],
    });
  });
});
