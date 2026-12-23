import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { AttachmentUploadInterceptor } from '../attachments/attachment-upload.interceptor.js';
import type { UploadedFile as AttachmentUploadFile } from '../attachments/attachment.types.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { AssistantService } from './assistant.service.js';
import { AskAssistantDto, EscalateAssistantDto, EscalationQueryDto, ReplyEscalationDto, SearchConversationsDto } from './assistant.dto.js';
import { CreatePolicyDto, PolicyListQueryDto, UpdatePolicyDto } from './policies.dto.js';
import { PoliciesService } from './policies.service.js';

@Controller('assistant')
@UseGuards(JwtAuthGuard)
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}
  @Post('messages') ask(@CurrentUser() user: AuthenticatedUser, @Body() input: AskAssistantDto) { return this.assistant.ask(user, input); }
  @Get('conversations') list(@CurrentUser() user: AuthenticatedUser, @Query() query: SearchConversationsDto) { return this.assistant.listConversations(user, query.search); }
  @Get('conversations/:id') get(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) { return this.assistant.getConversation(user, id); }
  @Post('messages/:messageId/escalate') escalate(@CurrentUser() user: AuthenticatedUser, @Param('messageId', ParseUUIDPipe) id: string, @Body() input: EscalateAssistantDto) { return this.assistant.escalate(user, id, input); }
  @Get('escalations') escalations(@CurrentUser() user: AuthenticatedUser, @Query() query: EscalationQueryDto) { return this.assistant.listEscalations(user, query.status); }
  @HttpCode(200)
  @Post('escalations/:id/reply') reply(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() input: ReplyEscalationDto) { return this.assistant.reply(user, id, input); }
}

@Controller('policies')
@UseGuards(JwtAuthGuard)
export class PoliciesController {
  constructor(private readonly policies: PoliciesService) {}
  @Get() list(@CurrentUser() user: AuthenticatedUser, @Query() query: PolicyListQueryDto) { return this.policies.list(user, query); }
  @Get(':id') get(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) { return this.policies.get(user, id); }
  @Post() create(@CurrentUser() user: AuthenticatedUser, @Body() input: CreatePolicyDto) { return this.policies.create(user, input); }
  @Patch(':id') update(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() input: UpdatePolicyDto) { return this.policies.update(user, id, input); }
  @Post(':id/images')
  @UseInterceptors(AttachmentUploadInterceptor)
  addImage(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: AttachmentUploadFile | undefined, @Body('caption') caption?: string) { return this.policies.addImage(user, id, file, caption); }
  @Delete(':id/images/:attachmentId') removeImage(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Param('attachmentId', ParseUUIDPipe) attachmentId: string) { return this.policies.removeImage(user, id, attachmentId); }
}
