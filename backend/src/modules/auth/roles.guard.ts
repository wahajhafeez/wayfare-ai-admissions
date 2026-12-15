import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES, type UserRole } from '@wayfare/shared';
import type { Request } from 'express';
import { ROLES_KEY } from '../../common/decorators/auth.decorators.js';
import { AppException } from '../../common/http/app.exception.js';

/** Global guard, runs after SessionGuard. Routes without @Roles() are open to any signed-in user. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!roles?.length) return true;

    const role = context.switchToHttp().getRequest<Request>().auth?.role;
    if (role && roles.includes(role)) return true;
    throw new AppException(
      HttpStatus.FORBIDDEN,
      ERROR_CODES.FORBIDDEN,
      'You do not have access',
    );
  }
}
