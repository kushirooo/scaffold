import { IsBoolean, ValidateIf } from 'class-validator';
import { EMAIL_MESSAGES } from '../email-notifications.messages.js';

/** Skip only a missing field: `null` is not a boolean and fails. */
const SENT = (_object: unknown, value: unknown): boolean => value !== undefined;

const OPTIONS = { message: EMAIL_MESSAGES.settingNotBoolean };

/** Contract 14.2. At least one field; each one a real boolean. */
export class UpdateEmailPreferencesDto {
  @ValidateIf(SENT)
  @IsBoolean(OPTIONS)
  taskAssigned?: boolean;

  @ValidateIf(SENT)
  @IsBoolean(OPTIONS)
  milestoneUpdate?: boolean;

  @ValidateIf(SENT)
  @IsBoolean(OPTIONS)
  deadlineApproaching?: boolean;

  @ValidateIf(SENT)
  @IsBoolean(OPTIONS)
  budgetAlert?: boolean;

  @ValidateIf(SENT)
  @IsBoolean(OPTIONS)
  projectAssigned?: boolean;

  @ValidateIf(SENT)
  @IsBoolean(OPTIONS)
  expenseDecision?: boolean;

  @ValidateIf(SENT)
  @IsBoolean(OPTIONS)
  aiUpdates?: boolean;

  @ValidateIf(SENT)
  @IsBoolean(OPTIONS)
  announcement?: boolean;
}
