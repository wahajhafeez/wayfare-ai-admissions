import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { UserRateLimitGuard } from '../../common/guards/user-rate-limit.guard.js';
import { RateLimitModule } from '../../common/rate-limit/rate-limit.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import { RolesGuard } from './roles.guard.js';
import { SessionGuard } from './session.guard.js';
import { SessionsRepository } from './sessions.repository.js';
import { SignInFailuresRepository } from './sign-in-failures.repository.js';
import { UsersRepository } from './users.repository.js';

@Module({
  imports: [
    AuditModule,
    // Per-address limits where a route opts in (sign-in, sign-up) and the per-user budget below.
    RateLimitModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
    UsersRepository,
    SessionsRepository,
    SignInFailuresRepository,
    // Order matters: authenticate, count the request against the user's budget (so refused
    // requests count too), then authorize.
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: UserRateLimitGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [AuthService, UsersRepository, PasswordService],
})
export class AuthModule {}
