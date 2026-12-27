import { Transform } from 'class-transformer';
import {
  IsISO8601,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { MAX_REASON_LENGTH } from '../stakeholder.rules.js';
import { STAKEHOLDER_MESSAGES } from '../stakeholder.texts.js';

/** A full timestamp: date, time and a `Z` or offset. A bare date never matches. */
const TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Contract 10.5. */
export class ApproveShareDto {
  @IsString({ message: STAKEHOLDER_MESSAGES.invalidExpectedUpdatedAt })
  @Matches(TIMESTAMP, {
    message: STAKEHOLDER_MESSAGES.invalidExpectedUpdatedAt,
  })
  @IsISO8601(
    { strict: true, strictSeparator: true },
    { message: STAKEHOLDER_MESSAGES.invalidExpectedUpdatedAt },
  )
  expectedUpdatedAt: string;
}

/** Contract 10.6. */
export class RejectShareDto extends ApproveShareDto {
  @Transform(trim)
  @IsString({ message: STAKEHOLDER_MESSAGES.reasonRequired })
  @MinLength(1, { message: STAKEHOLDER_MESSAGES.reasonRequired })
  // A missing or non-string reason also fails this rule: it still means
  // "required", not "too long".
  @MaxLength(MAX_REASON_LENGTH, {
    message: ({ value }) =>
      typeof value === 'string'
        ? STAKEHOLDER_MESSAGES.reasonTooLong
        : STAKEHOLDER_MESSAGES.reasonRequired,
  })
  reason: string;
}
