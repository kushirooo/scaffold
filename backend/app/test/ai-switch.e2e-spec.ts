import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AI_CLIENT } from '../src/ai/ai-client.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.types.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { addDays, todayInTimeZone } from '../src/common/date.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ScriptedAiClient } from './support/scripted-ai-client.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PROJECT_NAME = 'AI switch e2e project';
const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';
const TODAY = todayInTimeZone(TIME_ZONE);
const FORBIDDEN = 'You do not have permission to do this.';

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

describe('PATCH /ai/settings, the Admin AI switch (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const scripted = new ScriptedAiClient();
  const cookies: Record<'admin' | 'pm' | 'worker' | 'viewer', string> = {
    admin: '',
    pm: '',
    worker: '',
    viewer: '',
  };
  let projectId: string;

  async function login(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .set(CSRF)
      .send({ email, password: PASSWORD })
      .expect(200);
    const raw = response.headers['set-cookie'];
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const token = list.find((cookie) =>
      cookie.startsWith(`${ACCESS_TOKEN_COOKIE}=`),
    );
    if (!token) throw new Error('Login did not set the access cookie');
    return token.split(';', 1)[0] as string;
  }

  const patch = (cookie: string, body: unknown) =>
    request(app.getHttpServer())
      .patch('/ai/settings')
      .set('Cookie', cookie)
      .set(CSRF)
      .send(body as object);

  const status = (cookie: string) =>
    request(app.getHttpServer()).get('/ai/status').set('Cookie', cookie);

  const analyse = () =>
    request(app.getHttpServer())
      .post(`/projects/${projectId}/delay-analyses`)
      .set('Cookie', cookies.pm)
      .set(CSRF)
      .send({});

  async function resetSwitch(): Promise<void> {
    await prisma.aiSettings.deleteMany();
  }

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AI_CLIENT)
      .useValue(scripted)
      .compile();
    app = moduleFixture.createNestApplication<INestApplication<App>>();
    configureApp(app, moduleFixture.get(ConfigService));
    await app.init();
    prisma = moduleFixture.get(PrismaService);

    cookies.admin = await login('admin@rafconsult.test');
    cookies.pm = await login('pm@rafconsult.test');
    cookies.worker = await login('worker@rafconsult.test');
    cookies.viewer = await login('viewer@rafconsult.test');

    await resetSwitch();
    await prisma.project.deleteMany({ where: { name: PROJECT_NAME } });
    const pm = await prisma.user.findUniqueOrThrow({
      where: { email: 'pm@rafconsult.test' },
    });
    const worker = await prisma.user.findUniqueOrThrow({
      where: { email: 'worker@rafconsult.test' },
    });
    const project = await prisma.project.create({
      data: {
        name: PROJECT_NAME,
        description: 'AI switch coverage.',
        startDate: new Date(`${addDays(TODAY, -60)}T00:00:00.000Z`),
        endDate: new Date(`${addDays(TODAY, 60)}T00:00:00.000Z`),
        budget: 1000,
        ownerId: pm.id,
      },
    });
    projectId = project.id;
    await prisma.task.create({
      data: {
        projectId,
        title: 'Pour slab',
        dueDate: new Date(`${addDays(TODAY, -12)}T00:00:00.000Z`),
        priority: 'MEDIUM',
        assigneeId: worker.id,
        status: 'IN_PROGRESS',
        createdBy: pm.id,
      },
    });
  }, 60_000);

  afterAll(async () => {
    if (prisma) {
      await resetSwitch();
      await prisma.delayAnalysis.deleteMany({ where: { projectId } });
      await prisma.project.deleteMany({ where: { name: PROJECT_NAME } });
    }
    await app?.close();
  }, 30_000);

  beforeEach(() => {
    scripted.clear();
  });

  it('turns AI off for everyone, then back on', async () => {
    expect((await status(cookies.admin).expect(200)).body.data).toEqual({
      enabled: true,
      state: 'ON',
      reason: null,
    });

    const off = await patch(cookies.admin, { enabled: false }).expect(200);
    expect(off.body.message).toBe('AI features turned off.');
    expect(off.body.data).toMatchObject({
      enabled: false,
      updatedByName: expect.any(String),
      updatedAt: expect.any(String),
    });

    // A PM's delay analysis falls back to rules and never calls the provider.
    scripted.queueJson({ explanation: 'Never used.' });
    const rules = await analyse().expect(201);
    expect(rules.body.data.source).toBe('RULES');
    expect(scripted.chatRequests).toHaveLength(0);

    // Admin sees why; everybody else only sees that AI is unavailable.
    expect((await status(cookies.admin).expect(200)).body.data).toEqual({
      enabled: true,
      state: 'UNAVAILABLE',
      reason: 'TURNED_OFF',
    });
    expect((await status(cookies.pm).expect(200)).body.data).toEqual({
      enabled: true,
      state: 'UNAVAILABLE',
      reason: null,
    });

    const usage = await request(app.getHttpServer())
      .get('/ai/usage')
      .set('Cookie', cookies.admin)
      .expect(200);
    expect(usage.body.data.aiSwitch).toMatchObject({
      enabled: false,
      updatedByName: off.body.data.updatedByName,
    });

    scripted.clear();
    const on = await patch(cookies.admin, { enabled: true }).expect(200);
    expect(on.body.message).toBe('AI features turned on.');
    expect(on.body.data.enabled).toBe(true);
    expect((await status(cookies.admin).expect(200)).body.data.state).toBe(
      'ON',
    );

    // The scripted client is called again (the reply is not valid, so the
    // analysis still falls back, but both attempts reached the provider).
    scripted.queueContent('not json').queueContent('not json');
    await analyse().expect(201);
    expect(scripted.chatRequests.length).toBeGreaterThan(0);
  });

  it.each(['pm', 'worker', 'viewer'] as const)(
    'refuses %s with 403 FORBIDDEN_ROLE',
    async (role) => {
      const response = await patch(cookies[role], { enabled: false }).expect(
        403,
      );
      expect(response.body.code).toBe('FORBIDDEN_ROLE');
      expect(response.body.message).toBe(FORBIDDEN);
      // A bad body does not change the answer for a non-Admin.
      await patch(cookies[role], { enabled: 'no' }).expect(403);
      expect((await status(cookies.admin)).body.data.state).toBe('ON');
    },
  );

  it('keeps the settings table to one row (id = 1)', async () => {
    await expect(
      prisma.aiSettings.create({ data: { id: 2, enabled: false } }),
    ).rejects.toThrow();
    expect(await prisma.aiSettings.count({ where: { id: { not: 1 } } })).toBe(
      0,
    );
  });

  it('refuses a request with no sign-in or no CSRF header', async () => {
    await request(app.getHttpServer())
      .patch('/ai/settings')
      .set(CSRF)
      .send({ enabled: false })
      .expect(401);
    await request(app.getHttpServer())
      .patch('/ai/settings')
      .set('Cookie', cookies.admin)
      .send({ enabled: false })
      .expect(403);
  });

  it.each([
    ['empty body', {}],
    ['a string', { enabled: 'false' }],
    ['a number', { enabled: 0 }],
    ['null', { enabled: null }],
    ['an extra field', { enabled: false, extra: 1 }],
    ['an array', [true]],
  ])('rejects %s with 400 VALIDATION_FAILED', async (_name, body) => {
    const response = await patch(cookies.admin, body).expect(400);
    expect(response.body.code).toBe('VALIDATION_FAILED');
    expect(response.body.message).toBe('Choose on or off for the AI features.');
    expect((await status(cookies.admin)).body.data.state).toBe('ON');
  });
});
