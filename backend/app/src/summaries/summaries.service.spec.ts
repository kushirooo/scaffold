import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { ScriptedAiClient } from '../../test/support/scripted-ai-client.js';
import type { AiUsageService } from '../ai/ai-usage.service.js';
import { AiService } from '../ai/ai.service.js';
import { SummariesService } from './summaries.service.js';

function setup(realAi?: AiService) {
  const now = new Date();
  const project = {
    id: 'project-1',
    name: 'North Site',
    status: 'ACTIVE',
    updatedAt: now,
    endDate: new Date('2028-01-01'),
    budget: new Prisma.Decimal('125000.00'),
    owner: { id: 'pm-1', fullName: 'Project Manager' },
  };
  const prisma = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    $transaction: vi.fn(),
    project: { findFirst: vi.fn().mockResolvedValue(project) },
    task: { findMany: vi.fn().mockResolvedValue([]) },
    milestone: { findMany: vi.fn().mockResolvedValue([]) },
    projectDelayLog: { findMany: vi.fn().mockResolvedValue([]) },
    expense: { findMany: vi.fn().mockResolvedValue([]) },
    aiSummary: {
      count: vi.fn().mockResolvedValue(0),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation(async ({ data }) => ({
        id: 'summary-1',
        ...data,
        createdAt: now,
      })),
    },
    notification: { create: vi.fn().mockResolvedValue({}) },
  };
  const ai = { enabled: false, generateJson: vi.fn() };
  prisma.$transaction.mockImplementation((run) => run(prisma));
  const budgets = {
    figures: vi.fn().mockResolvedValue({
      total: new Prisma.Decimal('125000.00'),
      approved: new Prisma.Decimal('1000.00'),
      pending: new Prisma.Decimal('250.00'),
      spent: new Prisma.Decimal('1250.00'),
      remaining: new Prisma.Decimal('123750.00'),
      alertLevel: 'NONE',
    }),
  };
  const service = new SummariesService(
    prisma as never,
    (realAi ?? ai) as never,
    budgets as never,
    {
      getOrThrow: (key: string) =>
        key === 'APP_TIMEZONE' ? 'Asia/Kuala_Lumpur' : 'configured-test-model',
    } as never,
  );
  return { service, prisma, ai, budgets, project };
}

function realAi(client: ScriptedAiClient) {
  return new AiService(
    client,
    {
      record: async () => undefined,
      isOverDailyLimit: async () => false,
    } as unknown as AiUsageService,
    new ConfigService({
      JWT_SECRET: 'unit-test-jwt-secret-with-at-least-32-chars',
    }),
  );
}

const manager = {
  id: 'pm-1',
  email: 'pm@example.test',
  fullName: 'Project Manager',
  role: 'PROJECT_MANAGER',
} as const;

describe('SummariesService', () => {
  const now = new Date('2026-12-28T04:00:00Z');
  const baseline = {
    periodEnd: new Date('2026-12-28T00:00:00Z'),
    snapshot: {
      budget: 125000,
      status: 'ACTIVE',
      endDate: '2028-01-01',
      alertLevel: 'NONE',
      milestones: [],
      overdueTaskIds: [],
    },
  };
  const milestone = {
    id: 'm',
    name: 'Roof',
    targetDate: new Date('2026-12-27'),
    createdAt: new Date('2026-12-20'),
    updatedAt: new Date('2026-12-20'),
    tasks: [],
  };

  it('reports a budget-only change and skips a second unchanged daily run', async () => {
    const { service, prisma } = setup();
    prisma.aiSummary.findFirst.mockResolvedValue({
      ...baseline,
      snapshot: { ...baseline.snapshot, budget: 100000 },
    });
    expect(await service.generateDaily('project-1', now)).toBeTruthy();
    expect(
      prisma.aiSummary.create.mock.calls[0][0].data.bullets[0],
    ).toMatchObject({
      area: 'BUDGET',
      text: expect.stringContaining('100000.00 to RM 125000.00'),
    });
    prisma.aiSummary.findFirst.mockResolvedValue(baseline);
    expect(await service.generateDaily('project-1', now)).toBeNull();
    expect(prisma.notification.create).toHaveBeenCalledOnce();
  });

  it('leads with concrete budget risk when AI is disabled', async () => {
    const { service, prisma, budgets } = setup();
    budgets.figures.mockResolvedValue({
      ...(await budgets.figures()),
      alertLevel: 'BELOW_10',
      remaining: new Prisma.Decimal(500),
    });
    prisma.task.findMany.mockResolvedValue([
      {
        id: 'a',
        createdAt: new Date(),
        title: 'Site',
        dueDate: new Date('2030-01-01'),
        status: 'PENDING',
      },
    ]);
    prisma.aiSummary.findFirst.mockResolvedValue({
      periodEnd: new Date(Date.now() - 3600000),
      snapshot: baseline.snapshot,
    });
    const risks = await service.generate(manager, 'project-1', 'RISKS');
    const general = await service.generate(manager, 'project-1', 'GENERAL');
    expect(risks.data.bullets[0]).toMatchObject({
      area: 'BUDGET',
      text: expect.stringContaining('BELOW_10'),
    });
    expect(risks.data.bullets).not.toEqual(general.data.bullets);
  });

  it('repairs missing AI areas without exceeding five bullets or losing evidence', async () => {
    const { service, prisma, ai } = setup();
    prisma.task.findMany.mockResolvedValue([
      {
        id: 'a',
        createdAt: new Date(),
        title: 'Site',
        dueDate: new Date('2030-01-01'),
        status: 'PENDING',
      },
    ]);
    prisma.milestone.findMany.mockResolvedValue([
      { ...milestone, createdAt: new Date() },
    ]);
    prisma.projectDelayLog.findMany.mockResolvedValue([
      { category: 'RESOURCE_SHORTAGE' },
    ]);
    ai.enabled = true;
    ai.generateJson.mockImplementation(({ data, validate }) => ({
      ok: true,
      model: 'scripted',
      value: validate({
        bullets: ['A', 'B', 'C', 'D', 'E'].map((text) => ({
          text: 'Task ' + text,
          area: 'TASKS',
          reason: 'Activity',
          evidence: [
            data.facts.find((f: { type: string }) => f.type === 'TASK').id,
          ],
        })),
      }),
    }));
    const { data } = await service.generate(manager, 'project-1', 'DELAYS');
    expect(data.source).toBe('AI');
    const params = ai.generateJson.mock.calls[0][0];
    expect(params).toMatchObject({
      model: 'configured-test-model',
      maxTokens: 700,
      projectId: 'project-1',
    });
    expect(Object.keys(params.data).sort()).toEqual([
      'facts',
      'focus',
      'periodEnd',
      'periodStart',
      'task',
    ]);
    expect(data.facts).toEqual(params.data.facts);
    expect(data.bullets).toHaveLength(5);
    expect(data.bullets[0].area).toBe('DELAYS');
    expect(data.bullets.some((b) => b.area === 'MILESTONES')).toBe(true);
    for (const bullet of data.bullets) {
      expect(bullet.text.length).toBeLessThanOrEqual(200);
      expect(
        bullet.evidence.every((id) => data.facts.some((f) => f.id === id)),
      ).toBe(true);
    }
  });

  it.each(['completed', 'overdue', 'alert', 'delay', 'status', 'tasks'])(
    'detects %s events from the previous snapshot',
    async (kind) => {
      const { service, prisma, project, budgets } = setup();
      const snapshot = {
        ...baseline.snapshot,
        milestones: [
          {
            id: 'm',
            targetDate: '2026-12-27',
            isOverdue: false,
            isCompleted: false,
          },
        ],
      };
      prisma.aiSummary.findFirst.mockResolvedValue({ ...baseline, snapshot });
      if (kind === 'completed')
        prisma.milestone.findMany.mockResolvedValue([
          { ...milestone, tasks: [{ status: 'COMPLETED', completedAt: now }] },
        ]);
      if (kind === 'overdue')
        prisma.milestone.findMany.mockResolvedValue([milestone]);
      if (kind === 'alert')
        budgets.figures.mockResolvedValue({
          ...(await budgets.figures()),
          alertLevel: 'BELOW_25',
        });
      if (kind === 'delay')
        prisma.projectDelayLog.findMany.mockResolvedValue([
          { category: 'EXTERNAL_FACTOR' },
        ]);
      if (kind === 'status') project.status = 'ON_HOLD';
      if (kind === 'tasks')
        prisma.task.findMany.mockResolvedValue(
          [1, 2, 3].map((id) => ({
            id: String(id),
            title: 'Site',
            dueDate: new Date('2026-12-27'),
            status: 'PENDING',
          })),
        );
      expect(await service.generateEvent(project.id, now)).toBeTruthy();
      expect(prisma.aiSummary.create.mock.calls[0][0].data).toMatchObject({
        trigger: 'EVENT',
        triggerReason: expect.any(String),
      });
      expect(prisma.notification.create).toHaveBeenCalledOnce();
    },
  );

  it('skips repeated overdue items, the three-hour cooldown and a fourth event in one local day', async () => {
    const { service, prisma } = setup();
    prisma.aiSummary.findFirst.mockResolvedValue({
      ...baseline,
      snapshot: { ...baseline.snapshot, overdueTaskIds: ['1'] },
    });
    prisma.task.findMany.mockResolvedValue(
      [1, 2, 3].map((id) => ({
        id: String(id),
        title: 'Site',
        dueDate: new Date('2026-12-27'),
        status: 'PENDING',
      })),
    );
    expect(await service.generateEvent('project-1', now)).toBeNull();
    prisma.projectDelayLog.findMany.mockResolvedValue([
      { category: 'EXTERNAL_FACTOR' },
    ]);
    expect(
      await service.generateEvent(
        'project-1',
        new Date('2026-12-28T02:59:59Z'),
      ),
    ).toBeNull();
    prisma.aiSummary.count.mockResolvedValue(3);
    expect(await service.generateEvent('project-1', now)).toBeNull();
    expect(prisma.aiSummary.count).toHaveBeenCalledWith({
      where: {
        projectId: 'project-1',
        trigger: 'EVENT',
        periodEnd: { gte: new Date('2026-12-27T16:00:00Z') },
      },
    });
    expect(prisma.aiSummary.create).not.toHaveBeenCalled();
  });

  it('keeps milestone and budget changes visible alongside five new tasks', async () => {
    const { service, prisma } = setup();
    const now = new Date();
    prisma.task.findMany.mockResolvedValue(
      Array.from({ length: 5 }, (_, i) => ({
        id: String(i),
        title: 'Foundation ' + i,
        status: 'PENDING',
        createdAt: now,
        dueDate: new Date('2030-01-01'),
        updatedAt: now,
        assignee: { fullName: 'A' },
      })),
    );
    prisma.milestone.findMany.mockResolvedValue([
      {
        id: 'm',
        name: 'Roof',
        createdAt: now,
        updatedAt: now,
        targetDate: new Date('2030-01-01'),
        tasks: [],
      },
    ]);
    prisma.aiSummary.findFirst.mockResolvedValue({
      periodEnd: new Date(now.getTime() - 3600000),
      facts: [
        {
          type: 'BUDGET',
          text: 'Budget for "North Site": total RM 100000.00.',
        },
      ],
      snapshot: {
        budget: 100000,
        status: 'ACTIVE',
        endDate: '2028-01-01',
        alertLevel: 'NONE',
        milestones: [],
        overdueTaskIds: [],
      },
    });
    const { data } = await service.generate(manager, 'project-1', 'GENERAL');
    expect(data.bullets.map((b) => b.area)).toEqual(
      expect.arrayContaining(['TASKS', 'MILESTONES', 'BUDGET']),
    );
    expect(data.bullets.find((b) => b.area === 'BUDGET')?.text).toContain(
      '125000.00',
    );
  });

  it('keeps only changed areas in the fallback and does not notify the requester', async () => {
    const { service, prisma, ai, budgets } = setup();
    prisma.aiSummary.findFirst.mockResolvedValue({
      periodEnd: new Date(Date.now() - 3600000),
      snapshot: { ...baseline.snapshot, budget: 10000 },
    });
    const { data } = await service.generate(manager, 'project-1', 'GENERAL');
    expect(data.source).toBe('RULES');
    expect(data.bullets.map((b) => b.area)).toEqual(['BUDGET']);
    expect(data.facts.some((fact) => fact.type === 'BUDGET')).toBe(true);
    expect(budgets.figures).toHaveBeenCalledOnce();
    expect(ai.generateJson).not.toHaveBeenCalled();
    expect(prisma.notification.create).not.toHaveBeenCalled();
    expect(prisma.aiSummary.create).toHaveBeenCalledOnce();
  });

  it.each(['GENERAL', 'PROGRESS', 'RISKS', 'DELAYS', 'BUDGET'] as const)(
    'saves one timestamped no-activity bullet for %s without contacting AI',
    async (focus) => {
      const { service, ai, prisma } = setup();
      ai.enabled = true;
      const { data } = await service.generate(manager, 'project-1', focus);
      expect(data.source).toBe('RULES');
      expect(data.bullets).toHaveLength(1);
      expect(data.bullets[0].text).toMatch(
        /^No new activity since \d{4}-\d{2}-\d{2} \d{2}:\d{2}\.$/,
      );
      expect(data.facts).toContainEqual(
        expect.objectContaining({
          id: data.bullets[0].evidence[0],
          type: 'PROJECT',
        }),
      );
      expect(ai.generateJson).not.toHaveBeenCalled();
      expect(prisma.notification.create).not.toHaveBeenCalled();
    },
  );

  it('accepts short supported replies for small changes and rejects unsupported numbers', async () => {
    const { service, prisma, ai } = setup();
    prisma.projectDelayLog.findMany.mockResolvedValue([
      { category: 'SCOPE_CHANGE', explanation: 'access' },
    ]);
    ai.enabled = true;
    ai.generateJson.mockImplementation(({ data, validate }) => {
      const bullet = {
        text: 'A delay was logged.',
        area: 'DELAYS',
        reason: 'Scope changed.',
        evidence: [
          data.facts.find((f: { type: string }) => f.type === 'DELAY_LOG').id,
        ],
      };
      expect(
        validate({
          bullets: [{ ...bullet, reason: 'There were 763 delays.' }],
        }),
      ).toBeNull();
      expect(
        validate({ bullets: [{ ...bullet, evidence: ['F999'] }] }),
      ).toBeNull();
      return {
        ok: true,
        model: 'scripted',
        value: validate({ bullets: [bullet] }),
      };
    });
    const { data } = await service.generate(manager, 'project-1', 'DELAYS');
    expect(data.source).toBe('AI');
    expect(data.bullets).toHaveLength(1);
    expect(data.facts.length).toBeGreaterThan(1);
  });

  it('requires three distinct bullets when there are at least three change facts', async () => {
    const { service, prisma, ai } = setup();
    prisma.projectDelayLog.findMany.mockResolvedValue([
      { category: 'SCOPE_CHANGE', explanation: 'abc' },
      { category: 'TECHNICAL_ISSUE', explanation: 'def' },
    ]);
    ai.enabled = true;
    ai.generateJson.mockImplementation(({ data, validate }) => {
      const bullet = {
        text: 'Delays were logged.',
        area: 'DELAYS',
        reason: 'Changes.',
        evidence: [data.facts[1].id],
      };
      expect(
        validate({ bullets: [bullet, { ...bullet, text: 'Scope changed.' }] }),
      ).toBeNull();
      expect(validate({ bullets: [bullet, bullet, bullet] })).toBeNull();
      return { ok: false, reason: 'FAILED' };
    });
    const { data } = await service.generate(manager, 'project-1', 'GENERAL');
    expect(ai.generateJson).toHaveBeenCalledOnce();
    expect(data.source).toBe('RULES');
  });

  it('counts only saved manual summaries since local midnight before contacting AI', async () => {
    const { service, prisma, ai } = setup();
    ai.enabled = true;
    prisma.aiSummary.count.mockResolvedValue(10);
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-28T16:01:00Z'));
      await expect(
        service.generate(manager, 'project-1', 'GENERAL'),
      ).rejects.toMatchObject({ status: 429 });
      expect(prisma.aiSummary.count).toHaveBeenCalledWith({
        where: {
          projectId: 'project-1',
          trigger: 'MANUAL',
          createdAt: { gte: new Date('2026-12-28T16:00:00Z') },
        },
      });
      expect(ai.generateJson).not.toHaveBeenCalled();
      expect(prisma.aiSummary.create).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends the contract request shape and no safety check', async () => {
    const client = new ScriptedAiClient().queueJson({ bullets: [] });
    const { service, prisma } = setup(realAi(client));
    prisma.projectDelayLog.findMany.mockResolvedValue([
      { category: 'SCOPE_CHANGE', explanation: 'access' },
    ]);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await service.generate(manager, 'project-1', 'GENERAL');
    const request = client.chatRequests[0];
    expect(request).toMatchObject({
      feature: 'SUMMARY',
      thinking: { type: 'disabled' },
      temperature: 0.2,
      timeoutMs: 20000,
      maxTokens: 700,
    });
    expect(request.safetyCheck).toBeUndefined();
    vi.restoreAllMocks();
  });

  it.each([
    ['an empty reply', ''],
    ['a blank reply', '   '],
    ['empty JSON', '{}'],
  ])('falls back to rules after %s twice', async (_name, content) => {
    const client = new ScriptedAiClient()
      .queueContent(content)
      .queueContent(content);
    const { service, prisma } = setup(realAi(client));
    prisma.projectDelayLog.findMany.mockResolvedValue([
      { category: 'SCOPE_CHANGE', explanation: 'access' },
    ]);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { data } = await service.generate(manager, 'project-1', 'GENERAL');
    expect(client.chatRequests).toHaveLength(2);
    expect(data.source).toBe('RULES');
    expect(data.model).toBeNull();
    vi.restoreAllMocks();
  });

  it('stores at most five bullets from a seven-bullet reply', async () => {
    const { service, prisma, ai } = setup();
    prisma.task.findMany.mockResolvedValue([
      {
        id: 'a',
        createdAt: new Date(),
        title: 'Site',
        dueDate: new Date('2030-01-01'),
        status: 'PENDING',
      },
    ]);
    ai.enabled = true;
    ai.generateJson.mockImplementation(({ data, validate }) => ({
      ok: true,
      model: 'scripted',
      value: validate({
        bullets: ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((text) => ({
          text: 'Task ' + text,
          area: 'TASKS',
          reason: 'Activity',
          evidence: [
            data.facts.find((f: { type: string }) => f.type === 'TASK').id,
          ],
        })),
      }),
    }));
    const { data } = await service.generate(manager, 'project-1', 'GENERAL');
    expect(data.source).toBe('AI');
    expect(data.bullets).toHaveLength(5);
    expect(data.bullets.map((b) => b.text)).toEqual(
      ['A', 'B', 'C', 'D', 'E'].map((t) => 'Task ' + t),
    );
    expect(prisma.aiSummary.create.mock.calls[0][0].data.bullets).toHaveLength(
      5,
    );
  });

  it('cites the single PROJECT fact when nothing changed', async () => {
    const { service } = setup();
    const { data } = await service.generate(manager, 'project-1', 'GENERAL');
    expect(data.facts.filter((f) => f.type === 'PROJECT')).toHaveLength(1);
    expect(data.bullets).toHaveLength(1);
    expect(data.bullets[0].text).toMatch(/^No new activity since /);
    expect(data.bullets[0].evidence).toEqual([
      data.facts.find((f) => f.type === 'PROJECT')!.id,
    ]);
  });

  it('trims the focus and rejects the role before checking the focus', async () => {
    const { service, prisma } = setup();
    const { data } = await service.generate(manager, 'project-1', ' RISKS ');
    expect(data.focus).toBe('RISKS');
    await expect(
      service.generate(manager, 'project-1', 'nope'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.generate({ ...manager, role: 'VIEWER' } as never, 'p', 'nope'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.aiSummary.create).toHaveBeenCalledTimes(1);
  });

  it('rejects non-manager users before reading project data', async () => {
    const { service, prisma } = setup();

    await expect(
      service.generate(
        { ...manager, role: 'WORKER' } as never,
        'project-1',
        'GENERAL',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.project.findFirst).not.toHaveBeenCalled();
  });

  it('hides projects owned by another manager', async () => {
    const { service, prisma } = setup();
    prisma.project.findFirst.mockResolvedValue(null);

    await expect(
      service.generate(manager, 'project-1', 'GENERAL'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.aiSummary.create).not.toHaveBeenCalled();
  });
});
