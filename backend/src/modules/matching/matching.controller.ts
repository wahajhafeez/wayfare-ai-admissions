import { Controller, Delete, Get, HttpCode, Param, Put } from '@nestjs/common';
import type { MatchDetail, MatchesResponse } from '@wayfare/shared';
import { z } from 'zod';
import { CurrentAuth, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { MatchingService } from './matching.service.js';

const idParam = new ZodValidationPipe(z.uuid());

/** The signed-in student's matches. Verdicts only — never a score or chance (product rule #1). */
@Roles('student')
@Controller('matches')
export class MatchingController {
  constructor(private readonly matching: MatchingService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext): Promise<MatchesResponse> {
    return this.matching.list(auth.userId);
  }

  @Get(':programId')
  detail(
    @CurrentAuth() auth: AuthContext,
    @Param('programId', idParam) programId: string,
  ): Promise<MatchDetail> {
    return this.matching.detail(auth.userId, programId);
  }

  @Put(':programId/shortlist')
  @HttpCode(204)
  shortlist(
    @CurrentAuth() auth: AuthContext,
    @Param('programId', idParam) programId: string,
  ): Promise<void> {
    return this.matching.setShortlisted(auth.userId, programId, true);
  }

  @Delete(':programId/shortlist')
  @HttpCode(204)
  unshortlist(
    @CurrentAuth() auth: AuthContext,
    @Param('programId', idParam) programId: string,
  ): Promise<void> {
    return this.matching.setShortlisted(auth.userId, programId, false);
  }
}
