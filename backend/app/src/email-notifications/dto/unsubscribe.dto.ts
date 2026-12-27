import { IsBoolean, IsString, MaxLength, ValidateIf } from 'class-validator';
import { EMAIL_MESSAGES } from '../email-notifications.messages.js';
import { MAX_TOKEN_LENGTH } from '../unsubscribe-token.js';

const INVALID_LINK = { message: EMAIL_MESSAGES.invalidUnsubscribeLink };

/** `GET /email-preferences/unsubscribe?token=` (14.3). */
export class UnsubscribeQueryDto {
  @IsString(INVALID_LINK)
  @MaxLength(MAX_TOKEN_LENGTH, INVALID_LINK)
  token: string;
}

/** `POST /email-preferences/unsubscribe` (14.4). `all` must be a boolean. */
export class UnsubscribeBodyDto {
  @IsString(INVALID_LINK)
  @MaxLength(MAX_TOKEN_LENGTH, INVALID_LINK)
  token: string;

  // Only a missing `all` is skipped: `null` is not a boolean and fails.
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
  @IsBoolean({ message: EMAIL_MESSAGES.allNotBoolean })
  all?: boolean;
}
