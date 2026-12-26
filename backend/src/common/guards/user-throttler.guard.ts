import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

/**
 * Rate limit keyed by the signed-in user, not the client address. Behind the Next.js BFF every
 * request shares the BFF's address (and `TRUST_PROXY_HOPS` is 0 in development), so a per-address
 * limit would be one limit for everyone. Runs after SessionGuard (APP_GUARD), so `req.auth` is set
 * on every route this guard protects; an unauthenticated request falls back to the address.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Request): Promise<string> {
    return req.auth ? `user:${req.auth.userId}` : `ip:${req.ip ?? 'unknown'}`;
  }
}
