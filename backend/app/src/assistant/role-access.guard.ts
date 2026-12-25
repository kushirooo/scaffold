import {
  HttpStatus,
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import type { UserRole } from '../users/user.types.js';
import { ASSISTANT_MESSAGES } from './assistant.messages.js';

const ALLOWED_ROLES_KEY = 'assistant:allowed-roles';

/** The roles that may use a route (contract 6). Every other role gets 403. */
export const AllowRoles = (...roles: UserRole[]) =>
  SetMetadata(ALLOWED_ROLES_KEY, roles);

/**
 * Runs after `JwtAuthGuard` and before any pipe, so a caller with the wrong
 * role gets 403 `FORBIDDEN_ROLE` before the body, the query or the file is
 * looked at (contract 1.5, rule 1).
 */
@Injectable()
export class RoleAccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ALLOWED_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
    // Deny by default: a route with no `@AllowRoles` is closed to everyone.
    if (roles && user && roles.includes(user.role)) return true;
    throw apiError(
      HttpStatus.FORBIDDEN,
      'FORBIDDEN_ROLE',
      ASSISTANT_MESSAGES.forbidden,
    );
  }
}
