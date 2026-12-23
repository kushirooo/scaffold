import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { createAiClient } from './ai.module.js';
import { AiService } from './ai.service.js';
import { isAiProviderUrl, skipInstrumentation } from './observe-skip.js';
import type { AiUsageService } from './ai-usage.service.js';

function clientFor(apiKey: string) {
  return createAiClient({
    getOrThrow<T>(key: string): T {
      const values: Record<string, unknown> = {
        NODE_ENV: 'test',
        DEEPSEEK_API_KEY: apiKey,
        DEEPSEEK_BASE_URL: 'https://api.deepseek.com',
      };
      return values[key] as T;
    },
  });
}

describe('skipInstrumentation', () => {
  it('skips the client createAiClient() returns with a key (DeepSeek)', () => {
    expect(skipInstrumentation(clientFor('sk-not-a-real-key'))).toBe(true);
  });

  it('skips the client createAiClient() returns without a key (disabled)', () => {
    expect(skipInstrumentation(clientFor(''))).toBe(true);
  });

  it('skips AiService', () => {
    const service = new AiService(
      clientFor(''),
      {} as unknown as AiUsageService,
      new ConfigService({}),
    );
    expect(skipInstrumentation(service)).toBe(true);
  });

  it('still skips the Prisma client', () => {
    const prisma = new PrismaService(
      new ConfigService({
        DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:5432/none',
      }),
    );
    expect(skipInstrumentation(prisma)).toBe(true);
  });

  it('does not skip other providers or plain values', () => {
    expect(skipInstrumentation(new ConfigService({}))).toBe(false);
    expect(skipInstrumentation({})).toBe(false);
    expect(skipInstrumentation(null)).toBe(false);
    expect(skipInstrumentation('AiService')).toBe(false);
  });
});

describe('isAiProviderUrl', () => {
  it('matches the default DeepSeek base URL and its paths', () => {
    expect(isAiProviderUrl('https://api.deepseek.com', undefined)).toBe(true);
    expect(
      isAiProviderUrl('https://api.deepseek.com/chat/completions', undefined),
    ).toBe(true);
    expect(isAiProviderUrl('https://api.deepseek.com/v1/tools/ocr', '')).toBe(
      true,
    );
  });

  it('follows a configured base URL', () => {
    const base = 'https://proxy.example:8443';
    expect(isAiProviderUrl(`${base}/chat/completions`, base)).toBe(true);
    expect(isAiProviderUrl(`${base}/chat/completions`, `${base}/`)).toBe(true);
    expect(
      isAiProviderUrl('https://api.deepseek.com/chat/completions', base),
    ).toBe(false);
  });

  it('does not match other hosts, including look-alikes', () => {
    expect(isAiProviderUrl('https://api.resend.com/emails', undefined)).toBe(
      false,
    );
    expect(
      isAiProviderUrl('https://api.deepseek.com.evil.example/x', undefined),
    ).toBe(false);
    expect(isAiProviderUrl('http://api.deepseek.com/x', undefined)).toBe(false);
  });

  it('reads DEEPSEEK_BASE_URL from the environment when none is passed', () => {
    const before = process.env.DEEPSEEK_BASE_URL;
    process.env.DEEPSEEK_BASE_URL = 'https://llm.example';
    try {
      expect(isAiProviderUrl('https://llm.example/chat/completions')).toBe(
        true,
      );
      expect(isAiProviderUrl('https://api.deepseek.com/chat/completions')).toBe(
        false,
      );
    } finally {
      if (before === undefined) delete process.env.DEEPSEEK_BASE_URL;
      else process.env.DEEPSEEK_BASE_URL = before;
    }
  });
});
