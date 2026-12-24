import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AiJobRunner } from '../ai/ai-job-runner.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  AnalysisAbortedError,
  DelayAnalysisService,
} from './delay-analysis.service.js';
import {
  autoAnalysisDecision,
  type AutoAnalysisDecision,
} from './delay-analysis.rules.js';
import { DelayIndicatorsService } from './delay-indicators.service.js';

export const DELAY_ANALYSES_JOB = 'delay-analyses';

export interface AutoRunResult {
  /** IDs of the analyses this run stored. */
  created: string[];
  skipped: Array<{
    projectId: string;
    reason: Exclude<AutoAnalysisDecision, 'RUN'> | 'ABORTED';
  }>;
  /** Projects whose check failed. The error is logged by name only. */
  failed: string[];
}

/**
 * Automatic delay analyses (Sprint 3 contract 4.8, 13.4): every 30 minutes,
 * for each non-archived project that is not completed. `AiJobRunner` takes the
 * lease and skips the run when `AI_JOBS_ENABLED` is false.
 */
@Injectable()
export class DelayAnalysisJob {
  private readonly logger = new Logger(DelayAnalysisJob.name);

  constructor(
    private readonly runner: AiJobRunner,
    private readonly prisma: PrismaService,
    private readonly indicators: DelayIndicatorsService,
    private readonly analyses: DelayAnalysisService,
  ) {}

  @Cron(CronExpression.EVERY_30_MINUTES, { name: DELAY_ANALYSES_JOB })
  async tick(): Promise<void> {
    await this.runner.run(DELAY_ANALYSES_JOB, async (signal) => {
      await this.runAuto(signal);
    });
  }

  /**
   * Stops when `signal` fires, also during a model call: nothing is stored
   * then and the project counts as skipped (`ABORTED`). One failing project
   * never stops the rest. `now` is a parameter so a test can move the clock;
   * without it each project reads the clock when its turn comes.
   */
  async runAuto(signal?: AbortSignal, now?: Date): Promise<AutoRunResult> {
    const result: AutoRunResult = { created: [], skipped: [], failed: [] };
    const projects = await this.prisma.project.findMany({
      where: { isArchived: false, status: { not: 'COMPLETED' } },
      select: { id: true },
      orderBy: { id: 'asc' },
    });

    for (const { id: projectId } of projects) {
      if (signal?.aborted) {
        break;
      }
      try {
        const at = now ?? new Date();
        const snapshot = await this.indicators.snapshot(projectId, at);
        const newest = await this.prisma.delayAnalysis.findFirst({
          where: { projectId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { fingerprint: true, createdAt: true },
        });
        const decision = autoAnalysisDecision(
          snapshot.indicators.hasDelay,
          newest,
          snapshot.indicators.fingerprint,
          at,
        );
        if (decision !== 'RUN') {
          result.skipped.push({ projectId, reason: decision });
          continue;
        }
        const analysis = await this.analyses.analyse({
          projectId,
          trigger: 'AUTO',
          snapshot,
          signal,
        });
        result.created.push(analysis.id);
      } catch (error) {
        if (error instanceof AnalysisAbortedError) {
          result.skipped.push({ projectId, reason: 'ABORTED' });
          break;
        }
        result.failed.push(projectId);
        this.logger.error({
          event: 'delay_analysis_job_failed',
          projectId,
          error: error instanceof Error ? error.name : typeof error,
        });
      }
    }
    return result;
  }
}
