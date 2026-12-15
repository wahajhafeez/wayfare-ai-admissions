import 'server-only';
import { z } from 'zod';

const serverEnvSchema = z.object({
  /** NestJS API base, e.g. http://localhost:4000/api/v1. Server-side only — never NEXT_PUBLIC_. */
  API_URL: z.url(),
});

let cached: z.infer<typeof serverEnvSchema> | undefined;

/** Parsed lazily on first request so `next build` doesn't need runtime secrets. */
export function serverEnv() {
  cached ??= serverEnvSchema.parse({ API_URL: process.env.API_URL });
  return cached;
}
