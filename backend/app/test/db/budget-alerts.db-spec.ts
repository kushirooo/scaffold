import { ConfigService } from '@nestjs/config';
import { BudgetAlertService } from '../../src/budget/budget-alert.service.js';
import { BudgetSummaryService } from '../../src/budget/budget-summary.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import {
  createTestPrismaService,
  resetTestDatabase,
} from './support/test-database.js';

describe('US09 budget alerts (real PostgreSQL)', () => {
  let prisma: PrismaService;
  let summaries: BudgetSummaryService;
  let alerts: BudgetAlertService;
  let userId: string;
  let projectId: string;

  async function spend(amount: string): Promise<string> {
    const expense = await prisma.expense.create({
      data: {
        projectId,
        description: 'Alert db spec',
        amount,
        expenseDate: new Date('2026-12-10T00:00:00.000Z'),
        category: 'MATERIALS',
        status: 'PENDING',
        submittedBy: userId,
        submittedByName: 'Db Spec PM',
      },
    });
    return expense.id;
  }

  async function alertsSent() {
    return prisma.notification.findMany({
      where: { projectId, type: 'BUDGET_ALERT' },
      orderBy: { createdAt: 'asc' },
    });
  }

  async function storedLevel(): Promise<string | undefined> {
    const row = await prisma.budgetAlertState.findUnique({
      where: { projectId },
    });
    return row?.level;
  }

  beforeAll(() => {
    prisma = createTestPrismaService();
    const config = new ConfigService({ APP_TIMEZONE: 'Asia/Kuala_Lumpur' });
    summaries = new BudgetSummaryService(prisma, config);
    alerts = new BudgetAlertService(prisma, summaries);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
    const user = await prisma.user.create({
      data: {
        email: 'alerts-db-spec@rafconsult.test',
        fullName: 'Db Spec PM',
        role: 'PROJECT_MANAGER',
      },
    });
    userId = user.id;
    const project = await prisma.project.create({
      data: {
        name: 'Alert db spec',
        description: 'Fixture',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2027-03-01T00:00:00.000Z'),
        budget: '100000.00',
        ownerId: userId,
      },
    });
    projectId = project.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('sends one notification when two runs cross 25% together', async () => {
    await spend('76000.00');

    const results = await Promise.all([
      alerts.evaluate(projectId),
      alerts.evaluate(projectId),
    ]);

    expect([...results].sort()).toEqual(['raised', 'unchanged']);
    const sent = await alertsSent();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      userId,
      title: 'Budget alert',
      message:
        'Alert db spec: less than 25% of the budget is left (RM 24,000.00 of RM 100,000.00).',
    });
    expect(await storedLevel()).toBe('BELOW_25');
  });

  it('sends one EXHAUSTED notification for a jump from NONE', async () => {
    expect(await storedLevel()).toBeUndefined();
    await spend('100000.00');

    expect(await alerts.evaluate(projectId)).toBe('raised');

    const sent = await alertsSent();
    expect(sent).toHaveLength(1);
    expect(sent[0].message).toBe(
      'Alert db spec: the budget is used up (RM 0.00 left of RM 100,000.00).',
    );
    expect(await storedLevel()).toBe('EXHAUSTED');
    // The same level again sends nothing.
    expect(await alerts.evaluate(projectId)).toBe('unchanged');
    expect(await alertsSent()).toHaveLength(1);
  });

  it('stays silent while the level falls, then alerts again when it rises', async () => {
    const big = await spend('100000.00');
    expect(await alerts.evaluate(projectId)).toBe('raised');
    expect(await alertsSent()).toHaveLength(1);

    // EXHAUSTED -> BELOW_10 is a step down: stored, nothing sent.
    await prisma.expense.update({
      where: { id: big },
      data: { amount: '95000.00' },
    });
    expect(await alerts.evaluate(projectId)).toBe('lowered');
    expect(await storedLevel()).toBe('BELOW_10');

    // Down to NONE, still silent.
    await prisma.expense.delete({ where: { id: big } });
    expect(await alerts.evaluate(projectId)).toBe('lowered');
    expect(await storedLevel()).toBe('NONE');
    expect(await alertsSent()).toHaveLength(1);

    // Above 25% again: a new alert.
    await spend('76000.00');
    expect(await alerts.evaluate(projectId)).toBe('raised');
    const sent = await alertsSent();
    expect(sent).toHaveLength(2);
    expect(sent[1].message).toBe(
      'Alert db spec: less than 25% of the budget is left (RM 24,000.00 of RM 100,000.00).',
    );
    expect(await storedLevel()).toBe('BELOW_25');
  });

  it('never lowers a level with a stale sum when two runs interleave', async () => {
    await spend('76000.00');

    // Run A reads its figures, then is held back before it can use them.
    const original = summaries.figures.bind(summaries);
    let reachedFigures: () => void = () => undefined;
    const figuresRead = new Promise<void>((resolve) => {
      reachedFigures = resolve;
    });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(summaries, 'figures').mockImplementationOnce(async (...args) => {
      const figures = await original(...args);
      reachedFigures();
      await gate;
      return figures;
    });

    const runA = alerts.evaluate(projectId);
    await figuresRead;

    // Meanwhile another expense commits and run B sees 4,000 left (BELOW_10).
    await spend('20000.00');
    const runB = alerts.evaluate(projectId);
    // Without the row lock B finishes here; with it, B waits for A.
    await new Promise((resolve) => setTimeout(resolve, 300));
    release();
    await Promise.all([runA, runB]);

    const sent = await alertsSent();
    expect(
      sent.filter((row) => row.message.includes('less than 10%')),
    ).toHaveLength(1);
    expect(await storedLevel()).toBe('BELOW_10');
    // Nothing is left to raise or lower.
    expect(await alerts.evaluate(projectId)).toBe('unchanged');
    expect(
      (await alertsSent()).filter((row) =>
        row.message.includes('less than 10%'),
      ),
    ).toHaveLength(1);
  });

  it('skips an archived project and a missing one', async () => {
    await spend('100000.00');
    await prisma.project.update({
      where: { id: projectId },
      data: { isArchived: true, archivedAt: new Date() },
    });

    expect(await alerts.evaluate(projectId)).toBe('skipped');
    expect(await alerts.evaluate('00000000-0000-4000-8000-000000000000')).toBe(
      'skipped',
    );
    expect(await storedLevel()).toBeUndefined();
    expect(await alertsSent()).toHaveLength(0);
  });
});
