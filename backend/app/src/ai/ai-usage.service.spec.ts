import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AiUsageService } from './ai-usage.service.js';

function setup(
  options: {
    limit?: number;
    sum?: { promptTokens: number | null; completionTokens: number | null };
  } = {},
) {
  const create = vi.fn(async () => ({}));
  const aggregate = vi.fn(async () => ({
    _sum: options.sum ?? { promptTokens: 0, completionTokens: 0 },
  }));
  const prisma = { aiRequestLog: { create, aggregate } };
  const service = new AiUsageService(
    prisma as unknown as PrismaService,
    new ConfigService({
      APP_TIMEZONE: 'Asia/Kuala_Lumpur',
      AI_DAILY_TOKEN_LIMIT: options.limit ?? 1000,
    }),
  );
  return { service, create, aggregate };
}

describe('AiUsageService.record', () => {
  it('writes one row with the tokens, latency and outcome, and nothing else', async () => {
    const { service, create } = setup();
    await service.record({
      feature: 'SUMMARY',
      model: 'deepseek-flash',
      projectId: 'p-1',
      usage: { promptTokens: 10, cacheHitTokens: 4, completionTokens: 5 },
      latencyMs: 123.6,
      outcome: 'OK',
    });

    expect(create).toHaveBeenCalledWith({
      data: {
        feature: 'SUMMARY',
        model: 'deepseek-flash',
        projectId: 'p-1',
        promptTokens: 10,
        cacheHitTokens: 4,
        completionTokens: 5,
        latencyMs: 124,
        outcome: 'OK',
      },
    });
  });

  it('defaults to zero tokens and no project', async () => {
    const { service, create } = setup();
    await service.record({
      feature: 'RECEIPT_OCR',
      model: 'ocr',
      latencyMs: 5,
      outcome: 'TIMEOUT',
    });

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        projectId: null,
        promptTokens: 0,
        cacheHitTokens: 0,
        completionTokens: 0,
      }),
    });
  });

  it('never throws when the log write fails', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { service, create } = setup();
    create.mockRejectedValueOnce(new Error('db down'));

    await expect(
      service.record({
        feature: 'SUMMARY',
        model: 'm',
        latencyMs: 1,
        outcome: 'OK',
      }),
    ).resolves.toBeUndefined();
    vi.restoreAllMocks();
  });
});

describe('AiUsageService daily ceiling', () => {
  it('sums prompt and completion tokens since the start of today in APP_TIMEZONE', async () => {
    const { service, aggregate } = setup({
      sum: { promptTokens: 700, completionTokens: 150 },
    });

    const used = await service.tokensUsedToday(
      new Date('2026-12-23T02:46:31Z'),
    );

    expect(used).toBe(850);
    expect(aggregate).toHaveBeenCalledWith({
      where: { createdAt: { gte: new Date('2026-12-22T16:00:00.000Z') } },
      _sum: { promptTokens: true, completionTokens: true },
    });
  });

  it('counts an empty day as zero', async () => {
    const { service } = setup({
      sum: { promptTokens: null, completionTokens: null },
    });
    await expect(service.tokensUsedToday()).resolves.toBe(0);
  });

  it('is under the limit just below it', async () => {
    const { service } = setup({
      limit: 1000,
      sum: { promptTokens: 600, completionTokens: 399 },
    });
    await expect(service.isOverDailyLimit()).resolves.toBe(false);
  });

  it('is over the limit when tokens reach it exactly, or pass it', async () => {
    await expect(
      setup({
        limit: 1000,
        sum: { promptTokens: 600, completionTokens: 400 },
      }).service.isOverDailyLimit(),
    ).resolves.toBe(true);
    await expect(
      setup({
        limit: 1000,
        sum: { promptTokens: 2000, completionTokens: 1 },
      }).service.isOverDailyLimit(),
    ).resolves.toBe(true);
  });
});
