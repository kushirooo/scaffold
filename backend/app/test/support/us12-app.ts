import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AI_CLIENT, type AiClient } from '../../src/ai/ai-client.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../../src/auth/auth.types.js';
import { CSRF_HEADER } from '../../src/auth/guards/csrf.guard.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

export const CSRF = { [CSRF_HEADER]: '1' };

export interface Us12App {
  app: INestApplication<App>;
  prisma: PrismaService;
  config: ConfigService;
}

/** The whole app. Without `client`, the key is blank and AI is off. */
export async function createUs12App(client?: AiClient): Promise<Us12App> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (client) builder.overrideProvider(AI_CLIENT).useValue(client);
  const moduleFixture = await builder.compile();
  const app = moduleFixture.createNestApplication<INestApplication<App>>();
  const config = moduleFixture.get(ConfigService);
  configureApp(app, config);
  await app.init();
  return { app, prisma: moduleFixture.get(PrismaService), config };
}

export async function loginAs(
  app: INestApplication<App>,
  email: string,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .set(CSRF)
    .send({ email, password: process.env.SEED_PASSWORD })
    .expect(200);
  const raw = response.headers['set-cookie'];
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const token = cookies.find((cookie) =>
    cookie.startsWith(`${ACCESS_TOKEN_COOKIE}=`),
  );
  if (!token) throw new Error('Login did not set the access cookie');
  return token.split(';', 1)[0];
}

const RUN_NONCE = randomUUID();

/**
 * A PNG signature followed by bytes that depend on `seed` and on this run, so
 * each seed has its own sha256 and a file left over from an earlier run is
 * never reused.
 */
export function pngBytes(seed: number): Buffer {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from(`us12-image-${RUN_NONCE}-${seed}`),
  ]);
}

/** Polls until `read` returns a value, or fails after `timeoutMs`. */
export async function waitFor<T>(
  read: () => Promise<T | null | undefined | false>,
  timeoutMs = 5000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

export function expectError(
  response: request.Response,
  status: number,
  code: string,
  message: string,
): void {
  expect(response.status).toBe(status);
  expect(response.body.code).toBe(code);
  expect(response.body.message).toBe(message);
}
