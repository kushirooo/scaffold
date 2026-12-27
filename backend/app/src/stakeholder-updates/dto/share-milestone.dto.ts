import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { MAX_NEXT_ACTION_LENGTH } from '../stakeholder.rules.js';
import { STAKEHOLDER_MESSAGES } from '../stakeholder.texts.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Contract 10.2. An omitted field counts as null. */
export class ShareMilestoneDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: STAKEHOLDER_MESSAGES.nextActionInvalid })
  @MinLength(1, { message: STAKEHOLDER_MESSAGES.nextActionInvalid })
  @MaxLength(MAX_NEXT_ACTION_LENGTH, {
    message: STAKEHOLDER_MESSAGES.nextActionInvalid,
  })
  nextAction?: string | null;

  @IsOptional()
  @IsUUID('all', { message: STAKEHOLDER_MESSAGES.responsibleNotMember })
  responsibleId?: string | null;
}
