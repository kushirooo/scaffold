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
import { STAKEHOLDER_MESSAGES } from './stakeholder.texts.js';

const ROLES_KEY = 'stakeholder-updates:roles';

/** The roles that can use a route at all (contract 1.5, step 1). */
export const AllowRoles = (...roles: UserRole[]) =>
  SetMetadata(ROLES_KEY, roles);

/**
 * Runs after `JwtAuthGuard` and before the body is validated, so a role that
 * cannot use the route gets 403 whatever it sends (contract 1.5).
 */
@Injectable()
export class StakeholderRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
    if (!roles || !user || !roles.includes(user.role)) {
      throw apiError(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_ROLE',
        STAKEHOLDER_MESSAGES.forbidden,
      );
    }
    return true;
  }
}
