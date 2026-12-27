import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../../src/auth/auth.types.js';
import { CSRF_HEADER } from '../../src/auth/guards/csrf.guard.js';
import { addDays, todayInTimeZone } from '../../src/common/date.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { ProgressPublisherService } from '../../src/stakeholder-updates/progress-publisher.service.js';
import { StakeholderUpdatesJob } from '../../src/stakeholder-updates/stakeholder-updates.job.js';
import {
  PublicRateLimiter,
  type PublicRateLimitDecision,
} from '../../src/public/public-rate-limiter.js';

export const CSRF = { [CSRF_HEADER]: '1' };
/** Every project and user this suite creates starts with this. */
export const PREFIX = 'US13 ';
export const OTHER_PM_PREFIX = 'us13-other-pm-';
export const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';
export const TODAY = todayInTimeZone(TIME_ZONE);

export interface Session {
  cookie: string;
  id: string;
  fullName: string;
}

export interface StakeholderWorld {
  app: INestApplication<App>;
  prisma: PrismaService;
  job: StakeholderUpdatesJob;
  publisher: ProgressPublisherService;
  admin: Session;
  secondAdmin: Session;
  pm: Session;
  otherPm: Session;
  worker: Session;
  viewer: Session;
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
  return token.split(';', 1)[0];
}

class OpenRateLimiter extends PublicRateLimiter {
  override record(): PublicRateLimitDecision {
    return 'allowed';
  }
}

async function login(
  app: INestApplication<App>,
  email: string,
): Promise<Session> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .set(CSRF)
    .send({ email, password: process.env.SEED_PASSWORD })
    .expect(200);
  return {
    cookie: accessCookie(response),
    id: response.body.user.id as string,
    fullName: response.body.user.fullName as string,
  };
}

/**
 * Boots the whole app. The public limiter is open unless `realLimiter` is
 * set, so a suite with many public calls cannot trip the 120-a-minute limit.
 */
export async function createWorld(
  options: { realLimiter?: boolean } = {},
): Promise<StakeholderWorld> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (!options.realLimiter) {
    builder.overrideProvider(PublicRateLimiter).useClass(OpenRateLimiter);
  }
  const moduleFixture = await builder.compile();
  const app = moduleFixture.createNestApplication<INestApplication<App>>();
  configureApp(app, moduleFixture.get(ConfigService));
  await app.init();
  const prisma = moduleFixture.get(PrismaService);

  const pm = await login(app, 'pm@rafconsult.test');
  const pmCredential = await prisma.credential.findUniqueOrThrow({
    where: { userId: pm.id },
  });
  await prisma.user.deleteMany({
    where: { email: { startsWith: OTHER_PM_PREFIX } },
  });
  const makeUser = async (
    role: 'PROJECT_MANAGER' | 'ADMIN',
    fullName: string,
  ): Promise<Session> => {
    const email = `${OTHER_PM_PREFIX}${role.toLowerCase()}-${Date.now()}@rafconsult.test`;
    await prisma.user.create({
      data: {
        email,
        fullName,
        role,
        isActive: true,
        credential: { create: { passwordHash: pmCredential.passwordHash } },
      },
    });
    return login(app, email);
  };

  return {
    app,
    prisma,
    job: app.get(StakeholderUpdatesJob),
    publisher: app.get(ProgressPublisherService),
    admin: await login(app, 'admin@rafconsult.test'),
    secondAdmin: await makeUser('ADMIN', 'US13 Second Admin'),
    pm,
    otherPm: await makeUser('PROJECT_MANAGER', 'US13 Other PM'),
    worker: await login(app, 'worker@rafconsult.test'),
    viewer: await login(app, 'viewer@rafconsult.test'),
  };
}

/** Removes everything this suite created, projects first. */
export async function cleanupWorld(world: StakeholderWorld): Promise<void> {
  // Shares, updates, milestones, tasks and members go with their project.
  await world.prisma.project.deleteMany({
    where: { name: { startsWith: PREFIX } },
  });
}

export async function closeWorld(world: StakeholderWorld): Promise<void> {
  await cleanupWorld(world);
  await world.prisma.user.deleteMany({
    where: { email: { startsWith: OTHER_PM_PREFIX } },
  });
  await world.app.close();
}

export interface Api {
  get(path: string, cookie?: string): request.Test;
  send(
    method: 'post' | 'put' | 'delete' | 'patch',
    path: string,
    cookie?: string,
    body?: object,
  ): request.Test;
}

export function api(app: INestApplication<App>): Api {
  return {
    get(path, cookie) {
      const call = request(app.getHttpServer()).get(path);
      return cookie ? call.set('Cookie', cookie) : call;
    },
    send(method, path, cookie, body) {
      let call = request(app.getHttpServer())[method](path).set(CSRF);
      if (cookie) {
        call = call.set('Cookie', cookie);
      }
      return body ? call.send(body) : call;
    },
  };
}

/** A live project owned by the PM, with the PM and the worker as members. */
export async function createProject(
  world: StakeholderWorld,
  name: string,
  options: { ownerId?: string; workerMember?: boolean } = {},
): Promise<string> {
  const ownerId = options.ownerId ?? world.pm.id;
  const project = await world.prisma.project.create({
    data: {
      name: `${PREFIX}${name}`,
      description: 'US13 stakeholder updates coverage.',
      startDate: new Date(`${addDays(TODAY, -30)}T00:00:00.000Z`),
      endDate: new Date(`${addDays(TODAY, 90)}T00:00:00.000Z`),
      budget: 10000,
      ownerId,
      members: {
        create: [
          { userId: ownerId, role: 'OWNER' },
          ...(options.workerMember === false
            ? []
            : [{ userId: world.worker.id, role: 'MEMBER' as const }]),
        ],
      },
    },
  });
  return project.id;
}

export async function createMilestone(
  world: StakeholderWorld,
  projectId: string,
  name: string,
  daysFromToday = 30,
): Promise<string> {
  const milestone = await world.prisma.milestone.create({
    data: {
      projectId,
      name,
      targetDate: new Date(`${addDays(TODAY, daysFromToday)}T00:00:00.000Z`),
    },
  });
  return milestone.id;
}

/** Adds live tasks: `completed` finished ones and `open` pending ones. */
export async function addTasks(
  world: StakeholderWorld,
  projectId: string,
  milestoneId: string,
  counts: { completed: number; open: number },
): Promise<void> {
  const make = (status: 'COMPLETED' | 'PENDING', index: number) => ({
    projectId,
    milestoneId,
    title: `${PREFIX}task ${status} ${index}`,
    dueDate: new Date(`${addDays(TODAY, 20)}T00:00:00.000Z`),
    priority: 'MEDIUM' as const,
    assigneeId: world.worker.id,
    createdBy: world.pm.id,
    status,
    completedAt: status === 'COMPLETED' ? new Date() : null,
  });
  await world.prisma.task.createMany({
    data: [
      ...Array.from({ length: counts.completed }, (_, i) =>
        make('COMPLETED', i),
      ),
      ...Array.from({ length: counts.open }, (_, i) => make('PENDING', i)),
    ],
  });
}

/** Marks every open task of the milestone completed. */
export async function completeOpenTasks(
  world: StakeholderWorld,
  milestoneId: string,
): Promise<void> {
  await world.prisma.task.updateMany({
    where: { milestoneId, status: { not: 'COMPLETED' } },
    data: { status: 'COMPLETED', completedAt: new Date() },
  });
}

/** Share, then approve as `admin`; returns the approved share body. */
export async function shareAndApprove(
  world: StakeholderWorld,
  milestoneId: string,
  details: { nextAction?: string | null; responsibleId?: string | null } = {},
): Promise<{ updatedAt: string }> {
  const client = api(world.app);
  const shared = await client
    .send('put', `/milestones/${milestoneId}/share`, world.pm.cookie, details)
    .expect(201);
  const approved = await client
    .send(
      'post',
      `/milestone-shares/${milestoneId}/approve`,
      world.admin.cookie,
      { expectedUpdatedAt: shared.body.data.updatedAt },
    )
    .expect(200);
  return approved.body.data as { updatedAt: string };
}

/** Runs the job's evaluation for `milestoneIds` only (the e2e database is shared). */
export async function evaluateOnly(
  world: StakeholderWorld,
  milestoneIds: readonly string[],
  signal?: AbortSignal,
  failing?: string,
): Promise<void> {
  const original = world.publisher.evaluate.bind(world.publisher);
  const spy = vi
    .spyOn(world.publisher, 'evaluate')
    .mockImplementation(async (id) => {
      if (!milestoneIds.includes(id)) {
        return null;
      }
      if (id === failing) {
        throw new Error('boom');
      }
      return original(id);
    });
  try {
    await world.job.evaluateAll(signal);
  } finally {
    spy.mockRestore();
  }
}

export interface PublicProject {
  projectId: string;
  name: string;
  health: string;
  milestones: Array<Record<string, unknown>>;
  updates: Array<Record<string, unknown>>;
}

/** Our own projects on the public page, by name. */
export async function publicProjects(
  world: StakeholderWorld,
): Promise<Map<string, PublicProject>> {
  const response = await api(world.app)
    .get('/public/progress-updates')
    .expect(200);
  const projects = response.body.data.projects as PublicProject[];
  return new Map(
    projects
      .filter((project) => project.name.startsWith(PREFIX))
      .map((project) => [project.name, project]),
  );
}

/** The kinds of a milestone's updates, oldest first. */
export async function kindsOf(
  world: StakeholderWorld,
  milestoneId: string,
): Promise<string[]> {
  const rows = await world.prisma.progressUpdate.findMany({
    where: { milestoneId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return rows.map((row) => row.kind);
}

/** A shared and approved milestone in its own project. */
export async function approvedMilestone(
  world: StakeholderWorld,
  name: string,
  tasks: { completed: number; open: number } = { completed: 0, open: 0 },
  days = 30,
): Promise<{ projectId: string; milestoneId: string; updatedAt: string }> {
  const projectId = await createProject(world, name);
  const milestoneId = await createMilestone(world, projectId, name, days);
  await addTasks(world, projectId, milestoneId, tasks);
  const approved = await shareAndApprove(world, milestoneId);
  return { projectId, milestoneId, updatedAt: approved.updatedAt };
}
