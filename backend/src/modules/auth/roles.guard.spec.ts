import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@wayfare/shared';
import { AppException } from '../../common/http/app.exception.js';
import { RolesGuard } from './roles.guard.js';

function contextWith(
  role: UserRole | undefined,
  required: UserRole[] | undefined,
) {
  const reflector = new Reflector();
  vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(required);
  const ctx = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({
        auth: role ? { userId: 'u', sessionId: 's', role } : undefined,
      }),
    }),
  } as unknown as ExecutionContext;
  return { guard: new RolesGuard(reflector), ctx };
}

describe('RolesGuard', () => {
  it('allows any signed-in user when no roles are required', () => {
    const { guard, ctx } = contextWith('student', undefined);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('allows a matching role', () => {
    const { guard, ctx } = contextWith('platform_admin', ['platform_admin']);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('throws FORBIDDEN for a non-matching role', () => {
    const { guard, ctx } = contextWith('student', ['platform_admin']);
    expect(() => guard.canActivate(ctx)).toThrow(AppException);
  });
});
