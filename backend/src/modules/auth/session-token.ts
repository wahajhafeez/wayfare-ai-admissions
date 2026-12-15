import { createHash, randomBytes } from 'node:crypto';

const DAY_MS = 86_400_000;

/** 256-bit opaque bearer token. Only its hash is persisted. */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function sessionExpiry(now: Date, ttlDays: number): Date {
  return new Date(now.getTime() + ttlDays * DAY_MS);
}

/** Parses `Authorization: Bearer <token>`; returns null for anything else. */
export function parseBearer(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(header.trim());
  return match?.[1] ?? null;
}
