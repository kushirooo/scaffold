import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { STAKEHOLDER_MESSAGES } from '../stakeholder.texts.js';
import { SHARE_STATUSES } from '../stakeholder.types.js';

/** Contract 10.4. */
export class ShareQueueQueryDto {
  @IsOptional()
  @IsIn([...SHARE_STATUSES], { message: STAKEHOLDER_MESSAGES.invalidStatus })
  status?: (typeof SHARE_STATUSES)[number];
}

/** Contract 10.7. */
export class ProgressUpdatesQueryDto {
  @IsOptional()
  @IsUUID('all', { message: STAKEHOLDER_MESSAGES.invalidId })
  projectId?: string;
}
