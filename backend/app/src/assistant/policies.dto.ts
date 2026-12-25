import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import type {
  PolicyCategory,
  PolicyStatus,
} from '../generated/prisma/client.js';
import {
  ASSISTANT_MESSAGES,
  POLICY_CATEGORIES,
  POLICY_STATUSES,
} from './assistant.messages.js';
import { trim } from './trim.js';

export class CreatePolicyDto {
  @Transform(trim)
  @IsString({ message: ASSISTANT_MESSAGES.invalidTitle })
  @MinLength(1, { message: ASSISTANT_MESSAGES.invalidTitle })
  @MaxLength(200, { message: ASSISTANT_MESSAGES.invalidTitle })
  title!: string;

  @IsIn([...POLICY_CATEGORIES], {
    message: ASSISTANT_MESSAGES.invalidPolicyCategory,
  })
  category!: PolicyCategory;

  @Transform(trim)
  @IsString({ message: ASSISTANT_MESSAGES.invalidBody })
  @MinLength(1, { message: ASSISTANT_MESSAGES.invalidBody })
  @MaxLength(20000, { message: ASSISTANT_MESSAGES.invalidBody })
  body!: string;

  @IsOptional()
  @IsIn([...POLICY_STATUSES], { message: ASSISTANT_MESSAGES.invalidStatus })
  status?: PolicyStatus;
}

/**
 * Every field is optional, but a field that is sent (even `null`) must be
 * valid, so a `null` title can never reach the service.
 */
export class UpdatePolicyDto {
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString({ message: ASSISTANT_MESSAGES.invalidTitle })
  @MinLength(1, { message: ASSISTANT_MESSAGES.invalidTitle })
  @MaxLength(200, { message: ASSISTANT_MESSAGES.invalidTitle })
  title?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn([...POLICY_CATEGORIES], {
    message: ASSISTANT_MESSAGES.invalidPolicyCategory,
  })
  category?: PolicyCategory;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString({ message: ASSISTANT_MESSAGES.invalidBody })
  @MinLength(1, { message: ASSISTANT_MESSAGES.invalidBody })
  @MaxLength(20000, { message: ASSISTANT_MESSAGES.invalidBody })
  body?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn([...POLICY_STATUSES], { message: ASSISTANT_MESSAGES.invalidStatus })
  status?: PolicyStatus;
}

export class PolicyListQueryDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: ASSISTANT_MESSAGES.invalidSearch })
  @MinLength(2, { message: ASSISTANT_MESSAGES.invalidSearch })
  @MaxLength(100, { message: ASSISTANT_MESSAGES.invalidSearch })
  search?: string;

  @IsOptional()
  @IsIn([...POLICY_CATEGORIES], {
    message: ASSISTANT_MESSAGES.invalidPolicyCategory,
  })
  category?: PolicyCategory;

  @IsOptional()
  @IsIn([...POLICY_STATUSES], { message: ASSISTANT_MESSAGES.invalidStatus })
  status?: PolicyStatus;
}

export class AddPolicyImageDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: ASSISTANT_MESSAGES.invalidCaption })
  @MaxLength(200, { message: ASSISTANT_MESSAGES.invalidCaption })
  caption?: string;
}
