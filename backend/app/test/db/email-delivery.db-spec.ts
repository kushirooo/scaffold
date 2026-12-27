import { ConfigService } from '@nestjs/config';
import { EmailService } from '../../src/email/email.service.js';
import {
  EmailSendError,
  type EmailMessage,
  type EmailSender,
} from '../../src/email/email-sender.js';
import { EmailBridgeService } from '../../src/email-notifications/email-bridge.service.js';
import { EmailCleanupJob } from '../../src/email-notifications/email-cleanup.job.js';
import { EmailLinksService } from '../../src/email-notifications/email-links.service.js';
import { EmailOutboxSender } from '../../src/email-notifications/email-outbox-sender.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import type { SchedulerRegistry } from '@nestjs/schedule';
import type { AiJobRunner } from '../../src/ai/ai-job-runner.js';
import {
  createTestPrismaService,
  resetTestDatabase,
} from './support/test-database.js';

/** Records every message; `fail` decides which sends throw. */
class ScriptedSender implements EmailSender {
  readonly delivered: EmailMessage[] = [];
  fail: (message: EmailMessage) => Error | undefined = () => undefined;

  async send(message: EmailMessage): Promise<void> {
    // Yield, so two concurrent runs really interleave.
    await new Promise((resolve) => setImmediate(resolve));
    const error = this.fail(message);
    if (error) {
      throw error;
    }
    this.delivered.push(message);
  }
}

const CONFIG = new ConfigService({
  APP_TIMEZONE: 'Asia/Kuala_Lumpur',
  FRONTEND_URL: 'https://portal.rafconsult.test',
  JWT_SECRET: 'db-spec-secret-at-least-32-characters-long',
  MAIL_FROM: 'RAF CONSULT MARS <no-reply@rafconsult.test>',
});

describe('US21 email delivery (real PostgreSQL)', () => {
  let prisma: PrismaService;
  let transport: ScriptedSender;
  let bridge: EmailBridgeService;
  let sender: EmailOutboxSender;
  let workerId: string;
  let projectId: string;

  async function notify(
    overrides: Partial<{
      userId: string;
      type: 'TASK_ASSIGNED' | 'PROJECT_ASSIGNED' | 'BUDGET_ALERT';
      createdAt: Date;
    }> = {},
  ): Promise<string> {
    const notification = await prisma.notification.create({
      data: {
        userId: overrides.userId ?? workerId,
        projectId,
        type: overrides.type ?? 'TASK_ASSIGNED',
        title: 'New task assigned',
        message: 'Someone assigned you "Task" in the project. Due 14 Jan 2027.',
        link: `/projects/${projectId}/tasks/t1`,
        createdAt: overrides.createdAt,
      },
    });
    return notification.id;
  }

  async function queueRows(count: number): Promise<string[]> {
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const row = await prisma.emailOutbox.create({
        data: {
          userId: workerId,
          toEmail: `row-${index}@rafconsult.test`,
          topic: 'TASK_ASSIGNED',
          subject: `Subject ${index}`,
          textBody: 'Text',
          htmlBody: '<p>Html</p>',
          // Distinct, ordered times in the past.
          nextAttemptAt: new Date(Date.now() - (count - index) * 1000),
        },
      });
      ids.push(row.id);
    }
    return ids;
  }

  beforeAll(() => {
    prisma = createTestPrismaService();
    transport = new ScriptedSender();
    bridge = new EmailBridgeService(prisma, new EmailLinksService(CONFIG));
    sender = new EmailOutboxSender(prisma, new EmailService(transport), CONFIG);
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
    await prisma.notificationKey.deleteMany();
    await prisma.announcement.deleteMany();
    transport.delivered.length = 0;
    transport.fail = () => undefined;
    const owner = await prisma.user.create({
      data: {
        email: 'us21-delivery-owner@rafconsult.test',
        fullName: 'Db Spec PM',
        role: 'PROJECT_MANAGER',
      },
    });
    const worker = await prisma.user.create({
      data: {
        email: 'us21-delivery-worker@rafconsult.test',
        fullName: 'Db Spec Worker',
        role: 'WORKER',
      },
    });
    workerId = worker.id;
    const project = await prisma.project.create({
      data: {
        name: 'US21 delivery db spec',
        description: 'Fixture',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2027-03-01T00:00:00.000Z'),
        budget: '1000.00',
        ownerId: owner.id,
      },
    });
    projectId = project.id;
  });

  afterAll(async () => {
    await prisma.notificationKey.deleteMany();
    await prisma.announcement.deleteMany();
    await prisma.$disconnect();
  });

  describe('bridge', () => {
    it('queues one outbox row per notification, even when two runs start together', async () => {
      await Promise.all([notify(), notify(), notify()]);

      const runs = await Promise.all([bridge.run(), bridge.run()]);

      expect(runs.reduce((sum, run) => sum + run.queued, 0)).toBe(3);
      expect(await prisma.emailOutbox.count()).toBe(3);
      expect(
        await prisma.notification.count({ where: { emailProcessedAt: null } }),
      ).toBe(0);
      const rows = await prisma.emailOutbox.findMany();
      expect(rows.every((row) => row.notificationId !== null)).toBe(true);
      expect(new Set(rows.map((row) => row.notificationId)).size).toBe(3);
      // A third run finds nothing to do.
      expect(await bridge.run()).toMatchObject({ queued: 0, skipped: 0 });
    });

    it('renders for the current address and keeps the body out of the result', async () => {
      await notify();
      await prisma.user.update({
        where: { id: workerId },
        data: { email: 'us21-moved@rafconsult.test' },
      });

      await bridge.run();

      const row = await prisma.emailOutbox.findFirstOrThrow();
      expect(row).toMatchObject({
        toEmail: 'us21-moved@rafconsult.test',
        topic: 'TASK_ASSIGNED',
        userId: workerId,
        status: 'QUEUED',
        attempts: 0,
      });
      expect(row.subject).toBe(
        '[MARS] New task assigned · US21 delivery db spec',
      );
      expect(row.htmlBody).toContain('raf-consult-logo.png');
      expect(row.textBody).toContain('/unsubscribe?token=');
    });

    it('skips an inactive user, a topic that is off and a default-off topic', async () => {
      const inactive = await prisma.user.create({
        data: {
          email: 'us21-delivery-inactive@rafconsult.test',
          fullName: 'Inactive',
          role: 'WORKER',
          isActive: false,
        },
      });
      await prisma.emailPreference.create({
        data: { userId: workerId, topic: 'BUDGET_ALERT', enabled: false },
      });
      await notify({ userId: inactive.id });
      await notify({ type: 'BUDGET_ALERT' });
      await notify({ type: 'PROJECT_ASSIGNED' });

      expect(await bridge.run()).toMatchObject({ queued: 0, skipped: 3 });

      expect(await prisma.emailOutbox.count()).toBe(0);
      // Handled, so they are never looked at again.
      expect(
        await prisma.notification.count({ where: { emailProcessedAt: null } }),
      ).toBe(0);
    });

    it('queues a default-off topic once the user turned it on', async () => {
      await prisma.emailPreference.create({
        data: { userId: workerId, topic: 'PROJECT_ASSIGNED', enabled: true },
      });
      await notify({ type: 'PROJECT_ASSIGNED' });

      expect(await bridge.run()).toMatchObject({ queued: 1 });
    });

    it('marks a notification older than 24 hours without an email', async () => {
      const old = await notify({
        createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      });
      const fresh = await notify();

      const result = await bridge.run();

      expect(result).toMatchObject({ queued: 1, expired: 1 });
      expect(
        (await prisma.notification.findUniqueOrThrow({ where: { id: old } }))
          .emailProcessedAt,
      ).not.toBeNull();
      expect(
        await prisma.emailOutbox.count({ where: { notificationId: old } }),
      ).toBe(0);
      expect(
        await prisma.emailOutbox.count({ where: { notificationId: fresh } }),
      ).toBe(1);
    });

    it('takes the oldest 200 and leaves the rest for the next run', async () => {
      await prisma.notification.createMany({
        data: Array.from({ length: 205 }, (_, index) => ({
          userId: workerId,
          projectId,
          type: 'TASK_ASSIGNED' as const,
          title: 'New task assigned',
          message: `Message ${index}`,
          createdAt: new Date(Date.now() - (205 - index) * 1000),
        })),
      });

      expect((await bridge.run()).queued).toBe(200);
      expect((await bridge.run()).queued).toBe(5);
    });

    it('one bad notification does not block the batch', async () => {
      const bad = await notify({
        createdAt: new Date(Date.now() - 2000),
      });
      await notify();
      // An outbox row already holds the first notification, so its insert
      // fails on the unique `notification_id`.
      await prisma.emailOutbox.create({
        data: {
          userId: workerId,
          toEmail: 'us21-delivery-worker@rafconsult.test',
          topic: 'TASK_ASSIGNED',
          notificationId: bad,
          subject: 'Existing',
          textBody: 't',
          htmlBody: 'h',
          status: 'SENT',
        },
      });

      const result = await bridge.run();

      expect(result).toMatchObject({ queued: 1, failed: 1 });
      // The failed one rolled back and stays for the next run.
      expect(
        (
          await prisma.notification.findMany({
            where: { emailProcessedAt: null },
          })
        ).map((row) => row.id),
      ).toEqual([bad]);
    });
  });

  describe('sender', () => {
    it('sends every row once when two runs start together', async () => {
      await queueRows(6);

      const runs = await Promise.all([sender.run(), sender.run()]);

      expect(runs.reduce((sum, run) => sum + run.sent, 0)).toBe(6);
      const to = transport.delivered.map((message) => message.to).sort();
      expect(new Set(to).size).toBe(6);
      expect(to).toHaveLength(6);
      expect(
        await prisma.emailOutbox.count({ where: { status: 'SENT' } }),
      ).toBe(6);
    });

    it('sends the stored body and marks the row SENT', async () => {
      const [id] = await queueRows(1);
      const now = new Date();

      await sender.run(undefined, { now });

      expect(transport.delivered).toEqual([
        {
          to: 'row-0@rafconsult.test',
          subject: 'Subject 0',
          text: 'Text',
          html: '<p>Html</p>',
        },
      ]);
      const row = await prisma.emailOutbox.findUniqueOrThrow({ where: { id } });
      expect(row.status).toBe('SENT');
      expect(row.sentAt?.getTime()).toBe(now.getTime());
      expect(row.lastError).toBeNull();
    });

    it('checks the daily cap before every send, not once per run', async () => {
      await queueRows(5);

      const first = await sender.run(undefined, { dailyCap: 3 });

      expect(first).toMatchObject({ sent: 3, capped: true });
      expect(transport.delivered).toHaveLength(3);
      expect(
        await prisma.emailOutbox.count({ where: { status: 'QUEUED' } }),
      ).toBe(2);

      // The rows stay QUEUED for the rest of the day.
      expect(await sender.run(undefined, { dailyCap: 3 })).toMatchObject({
        sent: 0,
        capped: true,
      });
      // The next day they go (the clock moves a day on).
      const tomorrow = new Date(Date.now() + 25 * 60 * 60 * 1000);
      expect(
        await sender.run(undefined, { dailyCap: 3, now: tomorrow }),
      ).toMatchObject({ sent: 2, capped: false });
    });

    it('does not count a send that failed against the cap', async () => {
      await queueRows(2);
      transport.fail = (message) =>
        message.to === 'row-0@rafconsult.test'
          ? new EmailSendError('boom', 'gmail-api', { statusCode: 503 })
          : undefined;

      const result = await sender.run(undefined, { dailyCap: 1 });

      expect(result).toMatchObject({ sent: 1, retrying: 1 });
    });

    it('retries a 503 after 1, 5, 30 and 120 minutes, then fails on the 5th attempt', async () => {
      const [id] = await queueRows(1);
      transport.fail = () =>
        new EmailSendError('Gmail rejected the message', 'gmail-api', {
          statusCode: 503,
          providerMessage: 'Service unavailable',
        });
      let now = new Date();
      const waits: number[] = [];

      for (let attempt = 1; attempt <= 4; attempt += 1) {
        await sender.run(undefined, { now });
        const row = await prisma.emailOutbox.findUniqueOrThrow({
          where: { id },
        });
        expect(row).toMatchObject({
          status: 'QUEUED',
          attempts: attempt,
          lastError: 'EmailSendError: Service unavailable',
        });
        waits.push((row.nextAttemptAt.getTime() - now.getTime()) / 60_000);
        // Not due yet: a run a minute early does nothing.
        const early = await sender.run(undefined, {
          now: new Date(row.nextAttemptAt.getTime() - 1000),
        });
        expect(early.sent + early.failed + early.retrying).toBe(0);
        now = row.nextAttemptAt;
      }
      expect(waits).toEqual([1, 5, 30, 120]);

      await sender.run(undefined, { now });
      const failed = await prisma.emailOutbox.findUniqueOrThrow({
        where: { id },
      });
      expect(failed).toMatchObject({ status: 'FAILED', attempts: 5 });
    });

    it('fails a permanent 4xx at once; a token failure keeps the attempts and stops the batch', async () => {
      const [permanent, token, untouched] = await queueRows(3);
      transport.fail = (message) =>
        message.to === 'row-0@rafconsult.test'
          ? new EmailSendError('rejected', 'gmail-api', {
              statusCode: 422,
              providerMessage: 'Bad recipient',
            })
          : new EmailSendError('token', 'gmail-api', {
              statusCode: 400,
              stage: 'token',
              providerMessage: 'invalid_grant',
            });
      const now = new Date();

      const result = await sender.run(undefined, { now });

      expect(result).toMatchObject({
        failed: 1,
        retrying: 1,
        tokenFailure: true,
      });
      expect(
        await prisma.emailOutbox.findUniqueOrThrow({
          where: { id: permanent },
        }),
      ).toMatchObject({ status: 'FAILED', attempts: 1 });
      const tokenRow = await prisma.emailOutbox.findUniqueOrThrow({
        where: { id: token },
      });
      expect(tokenRow).toMatchObject({
        status: 'QUEUED',
        attempts: 0,
        lastError: 'EmailSendError: invalid_grant',
      });
      expect(tokenRow.nextAttemptAt.getTime()).toBe(
        now.getTime() + 15 * 60_000,
      );
      // The batch stopped: the third row was not even tried.
      expect(
        await prisma.emailOutbox.findUniqueOrThrow({
          where: { id: untouched },
        }),
      ).toMatchObject({ status: 'QUEUED', attempts: 0, lastError: null });
    });

    it('never fails a row because the OAuth token keeps failing', async () => {
      const [id] = await queueRows(1);
      transport.fail = () =>
        new EmailSendError('token', 'gmail-api', {
          statusCode: 400,
          stage: 'token',
          providerMessage: 'invalid_grant',
        });
      let now = new Date();

      for (let run = 1; run <= 6; run += 1) {
        const result = await sender.run(undefined, { now });
        expect(result.tokenFailure).toBe(true);
        const row = await prisma.emailOutbox.findUniqueOrThrow({
          where: { id },
        });
        expect(row).toMatchObject({ status: 'QUEUED', attempts: 0 });
        expect(row.nextAttemptAt.getTime()).toBe(now.getTime() + 15 * 60_000);
        // Not due for 15 minutes: a run a minute early does nothing.
        const early = await sender.run(undefined, {
          now: new Date(now.getTime() + 14 * 60_000),
        });
        expect(early.tokenFailure).toBe(false);
        expect(early.retrying + early.failed + early.sent).toBe(0);
        now = row.nextAttemptAt;
      }

      // The credentials are fixed: the row goes out at once.
      transport.fail = () => undefined;
      expect((await sender.run(undefined, { now })).sent).toBe(1);
    });

    describe('recipient check before each send', () => {
      async function expectSkipped(id: string): Promise<void> {
        expect(
          await prisma.emailOutbox.findUniqueOrThrow({ where: { id } }),
        ).toMatchObject({
          status: 'FAILED',
          attempts: 0,
          lastError: 'Skipped: recipient inactive or opted out',
        });
        expect(transport.delivered).toHaveLength(0);
      }

      it('fails the row when the user was deactivated after it was queued', async () => {
        const [id] = await queueRows(1);
        await prisma.user.update({
          where: { id: workerId },
          data: { isActive: false },
        });

        const result = await sender.run();

        expect(result).toMatchObject({ sent: 0, skipped: 1 });
        await expectSkipped(id);
      });

      it('fails the row when the user was deleted', async () => {
        const [id] = await queueRows(1);
        await prisma.user.delete({ where: { id: workerId } });

        await sender.run();

        await expectSkipped(id);
      });

      it('fails the row when the topic was turned off', async () => {
        const [id] = await queueRows(1);
        await prisma.emailPreference.create({
          data: { userId: workerId, topic: 'TASK_ASSIGNED', enabled: false },
        });

        await sender.run();

        await expectSkipped(id);
      });

      it('sends when the topic is on by default or by choice', async () => {
        await queueRows(1);
        await prisma.emailPreference.create({
          data: { userId: workerId, topic: 'MILESTONE_UPDATE', enabled: false },
        });

        expect((await sender.run()).sent).toBe(1);
      });
    });

    describe('clock', () => {
      afterEach(() => {
        vi.useRealTimers();
      });

      it('stamps sentAt and the failure wait with the time of the step, not of the run start', async () => {
        const [sentRow, failedRow] = await queueRows(2);
        const start = new Date();
        vi.useFakeTimers({ toFake: ['Date'], now: start });
        const later = new Date(start.getTime() + 60 * 60 * 1000);
        transport.fail = (message) => {
          // The send takes an hour.
          vi.setSystemTime(later);
          return message.to === 'row-1@rafconsult.test'
            ? new EmailSendError('rejected', 'gmail-api', { statusCode: 503 })
            : undefined;
        };

        await sender.run();
        vi.useRealTimers();

        const sent = await prisma.emailOutbox.findUniqueOrThrow({
          where: { id: sentRow },
        });
        expect(sent.sentAt?.getTime()).toBe(later.getTime());
        const failed = await prisma.emailOutbox.findUniqueOrThrow({
          where: { id: failedRow },
        });
        // 1 minute after the failing send, which itself was an hour in.
        expect(failed.nextAttemptAt.getTime()).toBe(later.getTime() + 60_000);
      });
    });

    it('cuts lastError to 300 characters and keeps the address out', async () => {
      const [id] = await queueRows(1);
      transport.fail = () =>
        new EmailSendError('rejected', 'gmail-api', {
          statusCode: 503,
          providerMessage: `row-0@rafconsult.test ${'x'.repeat(500)}`,
        });

      await sender.run();

      const row = await prisma.emailOutbox.findUniqueOrThrow({ where: { id } });
      expect(Array.from(row.lastError ?? '')).toHaveLength(300);
      expect(row.lastError).not.toContain('row-0@');
    });

    it('stops between rows when the signal has fired', async () => {
      await queueRows(3);
      const controller = new AbortController();
      controller.abort();

      expect(await sender.run(controller.signal)).toMatchObject({ sent: 0 });
      expect(transport.delivered).toHaveLength(0);
    });
  });

  describe('cleanup', () => {
    it('deletes SENT after 30 days, FAILED after 90 days and keys after 90 days', async () => {
      const day = 24 * 60 * 60 * 1000;
      const now = new Date();
      const make = (
        status: 'SENT' | 'FAILED' | 'QUEUED',
        ageDays: number,
        label: string,
      ) =>
        prisma.emailOutbox.create({
          data: {
            toEmail: `${label}@rafconsult.test`,
            topic: 'ANNOUNCEMENT',
            subject: label,
            textBody: 't',
            htmlBody: 'h',
            status,
            sentAt:
              status === 'SENT'
                ? new Date(now.getTime() - ageDays * day)
                : null,
            createdAt: new Date(now.getTime() - ageDays * day),
          },
        });
      await make('SENT', 31, 'sent-old');
      await make('SENT', 29, 'sent-new');
      await make('FAILED', 91, 'failed-old');
      await make('FAILED', 89, 'failed-new');
      await make('QUEUED', 200, 'queued-old');
      await prisma.notificationKey.createMany({
        data: [
          { key: 'k-old', createdAt: new Date(now.getTime() - 91 * day) },
          { key: 'k-new', createdAt: new Date(now.getTime() - 89 * day) },
        ],
      });
      const job = new EmailCleanupJob(
        {} as AiJobRunner,
        prisma,
        CONFIG,
        {} as SchedulerRegistry,
      );

      const result = await job.cleanup(undefined, now);

      expect(result).toEqual({ sent: 1, failed: 1, keys: 1 });
      const left = await prisma.emailOutbox.findMany({
        select: { subject: true },
        orderBy: { subject: 'asc' },
      });
      expect(left.map((row) => row.subject)).toEqual([
        'failed-new',
        'queued-old',
        'sent-new',
      ]);
      expect(
        (await prisma.notificationKey.findMany()).map((k) => k.key),
      ).toEqual(['k-new']);
    });
  });
});
