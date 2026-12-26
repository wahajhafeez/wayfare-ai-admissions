import { existsSync } from 'node:fs';
import { z } from 'zod';

export const ENV = Symbol('ENV');

const envSchema = z
  .object({
    /**
     * Required, with no default. The test payment provider, the no-op malware scanner and the fake
     * LLM are refused only when this says `production`; a default of `development` would switch
     * all three on for a deployment that simply forgot the variable.
     */
    NODE_ENV: z.enum(['development', 'test', 'production'], {
      error:
        'is required: development on your machine (backend/.env), production when deployed',
    }),
    PORT: z.coerce.number().int().positive().default(4000),
    /**
     * A deployment that is openly a demo (D4/D9 not decided): the three development-only
     * providers are allowed under NODE_ENV=production, the start-up log says so on every boot, and
     * the web app shows a banner. Never for real students' documents or money.
     */
    DEMO_MODE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    /** Run the pg-boss worker inside the API process (one free-tier service instead of two). */
    WORKER_IN_PROCESS: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    /**
     * When set, every request except /health* must carry `x-wayfare-gateway: <secret>`; the Next.js
     * server is the only caller that has it, so the public API address serves nothing to anyone else.
     */
    API_GATEWAY_SECRET: z.string().min(32).optional(),
    DATABASE_URL: z
      .string()
      .startsWith('postgres', { message: 'must be a postgres:// URL' }),
    /** `require` encrypts without verifying the server certificate (hosted Postgres with a private CA). */
    DATABASE_SSL: z.enum(['disable', 'require']).default('disable'),
    /** Connections per pool: the app pool and, separately, pg-boss. Hosted poolers cap these low. */
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
    QUEUE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(5),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    /** Per-IP limit for sign-in and sign-up. Behind the Next.js BFF this relies on TRUST_PROXY_HOPS. */
    AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(20),
    /** Per-user limit across every authenticated route (UserRateLimitGuard). */
    USER_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(300),
    /** Number of reverse-proxy hops in front of the API (Next.js server counts as one). 0 = trust none. */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),

    /** Private bucket for student documents. In production: SSE-KMS default encryption + block public access. */
    S3_BUCKET: z.string().min(3),
    S3_REGION: z.string().default('eu-central-1'),
    /** Set for MinIO/other S3-compatible storage; leave unset for AWS S3. */
    S3_ENDPOINT: z.url().optional(),
    /** Leave unset on AWS to use the default credential chain (IAM role). */
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),

    /**
     * AI layer (T4). `fake` needs no key and returns low-confidence readings, so the whole flow works
     * locally without an LLM. One provider at a time, behind the LlmClient port (ADR-013).
     */
    LLM_PROVIDER: z.enum(['gemini', 'fake']).default('fake'),
    LLM_MODEL: z.string().min(1).default('gemini-3.5-flash'),
    LLM_API_KEY: z.string().optional(),
    /** Per-call timeout for the LLM provider. */
    LLM_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(300_000)
      .default(90_000),

    /** Malware scan before a document is analysed (D9). `none` is refused in production. */
    MALWARE_SCANNER: z.enum(['none']).default('none'),

    /**
     * Payments (T10). `dev` is an in-app test checkout — no money moves — and is refused in
     * production. The real Pakistani provider (D4) is added as another value behind PaymentProvider.
     */
    PAYMENT_PROVIDER: z.enum(['dev']).default('dev'),
    /** One-time assessment price in minor units. Placeholder until pricing is validated (PDF §15). */
    ASSESSMENT_PRICE_MINOR: z.coerce.number().int().min(0).default(500_000),
    ASSESSMENT_CURRENCY: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .default('PKR'),
  })
  .superRefine((env, ctx) => {
    // `test` keeps the development-only providers on, so it is only accepted under the test
    // runner (Vitest sets VITEST). A deployment can't use it to dodge the production gates.
    if (env.NODE_ENV === 'test' && !process.env.VITEST) {
      ctx.addIssue({
        code: 'custom',
        path: ['NODE_ENV'],
        message: 'test is only for the automated tests',
      });
    }
    if (env.LLM_PROVIDER === 'gemini' && !env.LLM_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['LLM_API_KEY'],
        message:
          'is required when LLM_PROVIDER=gemini (create one at https://aistudio.google.com)',
      });
    }
    // Without the secret the public API address serves everyone and the client IP is whatever the
    // caller says (X-Forwarded-For is appended to, not replaced, by most platforms).
    if (env.NODE_ENV === 'production' && !env.API_GATEWAY_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['API_GATEWAY_SECRET'],
        message: 'is required in production: the API must only answer the web server',
      });
    }
    // The URL's own sslmode would silently override DATABASE_SSL (`disable` → plaintext).
    if (env.DATABASE_SSL === 'require' && /[?&]sslmode=/i.test(env.DATABASE_URL)) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'must not carry sslmode= when DATABASE_SSL=require decides the TLS mode',
      });
    }
    const realDeployment = env.NODE_ENV === 'production' && !env.DEMO_MODE;
    if (realDeployment && env.MALWARE_SCANNER === 'none') {
      ctx.addIssue({
        code: 'custom',
        path: ['MALWARE_SCANNER'],
        message:
          'must be a real scanner in production — uploaded documents are analysed (D9)',
      });
    }
    if (realDeployment && env.PAYMENT_PROVIDER === 'dev') {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_PROVIDER'],
        message:
          'dev is a test checkout — choose the real provider in production (D4)',
      });
    }
    if (realDeployment && env.LLM_PROVIDER === 'fake') {
      ctx.addIssue({
        code: 'custom',
        path: ['LLM_PROVIDER'],
        message: 'fake is for development only',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/**
 * Second gate, next to env validation: a development-only adapter refuses to be built in
 * production even if validation is bypassed or a new code path forgets it.
 */
export function assertNotProduction(
  env: Pick<Env, 'NODE_ENV' | 'DEMO_MODE'>,
  what: string,
) {
  if (env.NODE_ENV === 'production' && !env.DEMO_MODE)
    throw new Error(
      `${what} is for development only and can't run in production`,
    );
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid environment configuration:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}

/** Development-only adapters that are switched on, for a loud line in the start-up log. */
export function devOnlyProviders(env: Env): string[] {
  return [
    env.DEMO_MODE ? 'DEMO_MODE (production gates relaxed; sample data only)' : null,
    env.PAYMENT_PROVIDER === 'dev'
      ? 'test payment provider (no money moves)'
      : null,
    env.MALWARE_SCANNER === 'none' ? 'no malware scanner' : null,
    env.LLM_PROVIDER === 'fake' ? 'fake LLM (placeholder readings)' : null,
  ].filter((x): x is string => x !== null);
}

/** Loads backend/.env into process.env when present (Node >= 22 built-in, no dotenv). */
export function loadEnvFile(path = '.env'): void {
  if (existsSync(path)) process.loadEnvFile(path);
}
