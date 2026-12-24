import { type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SummariesService } from '../src/summaries/summaries.service.js';
import {
  DAILY_SUMMARIES_JOB,
  EVENT_SUMMARIES_JOB,
} from '../src/summaries/daily-summaries.job.js';

describe('US10 activity summaries (e2e)', () => {
  let app: INestApplication<App>;
  let db: PrismaService;
  let projectId: string;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app, module.get(ConfigService));
    await app.init();
    db = app.get(PrismaService);
  });

  afterAll(async () => {
    if (projectId) await db.project.delete({ where: { id: projectId } });
    await app?.close();
  });

  it('saves daily coverage, skips unchanged activity and sends the event digest to the PM', async () => {
    const jobs = app.get(SchedulerRegistry);
    expect(jobs.getCronJob(DAILY_SUMMARIES_JOB)).toBeDefined();
    expect(jobs.getCronJob(EVENT_SUMMARIES_JOB)).toBeDefined();
    const client = request.agent(app.getHttpServer());
    const login = await client
      .post('/auth/login')
      .set(CSRF_HEADER, '1')
      .send({
        email: 'pm@rafconsult.test',
        password: process.env.SEED_PASSWORD,
      })
      .expect(200);
    const ownerId = login.body.user.id;
    const project = await db.project.create({
      data: {
        name: 'US10 Site',
        description: 'Test',
        ownerId,
        startDate: new Date('2026-01-01'),
        endDate: new Date('2030-01-01'),
        budget: 10000,
      },
    });
    projectId = project.id;
    const url = '/projects/' + projectId + '/ai-summaries';
    const invalid = await client
      .post(url)
      .set(CSRF_HEADER, '1')
      .send({ focus: 'UNKNOWN' })
      .expect(400);
    expect(invalid.body).toMatchObject({
      code: 'INVALID_FOCUS',
      message: 'Select a valid summary focus.',
    });
    const first = await client
      .post(url)
      .set(CSRF_HEADER, '1')
      .send({ focus: 'GENERAL' })
      .expect(201);
    expect(first.body.data).toMatchObject({
      source: 'RULES',
      trigger: 'MANUAL',
      focus: 'GENERAL',
      requestedByName: login.body.user.fullName,
      bullets: [
        {
          area: 'PROJECT',
          text: expect.stringMatching(/^No new activity since /),
        },
      ],
    });
    expect(
      await db.notification.count({
        where: { projectId, type: 'AI_SUMMARY_READY' },
      }),
    ).toBe(0);
    const start = new Date(first.body.data.periodEnd).getTime();
    const after = (hours: number) => new Date(start + hours * 3600000);
    const summaries = app.get(SummariesService);
    expect(await summaries.generateDaily(projectId, after(1))).toBeNull();
    await db.project.update({
      where: { id: projectId },
      data: { budget: 12000 },
    });
    await db.milestone.create({
      data: {
        projectId,
        name: 'Site preparation',
        targetDate: after(96),
        createdAt: after(2),
      },
    });
    await db.task.createMany({
      data: Array.from({ length: 6 }, (_, i) => ({
        projectId,
        title: 'Task ' + i,
        priority: 'HIGH' as const,
        assigneeId: ownerId,
        createdBy: ownerId,
        dueDate: after(72),
        createdAt: after(2),
        completedAt: i === 0 ? after(3) : null,
        status: i === 0 ? ('COMPLETED' as const) : ('PENDING' as const),
      })),
    });
    const daily = await summaries.generateDaily(projectId, after(4));
    expect(daily).toBeTruthy();
    const list = await client.get(url).expect(200);
    const saved = list.body.data.find(
      (row: { id: string }) => row.id === daily,
    );
    expect(saved.trigger).toBe('DAILY');
    expect(saved.bullets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          area: 'TASKS',
          text: expect.stringContaining('6 new, 1 completed'),
        }),
        expect.objectContaining({
          area: 'BUDGET',
          text: expect.stringContaining('12000.00'),
        }),
        expect.objectContaining({
          area: 'MILESTONES',
          text: expect.stringContaining('Site preparation'),
        }),
      ]),
    );
    expect(saved.snapshot).toBeUndefined();
    await db.project.update({
      where: { id: projectId },
      data: { status: 'ON_HOLD' },
    });
    expect(await summaries.generateEvent(projectId, after(5))).toBeNull();
    expect(await summaries.generateDaily(projectId, after(8))).toBeNull();
    const event = await summaries.generateEvent(projectId, after(8));
    expect(event).toBeTruthy();
    expect(await summaries.generateEvent(projectId, after(12))).toBeNull();
    const history = await client.get(url).expect(200);
    expect(history.body.data[0]).toMatchObject({
      id: event,
      trigger: 'EVENT',
      triggerReason: expect.stringContaining('ON_HOLD'),
    });
    const digest = await client.get('/ai-summaries/digest').expect(200);
    expect(digest.body.data).toContainEqual(
      expect.objectContaining({
        projectId,
        summary: expect.objectContaining({ id: event }),
      }),
    );
    expect(
      await db.notification.count({
        where: {
          userId: ownerId,
          projectId,
          type: 'AI_SUMMARY_READY',
          title: 'New project summary',
          message: 'A new summary of US10 Site is ready.',
        },
      }),
    ).toBe(2);
  });

  it('counts persisted manual rows for the local day and serializes the final slot', async () => {
    const client = request.agent(app.getHttpServer());
    const login = await client
      .post('/auth/login')
      .set(CSRF_HEADER, '1')
      .send({
        email: 'pm@rafconsult.test',
        password: process.env.SEED_PASSWORD,
      })
      .expect(200);
    const ownerId = login.body.user.id;
    const project = await db.project.create({
      data: {
        name: 'US10 quota',
        ownerId,
        description: 'test',
        budget: 500,
        startDate: new Date('2026-01-01'),
        endDate: new Date('2030-01-01'),
      },
    });
    const id = project.id;
    try {
      const url = '/projects/' + id + '/ai-summaries';
      const generate = () => client.post(url).set(CSRF_HEADER, '1').send({});
      for (let i = 0; i < 9; i++) await generate().expect(201);
      const pair = await Promise.all([generate(), generate()]);
      expect(pair.map((r) => r.status).sort()).toEqual([201, 429]);
      const capped = await generate().expect(429);
      expect(capped.body.code).toBe('AI_RATE_LIMITED');
      expect(await db.aiSummary.count({ where: { projectId: id } })).toBe(10);
      await db.aiSummary.updateMany({
        where: { projectId: id },
        data: { createdAt: new Date(Date.now() - 86400000) },
      });
      const next = await generate().expect(201);
      expect(next.body.data.focus).toBe('GENERAL');
      const list = await client.get(url).expect(200);
      expect(list.body.data).toHaveLength(10);
      expect(list.body.data[0].id).toBe(next.body.data.id);
      expect(await db.notification.count({ where: { projectId: id } })).toBe(0);
    } finally {
      await db.project.delete({ where: { id } });
    }
  });
});
