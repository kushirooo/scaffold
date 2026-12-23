import { IsEnum, IsOptional, IsString, MaxLength, MinLength, IsUUID } from 'class-validator';

export class AskAssistantDto {
  @IsOptional() @IsUUID() conversationId?: string;
  @IsString() @MinLength(1) @MaxLength(1000) question!: string;
}

export class SearchConversationsDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(100) search?: string;
}

export class EscalateAssistantDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class EscalationQueryDto {
  @IsOptional() @IsEnum(['OPEN', 'ANSWERED']) status?: 'OPEN' | 'ANSWERED';
}

export class ReplyEscalationDto {
  @IsString() @MinLength(1) @MaxLength(2000) reply!: string;
}
