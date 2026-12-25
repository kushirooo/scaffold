import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  ASSISTANT_MESSAGES,
  ESCALATION_STATUSES,
} from './assistant.messages.js';
import { trim } from './trim.js';

export class AskAssistantDto {
  @IsOptional()
  @IsUUID(undefined, { message: ASSISTANT_MESSAGES.invalidId })
  conversationId?: string;

  @Transform(trim)
  @IsString({ message: ASSISTANT_MESSAGES.questionRequired })
  @MinLength(1, { message: ASSISTANT_MESSAGES.questionRequired })
  // A missing or non-string question also fails this rule: it still means
  // "enter a question", not "too long".
  @MaxLength(1000, {
    message: ({ value }) =>
      typeof value === 'string'
        ? ASSISTANT_MESSAGES.questionTooLong
        : ASSISTANT_MESSAGES.questionRequired,
  })
  question!: string;
}

export class SearchConversationsDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: ASSISTANT_MESSAGES.invalidSearch })
  @MinLength(2, { message: ASSISTANT_MESSAGES.invalidSearch })
  @MaxLength(100, { message: ASSISTANT_MESSAGES.invalidSearch })
  search?: string;
}

export class EscalateAssistantDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: ASSISTANT_MESSAGES.invalidNote })
  @MaxLength(500, { message: ASSISTANT_MESSAGES.invalidNote })
  note?: string;
}

export class EscalationQueryDto {
  @IsOptional()
  @IsIn([...ESCALATION_STATUSES], { message: ASSISTANT_MESSAGES.invalidStatus })
  status?: (typeof ESCALATION_STATUSES)[number];
}

export class ReplyEscalationDto {
  @Transform(trim)
  @IsString({ message: ASSISTANT_MESSAGES.invalidReply })
  @MinLength(1, { message: ASSISTANT_MESSAGES.invalidReply })
  @MaxLength(2000, { message: ASSISTANT_MESSAGES.invalidReply })
  reply!: string;
}
