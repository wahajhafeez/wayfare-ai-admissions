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
  sourceInputSchema,
  sourceListQuerySchema,
  verifySourceInputSchema,
  type Source,
  type SourceInput,
  type VerificationLog,
  type VerifySourceInput,
} from '@wayfare/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentAuth, Roles } from '../../common/decorators/auth.decorators.js';
import { requestMeta } from '../../common/http/request-meta.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { SourcesService } from './sources.service.js';

const idParam = new ZodValidationPipe(z.uuid());

/** Admin-only. Sources are retired (status), never deleted: facts keep citing them. */
@Roles('platform_admin')
@Controller('admin/sources')
export class SourcesController {
  constructor(private readonly sources: SourcesService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(sourceListQuerySchema))
    query: z.infer<typeof sourceListQuerySchema>,
  ) {
    return this.sources.list(query);
  }

  @Get(':id')
  get(@Param('id', idParam) id: string): Promise<Source> {
    return this.sources.get(id);
  }

  @Post()
  @HttpCode(201)
  create(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Body(new ZodValidationPipe(sourceInputSchema)) body: SourceInput,
  ): Promise<Source> {
    return this.sources.create(body, {
      userId: auth.userId,
      meta: requestMeta(req),
    });
  }

  @Put(':id')
  update(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(sourceInputSchema)) body: SourceInput,
  ): Promise<Source> {
    return this.sources.update(id, body, {
      userId: auth.userId,
      meta: requestMeta(req),
    });
  }

  /** An admin re-checked the page by hand (T6). */
  @Post(':id/verify')
  @HttpCode(200)
  verify(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(verifySourceInputSchema))
    body: VerifySourceInput,
  ): Promise<Source> {
    return this.sources.verify(id, body, {
      userId: auth.userId,
      meta: requestMeta(req),
    });
  }

  /** Change history of the source and of every fact citing it, newest first (max 100). */
  @Get(':id/logs')
  async logs(@Param('id', idParam) id: string): Promise<VerificationLog[]> {
    await this.sources.get(id); // 404 for unknown ids
    return this.sources.history(id);
  }
}
