import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  deadlineInputSchema,
  languageRequirementInputSchema,
  programInputSchema,
  programListQuerySchema,
  programUpdateSchema,
  reactivateProgramInputSchema,
  requirementInputSchema,
  type Deadline,
  type DeadlineInput,
  type LanguageRequirement,
  type LanguageRequirementInput,
  type ProgramDetail,
  type ProgramInput,
  type ProgramSummary,
  type ProgramUpdate,
  type ReactivateProgramInput,
  type Requirement,
  type RequirementInput,
} from '@wayfare/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentAuth, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { actorOf } from './actor.js';
import { CatalogService, type Page } from './catalog.service.js';

const idParam = new ZodValidationPipe(z.uuid());

/** Programs and their facts. Facts are retired with DELETE (kept for history), never removed. */
@Roles('platform_admin')
@Controller('admin/programs')
export class ProgramsController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(programListQuerySchema))
    query: z.infer<typeof programListQuerySchema>,
  ): Promise<Page<ProgramSummary>> {
    return this.catalog.listPrograms(query);
  }

  @Get(':id')
  get(@Param('id', idParam) id: string): Promise<ProgramDetail> {
    return this.catalog.getProgram(id);
  }

  @Post()
  @HttpCode(201)
  create(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Body(new ZodValidationPipe(programInputSchema)) body: ProgramInput,
  ): Promise<ProgramDetail> {
    return this.catalog.createProgram(body, actorOf(auth, req));
  }

  @Put(':id')
  update(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(programUpdateSchema)) body: ProgramUpdate,
  ): Promise<ProgramDetail> {
    return this.catalog.updateProgram(id, body, actorOf(auth, req));
  }

  /** Admin re-checked a flagged program's facts: back to active, with a note in the log. */
  @Post(':id/reactivate')
  @HttpCode(200)
  reactivate(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(reactivateProgramInputSchema))
    body: ReactivateProgramInput,
  ): Promise<ProgramDetail> {
    return this.catalog.reactivateProgram(id, body, actorOf(auth, req));
  }

  // ─── Requirements ───

  @Post(':id/requirements')
  @HttpCode(201)
  addRequirement(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(requirementInputSchema)) body: RequirementInput,
  ): Promise<Requirement> {
    return this.catalog.addRequirement(id, body, actorOf(auth, req));
  }

  @Put(':id/requirements/:factId')
  updateRequirement(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Param('factId', idParam) factId: string,
    @Body(new ZodValidationPipe(requirementInputSchema)) body: RequirementInput,
  ): Promise<Requirement> {
    return this.catalog.updateRequirement(id, factId, body, actorOf(auth, req));
  }

  @Delete(':id/requirements/:factId')
  @HttpCode(204)
  retireRequirement(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Param('factId', idParam) factId: string,
  ): Promise<void> {
    return this.catalog.retireFact(
      'requirement',
      id,
      factId,
      actorOf(auth, req),
    );
  }

  // ─── Language requirements ───

  @Post(':id/language-requirements')
  @HttpCode(201)
  addLanguageRequirement(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(languageRequirementInputSchema))
    body: LanguageRequirementInput,
  ): Promise<LanguageRequirement> {
    return this.catalog.addLanguageRequirement(id, body, actorOf(auth, req));
  }

  @Put(':id/language-requirements/:factId')
  updateLanguageRequirement(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Param('factId', idParam) factId: string,
    @Body(new ZodValidationPipe(languageRequirementInputSchema))
    body: LanguageRequirementInput,
  ): Promise<LanguageRequirement> {
    return this.catalog.updateLanguageRequirement(
      id,
      factId,
      body,
      actorOf(auth, req),
    );
  }

  @Delete(':id/language-requirements/:factId')
  @HttpCode(204)
  retireLanguageRequirement(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Param('factId', idParam) factId: string,
  ): Promise<void> {
    return this.catalog.retireFact(
      'language_requirement',
      id,
      factId,
      actorOf(auth, req),
    );
  }

  // ─── Deadlines ───

  @Post(':id/deadlines')
  @HttpCode(201)
  addDeadline(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(deadlineInputSchema)) body: DeadlineInput,
  ): Promise<Deadline> {
    return this.catalog.addDeadline(id, body, actorOf(auth, req));
  }

  @Put(':id/deadlines/:factId')
  updateDeadline(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Param('factId', idParam) factId: string,
    @Body(new ZodValidationPipe(deadlineInputSchema)) body: DeadlineInput,
  ): Promise<Deadline> {
    return this.catalog.updateDeadline(id, factId, body, actorOf(auth, req));
  }

  @Delete(':id/deadlines/:factId')
  @HttpCode(204)
  retireDeadline(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Param('factId', idParam) factId: string,
  ): Promise<void> {
    return this.catalog.retireFact('deadline', id, factId, actorOf(auth, req));
  }
}
