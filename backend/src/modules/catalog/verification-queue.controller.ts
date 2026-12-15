import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import {
  conflictInputSchema,
  type Conflict,
  type ConflictInput,
  type VerificationQueue,
} from '@wayfare/shared';
import type { Request } from 'express';
import { CurrentAuth, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { actorOf } from './actor.js';
import { CatalogService } from './catalog.service.js';

/** Verification endpoints that need to know catalog facts (T6). */
@Roles('platform_admin')
@Controller('admin')
export class VerificationQueueController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('verification-queue')
  queue(): Promise<VerificationQueue> {
    return this.catalog.verificationQueue();
  }

  /** Flag that two sources disagree about a fact. Never changes the fact. */
  @Post('conflicts')
  @HttpCode(201)
  flag(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Body(new ZodValidationPipe(conflictInputSchema)) body: ConflictInput,
  ): Promise<Conflict> {
    return this.catalog.flagConflict(body, actorOf(auth, req));
  }
}
