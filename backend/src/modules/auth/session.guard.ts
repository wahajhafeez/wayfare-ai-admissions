import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES } from '@wayfare/shared';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../../common/decorators/auth.decorators.js';
import { AppException } from '../../common/http/app.exception.js';
import { AuthService } from './auth.service.js';
import { parseBearer } from './session-token.js';

/** Global guard: every route requires a valid session unless marked @Public(). */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const token = parseBearer(req.get('authorization'));
    const auth = token ? await this.auth.authenticate(token) : null;
    if (!auth) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHENTICATED,
        'Not signed in',
      );
    }
    req.auth = auth;
    return true;
  }
}
