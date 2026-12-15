import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import {
  portalInputSchema,
  type Country,
  type Portal,
  type PortalInput,
} from '@wayfare/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentAuth, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { actorOf } from './actor.js';
import { CatalogService } from './catalog.service.js';

const idParam = new ZodValidationPipe(z.uuid());

/** Admin-only in T5. Students read the catalog through matching (T7). */
@Roles('platform_admin')
@Controller('admin')
export class PortalsController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('countries')
  countries(): Promise<Country[]> {
    return this.catalog.listCountries();
  }

  @Get('application-portals')
  list(): Promise<Portal[]> {
    return this.catalog.listPortals();
  }

  @Post('application-portals')
  @HttpCode(201)
  create(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Body(new ZodValidationPipe(portalInputSchema)) body: PortalInput,
  ): Promise<Portal> {
    return this.catalog.createPortal(body, actorOf(auth, req));
  }

  @Put('application-portals/:id')
  update(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
    @Body(new ZodValidationPipe(portalInputSchema)) body: PortalInput,
  ): Promise<Portal> {
    return this.catalog.updatePortal(id, body, actorOf(auth, req));
  }
}
