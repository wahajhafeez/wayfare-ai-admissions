import { Inject, Injectable, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  getOptionsToken,
  getStorageToken,
  type ThrottlerModuleOptions,
  type ThrottlerRequest,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import type { Request } from 'express';
import { ENV, type Env } from '../../config/env.js';
import { UserThrottlerGuard } from './user-throttler.guard.js';

/**
 * The global per-user budget (APP_GUARD, after SessionGuard): every authenticated request counts
 * against `USER_RATE_LIMIT_PER_MINUTE` for that user, whatever the route. Public routes are not
 * counted here — behind the BFF they would all share one address — they keep their own
 * `@UseGuards(ThrottlerGuard)` where it matters (sign-in, sign-up). A route-level `@Throttle` still
 * applies on top (document completion has its own, tighter, budget).
 */
@Injectable()
export class UserRateLimitGuard extends UserThrottlerGuard {
  constructor(
    @Inject(getOptionsToken()) options: ThrottlerModuleOptions,
    @Inject(getStorageToken()) storage: ThrottlerStorage,
    reflector: Reflector,
    @Inject(ENV) private readonly env: Env,
  ) {
    super(options, storage, reflector);
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    if (!req.auth) return true;
    return super.canActivate(context);
  }

  protected override handleRequest(props: ThrottlerRequest): Promise<boolean> {
    // The module's default options are the auth budget; this guard has its own, wider one.
    return super.handleRequest({
      ...props,
      limit: this.env.USER_RATE_LIMIT_PER_MINUTE,
      ttl: 60_000,
      // One counter per user across every route (the library default keys per handler), and a
      // different key from the route-level UserThrottlerGuard so nothing is counted twice.
      generateKey: (_context, tracker, name) => `user-budget:${name}:${tracker}`,
    });
  }
}
