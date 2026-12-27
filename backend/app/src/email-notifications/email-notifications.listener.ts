import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  MILESTONE_CHANGED,
  type MilestoneChangedPayload,
} from '../milestones/milestone-events.js';
import { TASK_CHANGED, type TaskChangedPayload } from '../tasks/task-events.js';
import { EmailNotificationsService } from './email-notifications.service.js';

/**
 * Turns task and milestone changes into notifications (contract 4.8). No
 * `async` option: `emitAsync` in the services waits for it, so the
 * notifications exist when the request returns. It never throws: a failure is
 * logged (event and error name only) and must not fail the request.
 */
@Injectable()
export class EmailNotificationsListener {
  private readonly logger = new Logger(EmailNotificationsListener.name);

  constructor(private readonly notifications: EmailNotificationsService) {}

  @OnEvent(TASK_CHANGED)
  async onTaskChanged(payload: TaskChangedPayload): Promise<void> {
    try {
      await this.notifications.onTaskChanged(payload);
    } catch (error) {
      this.logFailure(TASK_CHANGED, error);
    }
  }

  @OnEvent(MILESTONE_CHANGED)
  async onMilestoneChanged(payload: MilestoneChangedPayload): Promise<void> {
    try {
      await this.notifications.onMilestoneChanged(payload);
    } catch (error) {
      this.logFailure(MILESTONE_CHANGED, error);
    }
  }

  private logFailure(event: string, error: unknown): void {
    this.logger.error({
      event,
      error: error instanceof Error ? error.name : typeof error,
    });
  }
}
