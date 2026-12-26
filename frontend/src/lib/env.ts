import 'server-only';
import { z } from 'zod';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

const serverEnvSchema = z
  .object({
    /** NestJS API base, e.g. http://localhost:4000/api/v1. Server-side only — never NEXT_PUBLIC_. */
    API_URL: z.url(),
    /** Same value as the API's API_GATEWAY_SECRET; sent on every API call. Unset locally. */
    API_GATEWAY_SECRET: z.string().min(32).optional(),
  })
  .refine((e) => LOCAL_HOSTS.has(new URL(e.API_URL).hostname) || e.API_URL.startsWith('https://'), {
    path: ['API_URL'],
    message: 'must be https:// unless it points at localhost (the gateway secret travels in a header)',
  });

let cached: z.infer<typeof serverEnvSchema> | undefined;

/** Parsed lazily on first request so `next build` doesn't need runtime secrets. */
export function serverEnv() {
  cached ??= serverEnvSchema.parse({
    API_URL: process.env.API_URL,
    API_GATEWAY_SECRET: process.env.API_GATEWAY_SECRET || undefined,
  });
  return cached;
}
