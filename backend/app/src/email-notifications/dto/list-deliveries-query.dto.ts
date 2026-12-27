import { IsIn, IsOptional } from 'class-validator';
import {
  DELIVERY_STATUSES,
  EMAIL_MESSAGES,
  type DeliveryStatusFilter,
} from '../email-notifications.messages.js';

export class ListDeliveriesQueryDto {
  /** Default `FAILED`. */
  @IsOptional()
  @IsIn([...DELIVERY_STATUSES], { message: EMAIL_MESSAGES.invalidStatus })
  status?: DeliveryStatusFilter;
}
