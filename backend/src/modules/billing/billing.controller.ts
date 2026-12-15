import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import {
  ERROR_CODES,
  type AssessmentStatus,
  type Payment,
} from '@wayfare/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentAuth, Roles } from '../../common/decorators/auth.decorators.js';
import { AppException } from '../../common/http/app.exception.js';
import { requestMeta } from '../../common/http/request-meta.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { BillingService } from './billing.service.js';

const idParam = new ZodValidationPipe(z.uuid());
const idempotencyKey = z.string().trim().min(8).max(200);

@Roles('student')
@Controller('billing/assessment')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  status(@CurrentAuth() auth: AuthContext): Promise<AssessmentStatus> {
    return this.billing.status(auth.userId);
  }

  /** Starts a checkout. Requires an Idempotency-Key header (API standards). */
  @Post('checkout')
  @HttpCode(201)
  checkout(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<Payment> {
    const parsed = idempotencyKey.safeParse(key);
    if (!parsed.success) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_FAILED,
        'Idempotency-Key header is required',
      );
    }
    return this.billing.checkout(auth.userId, parsed.data, requestMeta(req));
  }

  /** Development test checkout only (404 with a real provider). */
  @Post('test-payments/:id/complete')
  @HttpCode(200)
  completeTest(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Param('id', idParam) id: string,
  ): Promise<AssessmentStatus> {
    return this.billing.completeTestPayment(auth.userId, id, requestMeta(req));
  }
}
