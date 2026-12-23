import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service.js';
import {
  AI_JOB_ABORT_MARGIN_MS,
  AI_JOB_LEASE_MS,
  AiJobRunner,
} from './ai-job-runner.js';

beforeEach(() => {
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(enabled: boolean, acquired = true) {
  const queryRaw = vi.fn(async () => (acquired ? [{ name: 'job' }] : []));
  const executeRaw = vi.fn(async () => 1);
  const prisma = {
    $queryRaw: queryRaw,
    $executeRaw: executeRaw,
    $transaction: vi.fn(),
  };
  const runner = new AiJobRunner(
    prisma as unknown as PrismaService,
    new ConfigService({ AI_JOBS_ENABLED: enabled }),
  );
  return { runner, queryRaw, executeRaw, prisma };
}

/** The SQL text and bound values of a tagged-template call. */
function statement(call: unknown[]): { sql: string; values: unknown[] } {
  const [strings, ...values] = call as [TemplateStringsArray, ...unknown[]];
  return { sql: strings.join('?').replace(/\s+/g, ' ').trim(), values };
}

describe('AiJobRunner when AI_JOBS_ENABLED is false', () => {
  it('skips without touching the database or running the job', async () => {
    const { runner, queryRaw, executeRaw } = setup(false);
    const job = vi.fn(async () => undefined);

    await expect(runner.run('daily-summaries', job)).resolves.toBe(
      'skipped-disabled',
    );
    expect(job).not.toHaveBeenCalled();
    expect(queryRaw).not.toHaveBeenCalled();
    expect(executeRaw).not.toHaveBeenCalled();
  });
});

describe('AiJobRunner when AI_JOBS_ENABLED is true', () => {
  it('runs the job once the lease is taken, then releases it', async () => {
    const { runner, queryRaw, executeRaw } = setup(true);
    const order: string[] = [];
    queryRaw.mockImplementation(async () => {
      order.push('acquire');
      return [{ name: 'daily-summaries' }];
    });
    executeRaw.mockImplementation(async () => {
      order.push('release');
      return 1;
    });

    await expect(
      runner.run('daily-summaries', async () => {
        order.push('job');
      }),
    ).resolves.toBe('ran');
    expect(order).toEqual(['acquire', 'job', 'release']);
  });

  it('acquires with one parameterised upsert that only takes over an expired lease', async () => {
    const { runner, queryRaw } = setup(true);
    await runner.run('daily-summaries', async () => undefined);

    const { sql, values } = statement(queryRaw.mock.calls[0] as unknown[]);
    expect(sql).toContain(
      'INSERT INTO ai_job_locks (name, owner, locked_until)',
    );
    expect(sql).toContain('ON CONFLICT (name) DO UPDATE');
    expect(sql).toContain('WHERE ai_job_locks.locked_until < now()');
    expect(sql).toContain('RETURNING name');
    // Name and owner are bound values, never part of the SQL text.
    expect(values[0]).toBe('daily-summaries');
    expect(values[1]).toMatch(/^[0-9a-f-]{36}$/);
    expect(sql).not.toContain('daily-summaries');
    // 30 minute lease.
    expect(values[2]).toBe(30 * 60);
  });

  it('releases with the same owner that acquired', async () => {
    const { runner, queryRaw, executeRaw } = setup(true);
    await runner.run('daily-summaries', async () => undefined);

    const acquire = statement(queryRaw.mock.calls[0] as unknown[]);
    const release = statement(executeRaw.mock.calls[0] as unknown[]);
    expect(release.sql).toContain(
      'UPDATE ai_job_locks SET locked_until = now()',
    );
    expect(release.sql).toContain('WHERE name = ? AND owner = ?::uuid');
    expect(release.values).toEqual(['daily-summaries', acquire.values[1]]);
  });

  it('uses a different owner for every run', async () => {
    const { runner, queryRaw } = setup(true);
    await runner.run('j', async () => undefined);
    await runner.run('j', async () => undefined);

    const owners = queryRaw.mock.calls.map(
      (call) => statement(call as unknown[]).values[1],
    );
    expect(owners[0]).not.toBe(owners[1]);
  });

  it('skips, does not run the job and does not release when the lease is held', async () => {
    const { runner, executeRaw } = setup(true, false);
    const job = vi.fn(async () => undefined);

    await expect(runner.run('daily-summaries', job)).resolves.toBe(
      'skipped-locked',
    );
    expect(job).not.toHaveBeenCalled();
    expect(executeRaw).not.toHaveBeenCalled();
  });

  it('never opens a transaction, so no connection is held while the job runs', async () => {
    const { runner, prisma } = setup(true);
    await runner.run('j', async () => undefined);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('logs a job error, releases the lease and returns failed instead of throwing', async () => {
    const { runner, executeRaw } = setup(true);

    await expect(
      runner.run('daily-summaries', async () => {
        throw new Error('job exploded');
      }),
    ).resolves.toBe('failed');
    expect(executeRaw).toHaveBeenCalledTimes(1);
  });

  it('returns failed instead of throwing when the lease cannot be taken', async () => {
    const { runner, queryRaw } = setup(true);
    queryRaw.mockRejectedValue(new Error('connection refused'));
    const job = vi.fn(async () => undefined);

    await expect(runner.run('x', job)).resolves.toBe('failed');
    expect(job).not.toHaveBeenCalled();
  });

  it('keeps the job result when the release fails', async () => {
    const { runner, executeRaw } = setup(true);
    executeRaw.mockRejectedValue(new Error('db gone'));

    await expect(runner.run('x', async () => undefined)).resolves.toBe('ran');
  });

  it('gives the job an abort signal that fires a minute before the lease ends', async () => {
    vi.useFakeTimers();
    const { runner } = setup(true);
    let signal: AbortSignal | undefined;
    let finish: () => void = () => undefined;

    const running = runner.run('long', (received) => {
      signal = received;
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(
      AI_JOB_LEASE_MS - AI_JOB_ABORT_MARGIN_MS - 1,
    );
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);

    finish();
    await expect(running).resolves.toBe('ran');
  });

  it('never aborts the signal of a job that finished in time', async () => {
    vi.useFakeTimers();
    const { runner } = setup(true);
    let signal: AbortSignal | undefined;

    await runner.run('quick', async (received) => {
      signal = received;
    });
    await vi.advanceTimersByTimeAsync(AI_JOB_LEASE_MS);

    expect(signal?.aborted).toBe(false);
  });
});
