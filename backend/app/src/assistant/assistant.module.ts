import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { AiModule } from '../ai/ai.module.js';
import { AssistantController, PoliciesController } from './assistant.controller.js';
import { AssistantService } from './assistant.service.js';
import { PoliciesService } from './policies.service.js';

@Module({ imports: [AuthModule, AttachmentsModule, AiModule], controllers: [AssistantController, PoliciesController], providers: [AssistantService, PoliciesService] })
export class AssistantModule {}
