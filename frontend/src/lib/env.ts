import 'server-only';
import { z } from 'zod';

const serverEnvSchema = z.object({
  /** NestJS API base, e.g. http://localhost:4000/api/v1. Server-side only — never NEXT_PUBLIC_. */
  API_URL: z.url(),
  /** Same value as the API's API_GATEWAY_SECRET; sent on every API call. Unset locally. */
  API_GATEWAY_SECRET: z.string().min(32).optional(),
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
