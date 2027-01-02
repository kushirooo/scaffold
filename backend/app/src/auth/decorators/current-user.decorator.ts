import {
  createParamDecorator,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import {
  MISSING_TOKEN_MESSAGE,
  type AuthenticatedRequest,
  type AuthenticatedUser,
} from '../auth.types.js';
import type { Session } from '../../sessions/session.types.js';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      throw new UnauthorizedException(MISSING_TOKEN_MESSAGE);
    }
    return request.user;
  },
);

export const CurrentSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Session => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.session) {
      throw new UnauthorizedException(MISSING_TOKEN_MESSAGE);
    }
    return request.session;
  },
);
