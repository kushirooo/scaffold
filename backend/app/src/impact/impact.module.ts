import { Module } from '@nestjs/common';
import { RoleAccessGuard } from '../assistant/role-access.guard.js';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { PublicModule } from '../public/public.module.js';
import {
  ImpactController,
  ProjectImpactController,
  PublicImpactController,
} from './impact.controller.js';
import { ImpactService } from './impact.service.js';
import { PublicImpactService } from './public-impact.service.js';

@Module({
  imports: [AuthModule, AttachmentsModule, PublicModule],
  controllers: [
    ProjectImpactController,
    ImpactController,
    PublicImpactController,
  ],
  providers: [RoleAccessGuard, ImpactService, PublicImpactService],
})
export class ImpactModule {}
