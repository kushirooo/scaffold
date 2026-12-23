import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { SummariesService } from './summaries.service.js';

function setup() {
  const now = new Date();
  const project = {
    id: 'project-1',
    name: 'North Site',
    budget: new Prisma.Decimal('125000.00'),
    owner: { id: 'pm-1', fullName: 'Project Manager' },
  };
  const prisma = {
    project: { findFirst: vi.fn().mockResolvedValue(project) },
    task: { findMany: vi.fn().mockResolvedValue([]) },
    milestone: { findMany: vi.fn().mockResolvedValue([]) },
    projectDelayLog: { findMany: vi.fn().mockResolvedValue([]) },
    expense: { findMany: vi.fn().mockResolvedValue([]) },
    aiSummary: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation(async ({ data }) => ({
        id: 'summary-1',
        ...data,
        generatedAt: now,
      })),
    },
    notification: { create: vi.fn().mockResolvedValue({}) },
  };
  const ai = { enabled: false, generateJson: vi.fn() };
  const rateLimiter = { assertAllowed: vi.fn() };
  const budgets = {
    figures: vi.fn().mockResolvedValue({
      total: new Prisma.Decimal('125000.00'),
      approved: new Prisma.Decimal('1000.00'),
      pending: new Prisma.Decimal('250.00'),
      spent: new Prisma.Decimal('1250.00'),
      remaining: new Prisma.Decimal('123750.00'),
    }),
  };
  const service = new SummariesService(
    prisma as never,
    ai as never,
    rateLimiter as never,
    budgets as never,
  );
  return { service, prisma, ai, budgets, project };
}

const manager = {
  id: 'pm-1',
  email: 'pm@example.test',
  fullName: 'Project Manager',
  role: 'PROJECT_MANAGER',
} as const;

describe('SummariesService', () => {
  it('stores a rules fallback with budget facts and notifies the owner', async () => {
    const { service, prisma, ai, budgets } = setup();

    const response = await service.generate(manager, 'project-1', 'GENERAL');

    expect(response.data.source).toBe('RULES');
    expect(response.data.bullets.length).toBeGreaterThanOrEqual(3);
    expect(response.data.bullets.length).toBeLessThanOrEqual(5);
    expect(response.data.facts.some((fact) => fact.type === 'BUDGET')).toBe(
      true,
    );
    expect(budgets.figures).toHaveBeenCalledOnce();
    expect(ai.generateJson).not.toHaveBeenCalled();
    expect(prisma.notification.create).toHaveBeenCalledOnce();
    expect(prisma.aiSummary.create).toHaveBeenCalledOnce();
  });

  it.each(['GENERAL', 'PROGRESS', 'RISKS', 'DELAYS', 'BUDGET'] as const)(
    'returns 3 to 5 evidence-backed fallback bullets for %s focus with no recent activity',
    async (focus) => {
      const { service } = setup();

      const response = await service.generate(manager, 'project-1', focus);

      expect(response.data.source).toBe('RULES');
      expect(response.data.bullets.length).toBeGreaterThanOrEqual(3);
      expect(response.data.bullets.length).toBeLessThanOrEqual(5);
      expect(
        new Set(response.data.bullets.map((bullet) => bullet.text)).size,
      ).toBe(response.data.bullets.length);
      expect(
        response.data.bullets.every((bullet) =>
          bullet.evidence.every((id) =>
            response.data.facts.some((fact) => fact.id === id),
          ),
        ),
      ).toBe(true);
    },
  );

  it('rejects AI output with fewer than three bullets', async () => {
    const { service } = setup();
    const validate = (
      service as unknown as {
        validate(value: unknown): unknown;
      }
    ).validate;

    expect(
      validate.call(service, {
        bullets: [
          {
            text: 'One supported point.',
            area: 'PROJECT',
            reason: 'A reason.',
            evidence: ['F1'],
          },
          {
            text: 'A second supported point.',
            area: 'PROJECT',
            reason: 'A reason.',
            evidence: ['F2'],
          },
        ],
      }),
    ).toBeNull();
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
