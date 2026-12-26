import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Inject,
  Logger,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import {
  ERROR_CODES,
  type ApiErrorBody,
  type ErrorCode,
} from '@wayfare/shared';
import type { Request, Response } from 'express';
import { ENV, type Env } from '../../config/env.js';
import { describe as describeError } from '../../health/health.controller.js';
import { safeError, safeStack } from '../http/safe-error.js';
import { AppException } from '../http/app.exception.js';

const CODE_BY_STATUS: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: ERROR_CODES.VALIDATION_FAILED,
  [HttpStatus.UNAUTHORIZED]: ERROR_CODES.UNAUTHENTICATED,
  [HttpStatus.FORBIDDEN]: ERROR_CODES.FORBIDDEN,
  [HttpStatus.NOT_FOUND]: ERROR_CODES.NOT_FOUND,
  [HttpStatus.CONFLICT]: ERROR_CODES.CONFLICT,
  [HttpStatus.TOO_MANY_REQUESTS]: ERROR_CODES.RATE_LIMITED,
};

/** Maps every error to the API error envelope. Never leaks stacks, SQL or provider errors. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(@Inject(ENV) private readonly env: Env) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const requestId = req.requestId ?? 'unknown';

    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ErrorCode = ERROR_CODES.INTERNAL;
    let message = 'Something went wrong';
    let details: unknown;

    if (exception instanceof AppException) {
      status = exception.getStatus();
      code = exception.code;
      message = exception.message;
      details = exception.details;
      // A lockout says how long to wait, like the throttle does.
      const retry = (details as { retryAfterSeconds?: unknown } | undefined)?.retryAfterSeconds;
      if (status === HttpStatus.TOO_MANY_REQUESTS && typeof retry === 'number' && Number.isFinite(retry))
        res.setHeader('Retry-After', String(Math.max(1, Math.ceil(retry))));
    } else if (exception instanceof ThrottlerException) {
      status = HttpStatus.TOO_MANY_REQUESTS;
      code = ERROR_CODES.RATE_LIMITED;
      message = 'Too many attempts. Please wait a minute and try again.';
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code =
        CODE_BY_STATUS[status] ??
        (status >= 500 ? ERROR_CODES.INTERNAL : ERROR_CODES.CONFLICT);
      message = status >= 500 ? message : exception.message;
    }

    // In development only, say why a 500 happened so it's visible in the browser's network tab.
    if (status >= 500 && this.env.NODE_ENV === 'development') {
      details = { cause: describeError(exception) };
    }

    if (status >= 500) {
      // Never the raw stack: a query error's message carries the statement's parameters.
      this.logger.error(
        { requestId, path: req.path, error: safeError(exception), stack: safeStack(exception) },
        'Unhandled error',
      );
    }

    const body: ApiErrorBody = {
      error: {
        code,
        message,
        requestId,
        ...(details === undefined ? {} : { details }),
      },
    };
    res.status(status).json(body);
  }
}
