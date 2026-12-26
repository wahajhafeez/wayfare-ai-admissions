import { Global, Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { ENV, type Env } from '../../config/env.js';

/**
 * One throttler configuration for the whole API (in-memory storage; fine for one API replica —
 * a shared store is a deploy decision, D5). Every signed-in request counts against the per-user
 * budget (`UserRateLimitGuard`, `USER_RATE_LIMIT_PER_MINUTE`); a route adds its own limit with
 * `@UseGuards(ThrottlerGuard | UserThrottlerGuard)` and, where its budget differs from
 * `AUTH_RATE_LIMIT_PER_MINUTE`, `@Throttle({ default: { limit, ttl } })`.
 */
@Global()
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => [
        { ttl: 60_000, limit: env.AUTH_RATE_LIMIT_PER_MINUTE },
      ],
    }),
  ],
  exports: [ThrottlerModule],
})
export class RateLimitModule {}
