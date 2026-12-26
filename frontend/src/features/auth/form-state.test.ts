import { signUpRequestSchema } from '@wayfare/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api/api-error';
import { fieldErrorsFrom, formStateFromError, rateLimitedMessage } from './form-state';

describe('auth form state', () => {
  it('maps zod errors to the first message per field', () => {
    const result = signUpRequestSchema.safeParse({ fullName: '', email: 'x', password: 'short' });
    if (result.success) throw new Error('expected failure');
    expect(fieldErrorsFrom(result.error)).toEqual({
      fullName: 'Enter your name',
      email: 'Enter a valid email address',
      password: 'Use at least 10 characters',
    });
  });

  it('puts EMAIL_TAKEN on the email field', () => {
    const state = formStateFromError(new ApiError(409, 'EMAIL_TAKEN', 'taken'));
    expect(state.fieldErrors?.email).toMatch(/already exists/);
  });

  it('never reveals which credential was wrong', () => {
    expect(formStateFromError(new ApiError(401, 'INVALID_CREDENTIALS', 'x')).message).toBe(
      'Email or password is incorrect.',
    );
  });

  it('falls back to a generic message for unexpected errors', () => {
    expect(formStateFromError(new TypeError('fetch failed')).message).toMatch(/couldn't complete/);
  });

  it('tells a locked-out student how long the lock lasts', () => {
    expect(rateLimitedMessage(undefined)).toMatch(/wait a minute/);
    expect(rateLimitedMessage({ retryAfterSeconds: 45 })).toMatch(/wait a minute/);
    expect(rateLimitedMessage({ retryAfterSeconds: 870 })).toMatch(/wait 15 minutes/);
    expect(formStateFromError(new ApiError(429, 'RATE_LIMITED', 'x', undefined, { retryAfterSeconds: 600 })).message).toMatch(/10 minutes/);
  });
});
