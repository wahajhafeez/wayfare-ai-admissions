import 'server-only';
import { apiErrorSchema } from '@wayfare/shared';
import { headers } from 'next/headers';
import type { z } from 'zod';
import { getSessionToken } from '@/lib/auth/session-cookie';
import { serverEnv } from '@/lib/env';
import { ApiError } from './api-error';

/** Longest API call is building a roadmap (a few seconds); anything past this is a failure. */
const API_TIMEOUT_MS = 20_000;

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method?: Method;
  body?: unknown;
  /** Attach the signed-in user's session token. Default true. */
  authenticated?: boolean;
  /** Extra request headers, e.g. Idempotency-Key for checkout. */
  headers?: Record<string, string>;
}

/**
 * The only way the web app talks to the API. Server-side only: forwards the session as a bearer
 * token and the client IP for rate limiting, and parses every response with a shared zod schema.
 */
export async function apiRequest<S extends z.ZodType>(
  path: string,
  schema: S,
  options?: RequestOptions,
): Promise<z.output<S>>;
export async function apiRequest(path: string, schema: null, options?: RequestOptions): Promise<void>;
export async function apiRequest(
  path: string,
  schema: z.ZodType | null,
  { method = 'GET', body, authenticated = true, headers: extra }: RequestOptions = {},
): Promise<unknown> {
  const requestHeaders = new Headers({ accept: 'application/json' });
  if (body !== undefined) requestHeaders.set('content-type', 'application/json');
  const { API_URL, API_GATEWAY_SECRET } = serverEnv();
  if (API_GATEWAY_SECRET) requestHeaders.set('x-wayfare-gateway', API_GATEWAY_SECRET);
  for (const [name, value] of Object.entries(extra ?? {})) requestHeaders.set(name, value);

  if (authenticated) {
    const token = await getSessionToken();
    if (token) requestHeaders.set('authorization', `Bearer ${token}`);
  }

  // The student's address, as the platform in front of Next.js saw it (Vercel sets x-forwarded-for;
  // only trustworthy there). The API believes it only once the gateway secret matched.
  const clientIp = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim();
  if (clientIp) {
    requestHeaders.set('x-forwarded-for', clientIp);
    requestHeaders.set('x-wayfare-client-ip', clientIp);
  }

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    // Never follow a redirect: fetch keeps custom headers (the gateway secret) across origins.
    redirect: 'error',
    // A hung API must not hang the page render or a server action (security rule 4.13).
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });

  if (!response.ok) throw await toApiError(response);
  if (schema === null || response.status === 204) return undefined;
  return schema.parse(await response.json());
}

async function toApiError(response: Response): Promise<ApiError> {
  const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    return new ApiError(response.status, 'INTERNAL', `API responded ${response.status}`);
  }
  const { code, message, requestId, details } = parsed.data.error;
  return new ApiError(response.status, code, message, requestId, details);
}
