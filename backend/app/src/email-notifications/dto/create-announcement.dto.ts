import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import {
  EMAIL_MESSAGES,
  MAX_ANNOUNCEMENT_BODY,
  MAX_ANNOUNCEMENT_SUBJECT,
} from '../email-notifications.messages.js';
import { trim } from './trim.js';

/** Contract 14.5. `roles` is checked by the service (`INVALID_ROLE`). */
export class CreateAnnouncementDto {
  @Transform(trim)
  @IsString({ message: EMAIL_MESSAGES.subject })
  @MinLength(1, { message: EMAIL_MESSAGES.subject })
  @MaxLength(MAX_ANNOUNCEMENT_SUBJECT, { message: EMAIL_MESSAGES.subject })
  subject: string;

  @Transform(trim)
  @IsString({ message: EMAIL_MESSAGES.body })
  @MinLength(1, { message: EMAIL_MESSAGES.body })
  @MaxLength(MAX_ANNOUNCEMENT_BODY, { message: EMAIL_MESSAGES.body })
  body: string;

  @IsOptional()
  roles?: unknown;
}
