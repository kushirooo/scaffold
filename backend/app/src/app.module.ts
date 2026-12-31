import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { createObserveModule } from '@nestjs/observe';
import { ScheduleModule } from '@nestjs/schedule';
import { AccountsModule } from './accounts/accounts.module.js';
import { AiModule } from './ai/ai.module.js';
import { isAiProviderUrl, skipInstrumentation } from './ai/observe-skip.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AttachmentsModule } from './attachments/attachments.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AssistantModule } from './assistant/assistant.module.js';
import { BudgetModule } from './budget/budget.module.js';
import { CsrfGuard } from './auth/guards/csrf.guard.js';
import { validateEnvironment } from './config/env.validation.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { DelayAnalysisModule } from './delay-analysis/delay-analysis.module.js';
import { DelaysModule } from './delays/delays.module.js';
import { EquipmentModule } from './equipment/equipment.module.js';
import { ExpensesModule } from './expenses/expenses.module.js';
import { GalleryModule } from './gallery/gallery.module.js';
import { ImpactModule } from './impact/impact.module.js';
import { HealthModule } from './health/health.module.js';
import { MilestonesModule } from './milestones/milestones.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { PublicModule } from './public/public.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { SummariesModule } from './summaries/summaries.module.js';
import { UserManagementModule } from './users/user-management.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule({
  // Observe proxies provider instances; the Prisma client keeps internal
  // private state that a proxy wrapper cannot satisfy. Skipping the client
  // keeps prototype-level instrumentation everywhere else without breaking
  // queries.
  //
  // The AI client and `AiService` are skipped too (Sprint 3 §5.8), so prompts,
  // replies and the provider key never reach traces. See `ai/observe-skip.ts`.
  skipInstrumentation,
});

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnvironment,
    }),
    // In-process domain events (US18 `account.created` seam). Listeners never
    // throw, so a failing welcome email cannot fail the creating request.
    EventEmitterModule.forRoot(),
    // Sprint 3 scheduled jobs. No job is registered here: stories add `@Cron`
    // methods that go through `AiJobRunner` (lease row, AI_JOBS_ENABLED).
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    AssistantModule,
    AccountsModule,
    AttachmentsModule,
    UserManagementModule,
    ProjectsModule,
    TasksModule,
    SummariesModule,
    MilestonesModule,
    DashboardModule,
    DelaysModule,
    DelayAnalysisModule,
    EquipmentModule,
    ExpensesModule,
    GalleryModule,
    ImpactModule,
    BudgetModule,
    HealthModule,
    NotificationsModule,
    AiModule,
    PublicModule,
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? '',
      appSecret: process.env.OBSERVE_APP_SECRET ?? '',
      runtimeMetrics: !process.versions?.['webcontainer'],
      serviceId: 'raf-consult-pms',
      // Calls to DeepSeek get no span and no `x-request-id` trace header.
      outgoing: { http: { ignore: isAiProviderUrl } },
    }),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Global CSRF defence: every non-GET request needs `X-MARS-CSRF: 1`,
    // including login and logout.
    { provide: APP_GUARD, useClass: CsrfGuard },
  ],
})
export class AppModule {}
