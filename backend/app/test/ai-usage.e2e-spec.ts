import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.types.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
// Marks the rows this spec seeds so cleanup never touches anything else.
const MODEL = 'e2e-ai-usage';

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

interface UsageBody {
  data: {
    aiEnabled: boolean;
    creditCheck: string;
    credit: unknown;
    usage: {
      tokensToday: number;
      dailyLimit: number;
      percentOfLimit: number;
      callsToday: number;
      byFeature: { feature: string; calls: number; tokens: number }[];
    };
  };
}

describe('GET /ai/usage (e2e harness blanks the key)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  async function login(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .set(CSRF)
      .send({ email, password: PASSWORD })
      .expect(200);
    const raw = response.headers['set-cookie'];
    const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const token = cookies.find((cookie) =>
      cookie.startsWith(`${ACCESS_TOKEN_COOKIE}=`),
    );
    if (!token) throw new Error('Login did not set the access cookie');
    return token.split(';', 1)[0] as string;
  }

  async function usage(cookie: string): Promise<UsageBody['data']> {
    const response = await request(app.getHttpServer())
      .get('/ai/usage')
      .set('Cookie', cookie)
      .expect(200);
    expect(Object.keys(response.body)).toEqual(['data']);
    return (response.body as UsageBody).data;
  }

  const forFeature = (data: UsageBody['data'], feature: string) =>
    data.usage.byFeature.find((entry) => entry.feature === feature) ?? {
      calls: 0,
      tokens: 0,
    };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication<INestApplication<App>>();
    configureApp(app, moduleFixture.get(ConfigService));
    await app.init();
    prisma = moduleFixture.get(PrismaService);
  });

  afterEach(async () => {
    await prisma.aiRequestLog.deleteMany({ where: { model: MODEL } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives an admin AI off, no credit and usage counted from the log', async () => {
    const cookie = await login('admin@rafconsult.test');
    const before = await usage(cookie);
    expect(before.aiEnabled).toBe(false);
    expect(before.creditCheck).toBe('NOT_SET_UP');
    expect(before.credit).toBeNull();

    const row = (
      feature: 'SUMMARY' | 'ASSISTANT',
      promptTokens: number,
      completionTokens: number,
      createdAt?: Date,
    ) => ({
      feature,
      model: MODEL,
      promptTokens,
      completionTokens,
      latencyMs: 10,
      outcome: 'OK' as const,
      createdAt,
    });
    await prisma.aiRequestLog.createMany({
      data: [
        row('SUMMARY', 100, 50),
        row('SUMMARY', 10, 5),
        row('ASSISTANT', 200, 100),
        // Two days old: not today, so not counted.
        row('SUMMARY', 9000, 9000, new Date(Date.now() - 48 * 3600_000)),
      ],
    });

    const after = await usage(cookie);
    expect(after.usage.dailyLimit).toBe(before.usage.dailyLimit);
    expect(after.usage.tokensToday - before.usage.tokensToday).toBe(465);
    expect(after.usage.callsToday - before.usage.callsToday).toBe(3);
    const summary = forFeature(after, 'SUMMARY');
    const summaryBefore = forFeature(before, 'SUMMARY');
    expect(summary.calls - summaryBefore.calls).toBe(2);
    expect(summary.tokens - summaryBefore.tokens).toBe(165);
    const assistant = forFeature(after, 'ASSISTANT');
    const assistantBefore = forFeature(before, 'ASSISTANT');
    expect(assistant.calls - assistantBefore.calls).toBe(1);
    expect(assistant.tokens - assistantBefore.tokens).toBe(300);
    expect(after.usage.percentOfLimit).toBe(
      Math.round((after.usage.tokensToday / after.usage.dailyLimit) * 1000) /
        10,
    );
  });

  it.each([
    'pm@rafconsult.test',
    'worker@rafconsult.test',
    'viewer@rafconsult.test',
  ])('returns 403 FORBIDDEN_ROLE to %s', async (email) => {
    const cookie = await login(email);
    const response = await request(app.getHttpServer())
      .get('/ai/usage')
      .set('Cookie', cookie)
      .expect(403);
    expect(response.body.code).toBe('FORBIDDEN_ROLE');
    expect(response.body.message).toBe(
      'You do not have permission to do this.',
    );
  });

  it('returns 401 UNAUTHENTICATED without a cookie', async () => {
    const response = await request(app.getHttpServer())
      .get('/ai/usage')
      .expect(401);
    expect(response.body.code).toBe('UNAUTHENTICATED');
  });
});
