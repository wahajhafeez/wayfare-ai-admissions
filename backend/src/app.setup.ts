import type { NestExpressApplication } from '@nestjs/platform-express';
import { requestIdMiddleware } from './common/http/request-id.middleware.js';
import type { Env } from './config/env.js';

/**
 * HTTP-level configuration shared by main.ts and the e2e tests, so tests exercise the real setup.
 * No CORS: browsers never call the API directly — the Next.js server does (BFF).
 */
export function configureApp(
  app: NestExpressApplication,
  env: Env,
): NestExpressApplication {
  app.setGlobalPrefix('api/v1');
  app.set(
    'trust proxy',
    env.TRUST_PROXY_HOPS > 0 ? env.TRUST_PROXY_HOPS : false,
  );
  app.disable('x-powered-by');
  app.use(requestIdMiddleware);
  // Every response is JSON for the web server, often personal data: never cached, never sniffed,
  // never framed. HSTS only matters behind TLS and is ignored on plain http.
  app.use(
    (
      _req: unknown,
      res: { setHeader(name: string, value: string): void },
      next: () => void,
    ) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; frame-ancestors 'none'",
      );
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains',
      );
      next();
    },
  );
  app.enableShutdownHooks();
  return app;
}
