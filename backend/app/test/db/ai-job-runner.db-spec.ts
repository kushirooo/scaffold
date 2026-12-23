import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiJobRunner } from '../../src/ai/ai-job-runner.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { resolveTestDatabaseUrl } from './support/test-database.js';

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A client with a pool of only 2 connections and a short pool timeout. */
function smallPoolPrisma(): PrismaService {
  const url = new URL(resolveTestDatabaseUrl());
  url.searchParams.set('connection_limit', '2');
  url.searchParams.set('pool_timeout', '5');
  return new PrismaService(new ConfigService({ DATABASE_URL: url.toString() }));
}

function runnerFor(prisma: PrismaService, enabled = true): AiJobRunner {
  return new AiJobRunner(
    prisma,
    new ConfigService({ AI_JOBS_ENABLED: enabled }),
  );
}

describe('AiJobRunner lease row (real PostgreSQL)', () => {
  let prisma: PrismaService;

  beforeAll(() => {
    prisma = smallPoolPrisma();
  });

  beforeEach(async () => {
    await prisma.aiJobLock.deleteMany();
  });

  afterAll(async () => {
    await prisma.aiJobLock.deleteMany();
    await prisma.$disconnect();
  });

  it('lets exactly one of three concurrent runs go, while the job queries a 2-connection pool', async () => {
    const runner = runnerFor(prisma);
    let running = 0;
    let maxRunning = 0;
    // The job makes real queries through the same small pool.
    const job = async () => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      for (let i = 0; i < 4; i += 1) {
        await prisma.aiRequestLog.count();
        await sleep(100);
      }
      running -= 1;
    };

    const results = await Promise.all([
      runner.run('db-spec-same', job),
      runner.run('db-spec-same', job),
      runner.run('db-spec-same', job),
    ]);

    expect([...results].sort()).toEqual([
      'ran',
      'skipped-locked',
      'skipped-locked',
    ]);
    expect(maxRunning).toBe(1);

    // The lease was released: the next run goes.
    await expect(
      runner.run('db-spec-same', async () => undefined),
    ).resolves.toBe('ran');
  });

  it('does not exhaust the pool: other queries still work while a job runs', async () => {
    const runner = runnerFor(prisma);
    let release: () => void = () => undefined;
    const holding = new Promise<void>((resolve) => {
      release = resolve;
    });

    const running = runner.run('db-spec-pool', async () => {
      await holding;
    });
    await sleep(100);

    // Both pool connections are free while the job runs.
    await Promise.all([
      prisma.aiRequestLog.count(),
      prisma.aiRequestLog.count(),
    ]);
    const lock = await prisma.aiJobLock.findUnique({
      where: { name: 'db-spec-pool' },
    });
    expect(lock?.lockedUntil.getTime()).toBeGreaterThan(
      Date.now() + 25 * 60 * 1000,
    );

    release();
    await expect(running).resolves.toBe('ran');
  });

  it('does not block a different job name', async () => {
    const runner = runnerFor(prisma);

    const first = runner.run('db-spec-a', () => sleep(300));
    await sleep(100);
    const second = runner.run('db-spec-b', async () => undefined);

    await expect(second).resolves.toBe('ran');
    await expect(first).resolves.toBe('ran');
  });

  it('frees the lease after the job, so lockedUntil is now or earlier', async () => {
    const runner = runnerFor(prisma);
    await runner.run('db-spec-free', async () => undefined);

    const lock = await prisma.aiJobLock.findUniqueOrThrow({
      where: { name: 'db-spec-free' },
    });
    expect(lock.lockedUntil.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it('takes over an expired lease and gives the old owner no way to free the new one', async () => {
    const oldOwner = randomUUID();
    await prisma.aiJobLock.create({
      data: {
        name: 'db-spec-expired',
        owner: oldOwner,
        lockedUntil: new Date(Date.now() - 60_000),
      },
    });

    const runner = runnerFor(prisma);
    let ownerDuringJob: string | undefined;
    const result = await runner.run('db-spec-expired', async () => {
      ownerDuringJob = (
        await prisma.aiJobLock.findUniqueOrThrow({
          where: { name: 'db-spec-expired' },
        })
      ).owner;
    });

    expect(result).toBe('ran');
    expect(ownerDuringJob).toBeDefined();
    expect(ownerDuringJob).not.toBe(oldOwner);
  });

  it('skips while another owner holds an unexpired lease, and leaves it alone', async () => {
    const otherOwner = randomUUID();
    const lockedUntil = new Date(Date.now() + 10 * 60_000);
    await prisma.aiJobLock.create({
      data: { name: 'db-spec-held', owner: otherOwner, lockedUntil },
    });

    const job = vi.fn(async () => undefined);
    await expect(runnerFor(prisma).run('db-spec-held', job)).resolves.toBe(
      'skipped-locked',
    );
    expect(job).not.toHaveBeenCalled();

    const lock = await prisma.aiJobLock.findUniqueOrThrow({
      where: { name: 'db-spec-held' },
    });
    expect(lock.owner).toBe(otherOwner);
    expect(lock.lockedUntil.getTime()).toBe(lockedUntil.getTime());
  });

  it('releases the lease when the job throws', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const runner = runnerFor(prisma);

    await expect(
      runner.run('db-spec-throws', async () => {
        throw new Error('job exploded');
      }),
    ).resolves.toBe('failed');
    await expect(
      runner.run('db-spec-throws', async () => undefined),
    ).resolves.toBe('ran');
    vi.restoreAllMocks();
  });

  it('skips when AI_JOBS_ENABLED is false, without writing a lease', async () => {
    const job = vi.fn(async () => undefined);
    await expect(
      runnerFor(prisma, false).run('db-spec-off', job),
    ).resolves.toBe('skipped-disabled');
    expect(job).not.toHaveBeenCalled();
    expect(await prisma.aiJobLock.count()).toBe(0);
  });

  it('writes AiRequestLog rows (migration applied)', async () => {
    const row = await prisma.aiRequestLog.create({
      data: {
        feature: 'SUMMARY',
        model: 'deepseek-flash',
        promptTokens: 10,
        completionTokens: 5,
        latencyMs: 1,
        outcome: 'OK',
      },
    });
    expect(row.cacheHitTokens).toBe(0);
    await prisma.aiRequestLog.delete({ where: { id: row.id } });
  });
});
