import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';

export type AiJobResult =
  /** `fn` ran while holding the lease. */
  | 'ran'
  /** `AI_JOBS_ENABLED` is false. */
  | 'skipped-disabled'
  /** Another instance holds an unexpired lease for this job. */
  | 'skipped-locked'
  /** `fn` threw, or the lease could not be taken. The error is logged. */
  | 'failed';

/** How long a run owns its job name. */
export const AI_JOB_LEASE_MS = 30 * 60 * 1000;
/** The abort signal fires this long before the lease ends. */
export const AI_JOB_ABORT_MARGIN_MS = 60 * 1000;

/**
 * Runs a scheduled job at most once at a time across app instances (Sprint 3
 * §4.11). The lock is a lease row in `ai_job_locks`: one statement takes it,
 * one statement frees it, and no database connection is held while the job
 * runs, so a long job cannot starve the connection pool. A crashed instance
 * frees the job by itself when its lease expires (30 minutes).
 *
 * `fn` receives an `AbortSignal` that fires about a minute before the lease
 * ends. A long job must check `signal.aborted` between units of work and stop,
 * because after the lease ends another instance may start the same job.
 *
 * `run` never throws, so a failing job cannot break a cron tick. Register no
 * job here. A story schedules its job with the time zone from config
 * (`APP_TIMEZONE`, validated at boot) and calls `run` from the tick. A plain
 * `@Cron(..., { timeZone })` decorator cannot read config, because it runs
 * when the class is defined, before the config is loaded; register the job in
 * `onModuleInit` instead:
 *
 * ```ts
 * @Injectable()
 * export class SummaryJobs implements OnModuleInit {
 *   constructor(
 *     private readonly runner: AiJobRunner,
 *     private readonly config: ConfigService,
 *     private readonly registry: SchedulerRegistry,
 *   ) {}
 *
 *   onModuleInit(): void {
 *     const timeZone = this.config.getOrThrow<string>('APP_TIMEZONE');
 *     // 07:00 in APP_TIMEZONE. `CronJob` comes from the `cron` package that
 *     // @nestjs/schedule already depends on.
 *     const job = new CronJob('0 7 * * *', () => void this.daily(), null, false, timeZone);
 *     this.registry.addCronJob('daily-summaries', job);
 *     job.start();
 *   }
 *
 *   async daily(): Promise<void> {
 *     await this.runner.run('daily-summaries', (signal) => this.generateAll(signal));
 *   }
 * }
 * ```
 *
 * Tests call `generateAll()` directly; the e2e harness sets
 * `AI_JOBS_ENABLED=false`, so `run` skips.
 */
@Injectable()
export class AiJobRunner {
  private readonly logger = new Logger(AiJobRunner.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async run(
    name: string,
    fn: (signal: AbortSignal) => Promise<void>,
  ): Promise<AiJobResult> {
    if (!this.config.getOrThrow<boolean>('AI_JOBS_ENABLED')) {
      return 'skipped-disabled';
    }

    const owner = randomUUID();

    let acquired: boolean;
    try {
      acquired = await this.acquire(name, owner);
    } catch (error) {
      this.logFailure('ai_job_lock_failed', name, error);
      return 'failed';
    }
    if (!acquired) {
      return 'skipped-locked';
    }

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      AI_JOB_LEASE_MS - AI_JOB_ABORT_MARGIN_MS,
    );
    timer.unref();

    try {
      await fn(controller.signal);
      return 'ran';
    } catch (error) {
      this.logFailure('ai_job_failed', name, error);
      return 'failed';
    } finally {
      clearTimeout(timer);
      await this.release(name, owner);
    }
  }

  /**
   * One statement: insert the row, or take over an expired one. A row comes
   * back only when this run now owns the name. The database clock decides, so
   * instances with different clocks agree.
   */
  private async acquire(name: string, owner: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ name: string }>>`
      INSERT INTO ai_job_locks (name, owner, locked_until)
      VALUES (
        ${name},
        ${owner}::uuid,
        now() + ${AI_JOB_LEASE_MS / 1000}::double precision * interval '1 second'
      )
      ON CONFLICT (name) DO UPDATE
        SET owner = EXCLUDED.owner, locked_until = EXCLUDED.locked_until
        WHERE ai_job_locks.locked_until < now()
      RETURNING name
    `;
    return rows.length > 0;
  }

  /** Frees the name now. Only the owner can free it, so a late release never frees a newer lease. */
  private async release(name: string, owner: string): Promise<void> {
    try {
      await this.prisma.$executeRaw`
        UPDATE ai_job_locks SET locked_until = now()
        WHERE name = ${name} AND owner = ${owner}::uuid
      `;
    } catch (error) {
      // The lease expires by itself, so a failed release only delays the next run.
      this.logFailure('ai_job_release_failed', name, error);
    }
  }

  /** Only the job name and the error name are logged: a message could carry project data. */
  private logFailure(event: string, job: string, error: unknown): void {
    this.logger.error({
      event,
      job,
      error: error instanceof Error ? error.name : 'unknown',
    });
  }
}
