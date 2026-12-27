import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { EmailModule } from '../email/email.module.js';
import { PublicModule } from '../public/public.module.js';
import { AdminOnlyGuard } from './admin-only.guard.js';
import { AnnouncementsController } from './announcements.controller.js';
import { AnnouncementsService } from './announcements.service.js';
import { DeadlineRemindersJob } from './deadline-reminders.job.js';
import { EmailBridgeService } from './email-bridge.service.js';
import { EmailCleanupJob } from './email-cleanup.job.js';
import { EmailDeliveriesController } from './email-deliveries.controller.js';
import { EmailDeliveriesService } from './email-deliveries.service.js';
import { EmailLinksService } from './email-links.service.js';
import { EmailNotificationsListener } from './email-notifications.listener.js';
import { EmailNotificationsService } from './email-notifications.service.js';
import { EmailOutboxSender } from './email-outbox-sender.service.js';
import { EmailPreferencesController } from './email-preferences.controller.js';
import { EmailPreferencesService } from './email-preferences.service.js';
import { NotificationEmailsJob } from './notification-emails.job.js';
import { UnsubscribeController } from './unsubscribe.controller.js';
import { UnsubscribeService } from './unsubscribe.service.js';

/**
 * US21: notifications for task and milestone changes, the 08:00 reminders
 * (part A) and email delivery: preferences, unsubscribe, announcements, the
 * outbox bridge and sender, and the delivery routes (part B). `AiModule`
 * supplies the job runner.
 */
@Module({
  imports: [AiModule, AuthModule, EmailModule, PublicModule],
  controllers: [
    EmailPreferencesController,
    UnsubscribeController,
    AnnouncementsController,
    EmailDeliveriesController,
  ],
  providers: [
    AdminOnlyGuard,
    EmailNotificationsService,
    EmailNotificationsListener,
    DeadlineRemindersJob,
    EmailLinksService,
    EmailBridgeService,
    EmailOutboxSender,
    NotificationEmailsJob,
    EmailCleanupJob,
    EmailPreferencesService,
    UnsubscribeService,
    AnnouncementsService,
    EmailDeliveriesService,
  ],
  exports: [EmailNotificationsService],
})
export class EmailNotificationsModule {}
