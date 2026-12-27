import {
  HttpStatus,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';

/**
 * Runs after `JwtAuthGuard` and before any pipe, so a caller who is not an
 * admin gets 403 `FORBIDDEN_ROLE` before the body, the query or the id is
 * looked at (contract 1.5, rule 1).
 */
@Injectable()
export class AdminOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
    if (user?.role !== 'ADMIN') {
      throw apiError(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_ROLE',
        'You do not have permission to do this.',
      );
    }
    return true;
  }
}
