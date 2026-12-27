import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { DeadlineRemindersJob } from './deadline-reminders.job.js';
import { EmailNotificationsListener } from './email-notifications.listener.js';
import { EmailNotificationsService } from './email-notifications.service.js';

/**
 * US21 notifications for task and milestone changes and the 08:00 deadline
 * reminders (contract 4.8, 4.12). `AiModule` supplies the job runner.
 */
@Module({
  imports: [AiModule],
  providers: [
    EmailNotificationsService,
    EmailNotificationsListener,
    DeadlineRemindersJob,
  ],
  exports: [EmailNotificationsService],
})
export class EmailNotificationsModule {}
