import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { extractAccessToken, isAccessTokenPayload } from '../access-token.js';
import { AuthService } from '../auth.service.js';
import {
  INVALID_TOKEN_MESSAGE,
  MISSING_TOKEN_MESSAGE,
  type AuthenticatedRequest,
} from '../auth.types.js';
import { sessionExpired } from '../session-lifetime.js';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = extractAccessToken(request);
    if (!token) throw new UnauthorizedException(MISSING_TOKEN_MESSAGE);

    let payload: unknown;
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch (error) {
      if (error instanceof Error && error.name === 'TokenExpiredError') {
        throw sessionExpired();
      }
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    }
    if (!isAccessTokenPayload(payload))
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);

    const principal = await this.authService.resolveSession(payload);
    request.user = principal.user;
    request.session = principal.session;
    return true;
  }
}
