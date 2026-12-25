import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AllowRoles, RoleAccessGuard } from './role-access.guard.js';

class Handlers {
  @AllowRoles('ADMIN')
  adminOnly() {}

  open() {}
}

function context(
  handler: () => void,
  role: string | undefined,
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => Handlers,
    switchToHttp: () => ({
      getRequest: () => ({ user: role ? { role } : undefined }),
    }),
  } as unknown as ExecutionContext;
}

describe('RoleAccessGuard', () => {
  const guard = new RoleAccessGuard(new Reflector());
  const handlers = new Handlers();

  it('lets an allowed role through', () => {
    expect(guard.canActivate(context(handlers.adminOnly, 'ADMIN'))).toBe(true);
  });

  it.each(['PROJECT_MANAGER', 'WORKER', 'VIEWER', undefined])(
    'refuses %s with 403 FORBIDDEN_ROLE',
    (role) => {
      expect(() =>
        guard.canActivate(context(handlers.adminOnly, role)),
      ).toThrowError(
        expect.objectContaining({
          status: 403,
          response: expect.objectContaining({ code: 'FORBIDDEN_ROLE' }),
        }),
      );
    },
  );

  it('denies a route with no role list, whatever the role', () => {
    for (const role of ['ADMIN', 'PROJECT_MANAGER', 'WORKER', 'VIEWER']) {
      expect(() =>
        guard.canActivate(context(handlers.open, role)),
      ).toThrowError(
        expect.objectContaining({
          status: 403,
          response: expect.objectContaining({ code: 'FORBIDDEN_ROLE' }),
        }),
      );
    }
  });
});
