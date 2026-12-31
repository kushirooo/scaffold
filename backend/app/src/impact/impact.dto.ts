import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { trim } from '../assistant/trim.js';
import { IsMoney } from '../expenses/dto/is-money.js';
import { ImpactStatus } from '../generated/prisma/client.js';

export const INVALID_IMPACT_DATE =
  'Enter a valid date that is not in the future.';
const INVALID_NUMBER = 'Enter a whole number from 0 to 10,000,000.';
const INVALID_AMOUNT =
  'Enter an amount from 0 to 999,999,999,999.99 with at most 2 decimal places.';
const TITLE = 'Enter a title of 1 to 150 characters.';
const DESCRIPTION = 'Enter a description of 1,000 characters or fewer.';
const TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;
const UPDATED_AT = 'Enter the timestamp from the impact entry you reviewed.';
const REASON = 'Enter a reason.';

function ImpactNumber() {
  return applyDecorators(
    IsOptional(),
    IsInt({ message: INVALID_NUMBER }),
    Min(0, { message: INVALID_NUMBER }),
    Max(10_000_000, { message: INVALID_NUMBER }),
  );
}

function ImpactDate() {
  return applyDecorators(
    Transform(trim),
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message: INVALID_IMPACT_DATE }),
    IsISO8601({ strict: true }, { message: INVALID_IMPACT_DATE }),
  );
}

function ImpactTitle() {
  return applyDecorators(
    Transform(trim),
    IsString({ message: TITLE }),
    MinLength(1, { message: TITLE }),
    MaxLength(150, { message: TITLE }),
  );
}

const IfProvided = () => ValidateIf((_, value: unknown) => value !== undefined);

class ImpactDetailsDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: DESCRIPTION })
  @MaxLength(1000, { message: DESCRIPTION })
  description?: string | null;

  @ImpactNumber()
  beneficiaries?: number | null;

  @ImpactNumber()
  hoursWorked?: number | null;

  @IsOptional()
  @IsMoney({ message: INVALID_AMOUNT })
  @Max(999_999_999_999.99, { message: INVALID_AMOUNT })
  fundsRaised?: number | null;
}

export class CreateImpactDto extends ImpactDetailsDto {
  @ImpactDate()
  occurredOn!: string;

  @ImpactTitle()
  title!: string;
}

export class UpdateImpactDto extends ImpactDetailsDto {
  @IfProvided()
  @ImpactDate()
  occurredOn?: string;

  @IfProvided()
  @ImpactTitle()
  title?: string;
}

export class ImpactQueueDto {
  @IfProvided()
  @Transform(trim)
  @IsEnum(ImpactStatus, { message: 'Select a valid status.' })
  status?: ImpactStatus;
}

export class VerifyImpactDto {
  @Transform(trim)
  @Matches(TIMESTAMP, { message: UPDATED_AT })
  @IsISO8601({ strict: true, strictSeparator: true }, { message: UPDATED_AT })
  expectedUpdatedAt!: string;
}

export class UnverifyImpactDto {
  @Transform(trim)
  @IsString({ message: REASON })
  @MinLength(1, { message: REASON })
  @MaxLength(500, {
    message: ({ value }) =>
      typeof value === 'string'
        ? 'The reason must be 500 characters or fewer.'
        : REASON,
  })
  reason!: string;
}
