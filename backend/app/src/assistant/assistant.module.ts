import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { AiModule } from '../ai/ai.module.js';
import { BudgetModule } from '../budget/budget.module.js';
import { EmailModule } from '../email/email.module.js';
import {
  AssistantController,
  PoliciesController,
} from './assistant.controller.js';
import { AssistantService } from './assistant.service.js';
import { PoliciesService } from './policies.service.js';
import { PolicyImageReaderService } from './policy-image-reader.service.js';
import { ReceiptReaderService } from './receipt-reader.service.js';

@Module({
  imports: [AuthModule, AttachmentsModule, AiModule, BudgetModule, EmailModule],
  controllers: [AssistantController, PoliciesController],
  providers: [
    AssistantService,
    PoliciesService,
    ReceiptReaderService,
    PolicyImageReaderService,
  ],
})
export class AssistantModule {}
