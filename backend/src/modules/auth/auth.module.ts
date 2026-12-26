import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { RateLimitModule } from '../../common/rate-limit/rate-limit.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import { RolesGuard } from './roles.guard.js';
import { SessionGuard } from './session.guard.js';
import { SessionsRepository } from './sessions.repository.js';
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
    // Order matters: authenticate first, then authorize.
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [AuthService, UsersRepository, PasswordService],
})
export class AuthModule {}
