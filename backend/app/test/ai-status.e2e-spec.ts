import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AiAvailabilityService } from '../src/ai/ai-availability.service.js';
import { AI_CLIENT, AiProviderError } from '../src/ai/ai-client.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.types.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { ScriptedAiClient } from './support/scripted-ai-client.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const SEEDED_ACCOUNTS = [
  'admin@rafconsult.test',
  'pm@rafconsult.test',
  'worker@rafconsult.test',
  'viewer@rafconsult.test',
];

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

function accessCookie(response: request.Response): string {
  const raw = response.headers['set-cookie'];
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const token = cookies.find((cookie) =>
    cookie.startsWith(`${ACCESS_TOKEN_COOKIE}=`),
  );
  if (!token) {
    throw new Error(`Login did not set the ${ACCESS_TOKEN_COOKIE} cookie`);
  }
  return token.split(';', 1)[0] as string;
}

async function bootApp(
  scripted?: ScriptedAiClient,
): Promise<{ app: INestApplication<App>; config: ConfigService }> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (scripted) {
    builder.overrideProvider(AI_CLIENT).useValue(scripted);
  }
  const moduleFixture: TestingModule = await builder.compile();
  const app = moduleFixture.createNestApplication<INestApplication<App>>();
  const config = moduleFixture.get(ConfigService);
  configureApp(app, config);
  await app.init();
  return { app, config };
}

async function login(
  app: INestApplication<App>,
  email: string,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .set(CSRF)
    .send({ email, password: PASSWORD })
    .expect(200);
  return accessCookie(response);
}

describe('GET /ai/status with AI off (e2e harness blanks the key)', () => {
  let app: INestApplication<App>;
  let config: ConfigService;

  beforeAll(async () => {
    ({ app, config } = await bootApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it('boots with a blank key and AI jobs off', () => {
    expect(config.get('DEEPSEEK_API_KEY')).toBe('');
    expect(config.get('AI_JOBS_ENABLED')).toBe(false);
  });

  it.each(SEEDED_ACCOUNTS)('returns enabled:false to %s', async (email) => {
    const cookie = await login(app, email);

    const response = await request(app.getHttpServer())
      .get('/ai/status')
      .set('Cookie', cookie)
      .expect(200);

    expect(response.body).toEqual({
      data: { enabled: false, state: 'NOT_SET_UP', reason: null },
    });
  });

  it('returns 401 UNAUTHENTICATED without a cookie', async () => {
    const response = await request(app.getHttpServer())
      .get('/ai/status')
      .expect(401);

    expect(response.body.code).toBe('UNAUTHENTICATED');
  });

  it('returns 401 for a garbage cookie', async () => {
    await request(app.getHttpServer())
      .get('/ai/status')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=not-a-token`)
      .expect(401);
  });
});

describe('GET /ai/status with a scripted AI client', () => {
  let app: INestApplication<App>;
  let scripted: ScriptedAiClient;

  beforeAll(async () => {
    scripted = new ScriptedAiClient();
    ({ app } = await bootApp(scripted));
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns enabled:true and makes no provider call', async () => {
    const cookie = await login(app, 'pm@rafconsult.test');

    const response = await request(app.getHttpServer())
      .get('/ai/status')
      .set('Cookie', cookie)
      .expect(200);

    expect(response.body).toEqual({
      data: { enabled: true, state: 'ON', reason: null },
    });
    expect(scripted.chatRequests).toHaveLength(0);
    expect(scripted.ocrRequests).toHaveLength(0);
  });

  it('reveals a provider fault only to an administrator', async () => {
    const status = app.get(AiAvailabilityService);
    status.failed(
      new AiProviderError('http', 'test', { retryable: false, status: 401 }),
      false,
    );
    try {
      for (const role of ['admin', 'pm', 'worker']) {
        const cookie = await login(app, role + '@rafconsult.test');
        const response = await request(app.getHttpServer())
          .get('/ai/status')
          .set('Cookie', cookie)
          .expect(200);
        expect(response.body.data).toEqual({
          enabled: true,
          state: 'UNAVAILABLE',
          reason: role === 'admin' ? 'KEY_REJECTED' : null,
        });
      }
    } finally {
      status.succeeded();
    }
  });

  it('returns only the public availability fields: no key, URL or model', async () => {
    const cookie = await login(app, 'worker@rafconsult.test');

    const response = await request(app.getHttpServer())
      .get('/ai/status')
      .set('Cookie', cookie)
      .expect(200);

    expect(Object.keys(response.body)).toEqual(['data']);
    expect(Object.keys(response.body.data)).toEqual([
      'enabled',
      'state',
      'reason',
    ]);

    const raw = JSON.stringify(response.body).toLowerCase();
    for (const forbidden of ['key', 'url', 'model', 'deepseek', 'https://']) {
      expect(raw).not.toContain(forbidden);
    }
  });
});
