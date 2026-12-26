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
    // Only applied where a route opts in with @UseGuards (sign-in, sign-up, document complete).
    RateLimitModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
    UsersRepository,
    SessionsRepository,
    SignInFailuresRepository,
    // Order matters: authenticate first, then authorize.
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    // Then the per-user budget: needs req.auth, which SessionGuard set.
    { provide: APP_GUARD, useClass: UserRateLimitGuard },
  ],
  exports: [AuthService, UsersRepository, PasswordService],
})
export class AuthModule {}
