import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { UserRole } from '@wayfare/shared';
import type { Request } from 'express';
import type { AuthContext } from '../types/auth-context.js';

export const IS_PUBLIC_KEY = 'wayfare:isPublic';
export const ROLES_KEY = 'wayfare:roles';

/** Opt a route out of the global SessionGuard. Everything is authenticated by default. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Restrict a route to the given roles (checked by RolesGuard after SessionGuard). */
export const Roles = (...roles: [UserRole, ...UserRole[]]) =>
  SetMetadata(ROLES_KEY, roles);

/** The authenticated caller. Only valid on non-@Public routes. */
export const CurrentAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const auth = ctx.switchToHttp().getRequest<Request>().auth;
    if (!auth)
      throw new Error('CurrentAuth used on a route without SessionGuard');
    return auth;
  },
);
