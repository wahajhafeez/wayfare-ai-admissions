import { ERROR_CODES } from '@wayfare/shared';
import { z } from 'zod';
import { ApiError } from '@/lib/api/api-error';

export type AuthField = 'fullName' | 'email' | 'password';

export interface AuthFormState {
  message?: string;
  fieldErrors?: Partial<Record<AuthField, string>>;
  /** Re-populates non-secret fields after a failed submit. Passwords are never echoed back. */
  values?: { fullName?: string; email?: string };
}

export function fieldErrorsFrom(error: z.ZodError): AuthFormState['fieldErrors'] {
  const flat = z.flattenError(error).fieldErrors as Partial<Record<string, string[]>>;
  const result: Partial<Record<AuthField, string>> = {};
  for (const field of ['fullName', 'email', 'password'] as const) {
    const first = flat[field]?.[0];
    if (first) result[field] = first;
  }
  return result;
}

export function formStateFromError(error: unknown): AuthFormState {
  if (error instanceof ApiError) {
    switch (error.code) {
      case ERROR_CODES.EMAIL_TAKEN:
        return { fieldErrors: { email: 'An account with this email already exists. Try signing in.' } };
      case ERROR_CODES.INVALID_CREDENTIALS:
        return { message: 'Email or password is incorrect.' };
      case ERROR_CODES.RATE_LIMITED:
        return { message: rateLimitedMessage(error.details) };
      case ERROR_CODES.VALIDATION_FAILED:
        return { message: 'Please check the highlighted fields and try again.' };
    }
  }
  return { message: "We couldn't complete that right now. Please try again in a moment." + devCause(error) };
}

/** The lockout says how long it lasts (`retryAfterSeconds`); the per-address throttle is a minute. */
export function rateLimitedMessage(details: unknown): string {
  const seconds = (details as { retryAfterSeconds?: unknown } | undefined)?.retryAfterSeconds;
  if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 90) {
    const minutes = Math.ceil(seconds / 60);
    return `Too many sign-in attempts. Please wait ${minutes} minutes and try again.`;
  }
  return 'Too many attempts. Please wait a minute and try again.';
}

/** Development only: append the API's underlying cause (e.g. ECONNREFUSED) so failures are obvious locally. */
export function devCause(error: unknown): string {
  if (process.env.NODE_ENV !== 'development') return '';
  if (error instanceof ApiError) {
    const cause = (error.details as { cause?: unknown } | undefined)?.cause;
    return ` [dev: ${error.status} ${error.code}${cause ? ` — ${String(cause)}` : ''}${error.requestId ? `, request ${error.requestId}` : ''}]`;
  }
  return ` [dev: ${error instanceof Error ? error.message : String(error)}]`;
}
