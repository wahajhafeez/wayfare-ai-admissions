import { HttpStatus, type PipeTransform } from '@nestjs/common';
import { ERROR_CODES } from '@wayfare/shared';
import type { z } from 'zod';
import { AppException } from '../http/app.exception.js';

/** Validates and transforms input with a @wayfare/shared zod schema. Use per-parameter. */
export class ZodValidationPipe<S extends z.ZodType> implements PipeTransform<
  unknown,
  z.output<S>
> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_FAILED,
        'Request is invalid',
        result.error.issues.map((issue) => ({
          path: issue.path.map((p) => (typeof p === 'symbol' ? String(p) : p)),
          message: issue.message,
        })),
      );
    }
    return result.data;
  }
}
