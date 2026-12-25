import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AttachmentUploadInterceptor } from '../attachments/attachment-upload.interceptor.js';
import type { UploadedFile as AttachmentUploadFile } from '../attachments/attachment.types.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import {
  AskAssistantDto,
  EscalateAssistantDto,
  EscalationQueryDto,
  ReplyEscalationDto,
  SearchConversationsDto,
} from './assistant.dto.js';
import { AssistantService } from './assistant.service.js';
import {
  AddPolicyImageDto,
  CreatePolicyDto,
  PolicyListQueryDto,
  UpdatePolicyDto,
} from './policies.dto.js';
import { PoliciesService } from './policies.service.js';
import { AllowRoles, RoleAccessGuard } from './role-access.guard.js';

/** Contract 14.1–14.6. */
@Controller('assistant')
@UseGuards(JwtAuthGuard, RoleAccessGuard)
@UseFilters(ApiSingleMessageFilter)
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post('messages')
  @AllowRoles('PROJECT_MANAGER', 'WORKER')
  ask(@CurrentUser() user: AuthenticatedUser, @Body() input: AskAssistantDto) {
    return this.assistant.ask(user, input);
  }

  @Get('conversations')
  @AllowRoles('PROJECT_MANAGER', 'WORKER')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: SearchConversationsDto,
  ) {
    return this.assistant.listConversations(user, query.search);
  }

  @Get('conversations/:id')
  @AllowRoles('PROJECT_MANAGER', 'WORKER')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUuidPipe) id: string,
  ) {
    return this.assistant.getConversation(user, id);
  }

  @Post('messages/:messageId/escalate')
  @AllowRoles('PROJECT_MANAGER', 'WORKER')
  escalate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('messageId', ParseUuidPipe) id: string,
    @Body() input: EscalateAssistantDto,
  ) {
    return this.assistant.escalate(user, id, input);
  }

  @Get('escalations')
  @AllowRoles('ADMIN')
  escalations(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: EscalationQueryDto,
  ) {
    return this.assistant.listEscalations(user, query.status);
  }

  @HttpCode(200)
  @Post('escalations/:id/reply')
  @AllowRoles('ADMIN')
  reply(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUuidPipe) id: string,
    @Body() input: ReplyEscalationDto,
  ) {
    return this.assistant.reply(user, id, input);
  }
}

/** Contract 14.7–14.12. */
@Controller('policies')
@UseGuards(JwtAuthGuard, RoleAccessGuard)
@UseFilters(ApiSingleMessageFilter)
export class PoliciesController {
  constructor(private readonly policies: PoliciesService) {}

  @Get()
  @AllowRoles('ADMIN', 'PROJECT_MANAGER', 'WORKER')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PolicyListQueryDto,
  ) {
    return this.policies.list(user, query);
  }

  @Get(':id')
  @AllowRoles('ADMIN', 'PROJECT_MANAGER', 'WORKER')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUuidPipe) id: string,
  ) {
    return this.policies.get(user, id);
  }

  @Post()
  @AllowRoles('ADMIN')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreatePolicyDto,
  ) {
    return this.policies.create(user, input);
  }

  @Patch(':id')
  @AllowRoles('ADMIN')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUuidPipe) id: string,
    @Body() input: UpdatePolicyDto,
  ) {
    return this.policies.update(user, id, input);
  }

  @Post(':id/images')
  @AllowRoles('ADMIN')
  @UseInterceptors(AttachmentUploadInterceptor)
  addImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUuidPipe) id: string,
    @UploadedFile() file: AttachmentUploadFile | undefined,
    @Body() input: AddPolicyImageDto,
  ) {
    return this.policies.addImage(user, id, file, input.caption);
  }

  @Delete(':id/images/:attachmentId')
  @AllowRoles('ADMIN')
  removeImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUuidPipe) id: string,
    @Param('attachmentId', ParseUuidPipe) attachmentId: string,
  ) {
    return this.policies.removeImage(user, id, attachmentId);
  }
}
