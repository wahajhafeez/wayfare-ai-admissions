import { HttpException } from '@nestjs/common';
import type { ErrorCode } from '@wayfare/shared';

/** Domain error carrying a stable error code for the envelope. */
export class AppException extends HttpException {
  constructor(
    status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message, status);
  }
}
