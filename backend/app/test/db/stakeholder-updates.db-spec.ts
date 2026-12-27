import { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { ProgressPublisherService } from '../../src/stakeholder-updates/progress-publisher.service.js';
import { StakeholderViewService } from '../../src/stakeholder-updates/stakeholder-view.service.js';
import {
  createTestPrismaService,
  resetTestDatabase,
} from './support/test-database.js';

describe('US13 stakeholder updates (real PostgreSQL)', () => {
  let prisma: PrismaService;
  let publisher: ProgressPublisherService;
  let userId: string;
  let projectId: string;
  let milestoneId: string;

  const TARGET = new Date('2027-06-30T00:00:00.000Z');

  async function approvedShare() {
    return prisma.milestoneShare.create({
      data: {
        milestoneId,
        projectId,
        status: 'APPROVED',
        requestedBy: userId,
        requestedByName: 'Db Spec PM',
        requestedAt: new Date(),
        lastStatus: 'ON_TRACK',
        lastBand: 0,
      },
    });
  }

  beforeAll(() => {
    prisma = createTestPrismaService();
    const config = new ConfigService({ APP_TIMEZONE: 'Asia/Kuala_Lumpur' });
    publisher = new ProgressPublisherService(
      prisma,
      new StakeholderViewService(prisma, config),
    );
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
    const user = await prisma.user.create({
      data: {
        email: 'us13-db-spec@rafconsult.test',
        fullName: 'Db Spec PM',
        role: 'PROJECT_MANAGER',
      },
    });
    userId = user.id;
    const project = await prisma.project.create({
      data: {
        name: 'US13 db spec',
        description: 'Fixture',
        startDate: new Date('2027-01-01T00:00:00.000Z'),
        endDate: new Date('2027-12-31T00:00:00.000Z'),
        budget: '1000.00',
        ownerId: userId,
        members: { create: { userId, role: 'OWNER' } },
      },
    });
    projectId = project.id;
    const milestone = await prisma.milestone.create({
      data: { projectId, name: 'Db milestone', targetDate: TARGET },
    });
    milestoneId = milestone.id;
    await prisma.task.create({
      data: {
        projectId,
        milestoneId,
        title: 'Db task',
        dueDate: TARGET,
        priority: 'MEDIUM',
        assigneeId: userId,
        createdBy: userId,
        status: 'COMPLETED',
        completedAt: new Date(),
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('publishes one update when runs overlap, and keeps the share updatedAt', async () => {
    const before = await approvedShare();

    const results = await Promise.all([
      publisher.evaluate(milestoneId),
      publisher.evaluate(milestoneId),
      publisher.evaluate(milestoneId),
    ]);

    expect(results.filter((kind) => kind !== null)).toEqual(['STATUS_CHANGED']);
    const updates = await prisma.progressUpdate.findMany({
      where: { milestoneId },
    });
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({
      kind: 'STATUS_CHANGED',
      status: 'COMPLETED',
      completionPercent: 100,
      milestoneName: 'Db milestone',
      responsibleName: 'Db Spec PM',
      nextAction: 'Milestone complete.',
      summary: 'Db milestone is complete.',
    });
    const after = await prisma.milestoneShare.findUniqueOrThrow({
      where: { milestoneId },
    });
    expect(after).toMatchObject({ lastStatus: 'COMPLETED', lastBand: 100 });
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
  });

  it('does not publish for a share that is not approved', async () => {
    await prisma.milestoneShare.create({
      data: {
        milestoneId,
        projectId,
        status: 'REJECTED',
        requestedBy: userId,
        requestedByName: 'Db Spec PM',
        requestedAt: new Date(),
        lastStatus: 'ON_TRACK',
        lastBand: 0,
      },
    });
    expect(await publisher.evaluate(milestoneId)).toBeNull();
    expect(await prisma.progressUpdate.count()).toBe(0);
  });

  it('allows one share per milestone and removes shares and updates with the project', async () => {
    await approvedShare();
    await expect(approvedShare()).rejects.toMatchObject({ code: 'P2002' });

    await publisher.evaluate(milestoneId);
    expect(await prisma.progressUpdate.count()).toBe(1);

    await prisma.project.delete({ where: { id: projectId } });
    expect(await prisma.milestoneShare.count()).toBe(0);
    expect(await prisma.progressUpdate.count()).toBe(0);
  });
});
