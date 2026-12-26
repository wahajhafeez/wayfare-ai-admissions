import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

/**
 * Rate limit keyed by the signed-in user, not the client address. Behind the Next.js BFF every
 * request shares the BFF's address (and `TRUST_PROXY_HOPS` is 0 in development), so a per-address
 * limit would be one limit for everyone. For authenticated routes only: SessionGuard (APP_GUARD)
 * runs first and sets `req.auth`, so the address fallback below is only reached on a `@Public()`
 * route — where it would be one shared bucket, which is why this guard is not used there.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Request): Promise<string> {
    return req.auth ? `user:${req.auth.userId}` : super.getTracker(req);
  }
}
