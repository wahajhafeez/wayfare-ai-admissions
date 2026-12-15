import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  conflictStatusSchema,
  resolveConflictInputSchema,
  type Conflict,
  type ResolveConflictInput,
} from '@wayfare/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentAuth, Roles } from '../../common/decorators/auth.decorators.js';
import { requestMeta } from '../../common/http/request-meta.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { ConflictsService } from './conflicts.service.js';

const idParam = new ZodValidationPipe(z.uuid());
const listQuery = z.object({
  status: conflictStatusSchema.optional(),
  programId: z.uuid().optional(),
});

/** Listing and resolving conflicts. Flagging lives with the catalog, which knows the facts. */
@Roles('platform_admin')
@Controller('admin/conflicts')
export class ConflictsController {
  constructor(private readonly conflicts: ConflictsService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(listQuery)) query: z.infer<typeof listQuery>,
  ): Promise<Conflict[]> {
    return this.conflicts.list(query);
  }

  @Post(':id/resolve')
  @HttpCode(200)
  resolve(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(resolveConflictInputSchema))
    body: ResolveConflictInput,
  ): Promise<Conflict> {
    return this.conflicts.resolve(id, body, {
      userId: auth.userId,
      meta: requestMeta(req),
    });
  }
}
