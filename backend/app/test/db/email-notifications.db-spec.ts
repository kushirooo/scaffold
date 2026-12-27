import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ConfigService } from '@nestjs/config';
import { EmailNotificationsService } from '../../src/email-notifications/email-notifications.service.js';
import { milestoneCompleteNotification } from '../../src/email-notifications/notification-messages.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import {
  createTestPrismaService,
  resetTestDatabase,
} from './support/test-database.js';

const MIGRATION = fileURLToPath(
  new URL(
    '../../prisma/migrations/20261227110000_us21_email_notifications/migration.sql',
    import.meta.url,
  ),
);

describe('US21 email notifications (real PostgreSQL)', () => {
  let prisma: PrismaService;
  let service: EmailNotificationsService;
  let userIds: string[];
  let projectId: string;

  beforeAll(() => {
    prisma = createTestPrismaService();
    service = new EmailNotificationsService(
      prisma,
      new ConfigService({ APP_TIMEZONE: 'Asia/Kuala_Lumpur' }),
    );
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
    await prisma.notificationKey.deleteMany();
    const owner = await prisma.user.create({
      data: {
        email: 'us21-owner@rafconsult.test',
        fullName: 'Db Spec PM',
        role: 'PROJECT_MANAGER',
      },
    });
    const worker = await prisma.user.create({
      data: {
        email: 'us21-worker@rafconsult.test',
        fullName: 'Db Spec Worker',
        role: 'WORKER',
      },
    });
    userIds = [owner.id, worker.id];
    const project = await prisma.project.create({
      data: {
        name: 'US21 db spec',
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
    await prisma.$disconnect();
  });

  const built = milestoneCompleteNotification({
    milestoneName: 'Foundation',
    projectName: 'US21 db spec',
    projectId: '',
  });

  it('creates one set of notifications for a key, even for concurrent runs', async () => {
    const key = 'milestone-complete:db-spec:2027-01-14';
    const runs = await Promise.all(
      Array.from({ length: 4 }, () =>
        service.createOnce(key, projectId, userIds, built),
      ),
    );

    expect(runs.sort()).toEqual([0, 0, 0, 2]);
    expect(await prisma.notification.count({ where: { projectId } })).toBe(2);
    expect(await prisma.notificationKey.count({ where: { key } })).toBe(1);

    // A later run of the same key creates nothing.
    expect(await service.createOnce(key, projectId, userIds, built)).toBe(0);
    expect(await prisma.notification.count({ where: { projectId } })).toBe(2);
  });

  it('stores no key when there is nobody to notify', async () => {
    const key = 'deadline:task:nobody:2027-01-14';
    expect(await service.createOnce(key, projectId, [], built)).toBe(0);
    expect(await prisma.notificationKey.count({ where: { key } })).toBe(0);
    expect(await service.createOnce(key, projectId, userIds, built)).toBe(2);
  });

  it('rolls the key back when the notifications fail', async () => {
    const key = 'milestone-complete:rollback:2027-01-14';
    const missingUser = '00000000-0000-4000-8000-000000000000';
    await expect(
      service.createOnce(key, projectId, [missingUser], built),
    ).rejects.toThrow();
    expect(await prisma.notificationKey.count({ where: { key } })).toBe(0);
  });

  it('allows one outbox row per notification', async () => {
    const notification = await prisma.notification.create({
      data: {
        userId: userIds[1],
        projectId,
        type: 'TASK_ASSIGNED',
        title: 'New task assigned',
        message: 'Message',
        link: '/projects/x/tasks/y',
      },
    });
    const row = {
      userId: userIds[1],
      toEmail: 'us21-worker@rafconsult.test',
      topic: 'TASK_ASSIGNED' as const,
      notificationId: notification.id,
      subject: 'Subject',
      textBody: 'Text',
      htmlBody: '<p>Text</p>',
    };
    await prisma.emailOutbox.create({ data: row });

    await expect(
      prisma.emailOutbox.create({ data: row }),
    ).rejects.toMatchObject({ code: 'P2002' });
    // Rows without a notification (announcements) are not limited.
    await prisma.emailOutbox.create({
      data: { ...row, notificationId: null },
    });
    await prisma.emailOutbox.create({
      data: { ...row, notificationId: null },
    });
    expect(await prisma.emailOutbox.count()).toBe(3);
  });

  it('starts with no processed time and a null link on older rows', async () => {
    const notification = await prisma.notification.create({
      data: {
        userId: userIds[0],
        projectId,
        type: 'BUDGET_ALERT',
        title: 'Budget alert',
        message: 'Message',
      },
    });
    expect(notification.link).toBeNull();
    expect(notification.emailProcessedAt).toBeNull();
  });

  it('backfills email_processed_at right after the column is added', () => {
    const sql = readFileSync(MIGRATION, 'utf8');
    const addColumn = sql.indexOf('ADD COLUMN     "email_processed_at"');
    const backfill = sql.indexOf(
      'UPDATE notifications SET email_processed_at = created_at;',
    );
    expect(addColumn).toBeGreaterThan(-1);
    expect(backfill).toBeGreaterThan(addColumn);
    // A new enum value must not be used in the migration that adds it.
    expect(sql).not.toMatch(/INSERT INTO "?notifications|SET type/);
  });
});
