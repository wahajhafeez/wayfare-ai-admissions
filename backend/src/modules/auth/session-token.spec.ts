import {
  generateSessionToken,
  hashSessionToken,
  parseBearer,
  sessionExpiry,
} from './session-token.js';

describe('session tokens', () => {
  it('generates distinct 256-bit url-safe tokens', () => {
    const a = generateSessionToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateSessionToken()).not.toBe(a);
  });

  it('hashes deterministically and never returns the token itself', () => {
    const token = generateSessionToken();
    expect(hashSessionToken(token)).toBe(hashSessionToken(token));
    expect(hashSessionToken(token)).not.toContain(token);
  });

  it('computes absolute expiry from TTL days', () => {
    const now = new Date('2026-11-04T00:00:00Z');
    expect(sessionExpiry(now, 30).toISOString()).toBe(
      '2026-12-04T00:00:00.000Z',
    );
  });

  it('parses only well-formed bearer headers', () => {
    const token = generateSessionToken();
    expect(parseBearer(`Bearer ${token}`)).toBe(token);
    expect(parseBearer(undefined)).toBeNull();
    expect(parseBearer(`Basic ${token}`)).toBeNull();
    expect(parseBearer('Bearer short')).toBeNull();
    expect(parseBearer(`Bearer ${token} extra`)).toBeNull();
  });
});
