import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AiJobRunner } from '../ai/ai-job-runner.js';
import {
  EmailBridgeService,
  type BridgeResult,
} from './email-bridge.service.js';
import {
  EmailOutboxSender,
  type SenderResult,
} from './email-outbox-sender.service.js';

export const NOTIFICATION_EMAILS_JOB = 'notification-emails';

export interface NotificationEmailsOptions {
  now?: Date;
  /** Bridge only these projects. */
  projectIds?: readonly string[];
  /** Send only these outbox rows. */
  outboxIds?: readonly string[];
  dailyCap?: number;
}

/**
 * Every minute (contract 4.12): the bridge, then the sender. `AiJobRunner`
 * takes the lease and skips the run when `AI_JOBS_ENABLED` is false, so no
 * email is sent then.
 */
@Injectable()
export class NotificationEmailsJob {
  constructor(
    private readonly runner: AiJobRunner,
    private readonly bridge: EmailBridgeService,
    private readonly sender: EmailOutboxSender,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: NOTIFICATION_EMAILS_JOB })
  async tick(): Promise<void> {
    await this.runner.run(NOTIFICATION_EMAILS_JOB, async (signal) => {
      await this.runBatch(signal);
    });
  }

  /** The two steps, directly callable. Stops when `signal` fires. */
  async runBatch(
    signal?: AbortSignal,
    options: NotificationEmailsOptions = {},
  ): Promise<{ bridge: BridgeResult; sender: SenderResult }> {
    const bridge = await this.bridge.run(signal, {
      now: options.now,
      projectIds: options.projectIds,
    });
    const sender = await this.sender.run(signal, {
      now: options.now,
      outboxIds: options.outboxIds,
      dailyCap: options.dailyCap,
    });
    return { bridge, sender };
  }
}
