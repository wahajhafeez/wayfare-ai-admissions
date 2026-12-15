import { describe, expect, it } from 'vitest';
import { publicUserSchema, signInRequestSchema, signUpRequestSchema } from './index.js';

describe('auth contracts', () => {
  it('normalizes email to trimmed lowercase', () => {
    const parsed = signUpRequestSchema.parse({
      fullName: '  Bilal Raza ',
      email: '  Bilal@Example.COM ',
      password: 'correct horse battery',
    });
    expect(parsed.email).toBe('bilal@example.com');
    expect(parsed.fullName).toBe('Bilal Raza');
  });

  it('enforces the new-password policy on sign-up only', () => {
    expect(
      signUpRequestSchema.safeParse({ fullName: 'A', email: 'a@b.co', password: 'short' }).success,
    ).toBe(false);
    expect(signInRequestSchema.safeParse({ email: 'a@b.co', password: 'short' }).success).toBe(true);
  });

  it('strips unknown fields such as passwordHash from public users', () => {
    const user = publicUserSchema.parse({
      id: '0190b7a2-7c1e-7cc2-9d2e-6a1f2b3c4d5e',
      email: 'a@b.co',
      fullName: 'A',
      role: 'student',
      createdAt: '2026-11-04T00:00:00.000Z',
      passwordHash: 'secret',
    });
    expect(user).not.toHaveProperty('passwordHash');
  });
});
