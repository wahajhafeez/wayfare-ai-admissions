import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import {
  attestationRuleInputSchema,
  attestationStepInputSchema,
  updateTaskInputSchema,
  type AttestationRule,
  type AttestationRuleInput,
  type AttestationStep,
  type AttestationStepInput,
  type RoadmapResponse,
  type RoadmapTask,
  type UpdateTaskInput,
} from '@wayfare/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentAuth, Roles } from '../../common/decorators/auth.decorators.js';
import { requestMeta } from '../../common/http/request-meta.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { AttestationService } from './attestation.service.js';
import { RoadmapService } from './roadmap.service.js';

const idParam = new ZodValidationPipe(z.uuid());
const actor = (auth: AuthContext, req: Request) => ({
  userId: auth.userId,
  meta: requestMeta(req),
});

@Roles('student')
@Controller('roadmap')
export class RoadmapController {
  constructor(private readonly roadmap: RoadmapService) {}

  @Get()
  mine(@CurrentAuth() auth: AuthContext): Promise<RoadmapResponse> {
    return this.roadmap.mine(auth.userId);
  }

  @Post()
  @HttpCode(200)
  generate(@CurrentAuth() auth: AuthContext): Promise<RoadmapResponse> {
    return this.roadmap.generate(auth.userId);
  }

  @Patch('tasks/:id')
  setStatus(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(updateTaskInputSchema)) body: UpdateTaskInput,
  ): Promise<RoadmapTask> {
    return this.roadmap.setTaskStatus(auth.userId, id, body.status);
  }
}

/** Attestation rules engine data (product rule #3). */
@Roles('platform_admin')
@Controller('admin')
export class AttestationAdminController {
  constructor(private readonly attestation: AttestationService) {}

  @Get('attestation-steps')
  steps(): Promise<AttestationStep[]> {
    return this.attestation.steps();
  }

  @Post('attestation-steps')
  @HttpCode(201)
  createStep(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Body(new ZodValidationPipe(attestationStepInputSchema))
    body: AttestationStepInput,
  ) {
    return this.attestation.saveStep(null, body, actor(auth, req));
  }

  @Put('attestation-steps/:id')
  updateStep(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(attestationStepInputSchema))
    body: AttestationStepInput,
  ) {
    return this.attestation.saveStep(id, body, actor(auth, req));
  }

  @Get('attestation-rules')
  rules(): Promise<AttestationRule[]> {
    return this.attestation.rules();
  }

  @Post('attestation-rules')
  @HttpCode(201)
  createRule(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Body(new ZodValidationPipe(attestationRuleInputSchema))
    body: AttestationRuleInput,
  ) {
    return this.attestation.saveRule(null, body, actor(auth, req));
  }

  @Put('attestation-rules/:id')
  updateRule(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(attestationRuleInputSchema))
    body: AttestationRuleInput,
  ) {
    return this.attestation.saveRule(id, body, actor(auth, req));
  }
}
