import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  universityInputSchema,
  universityListQuerySchema,
  type University,
  type UniversityInput,
} from '@wayfare/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentAuth, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { actorOf } from './actor.js';
import { CatalogService, type Page } from './catalog.service.js';

const idParam = new ZodValidationPipe(z.uuid());

@Roles('platform_admin')
@Controller('admin/universities')
export class UniversitiesController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(universityListQuerySchema))
    query: z.infer<typeof universityListQuerySchema>,
  ): Promise<Page<University>> {
    return this.catalog.listUniversities(query);
  }

  @Get(':id')
  get(@Param('id', idParam) id: string): Promise<University> {
    return this.catalog.getUniversity(id);
  }

  @Post()
  @HttpCode(201)
  create(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Body(new ZodValidationPipe(universityInputSchema)) body: UniversityInput,
  ): Promise<University> {
    return this.catalog.createUniversity(body, actorOf(auth, req));
  }

  @Put(':id')
  update(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(universityInputSchema)) body: UniversityInput,
  ): Promise<University> {
    return this.catalog.updateUniversity(id, body, actorOf(auth, req));
  }
}
