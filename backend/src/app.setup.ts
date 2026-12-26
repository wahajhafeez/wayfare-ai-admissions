import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { requestIdMiddleware } from './common/http/request-id.middleware.js';
import type { Env } from './config/env.js';

/** Header the Next.js server uses to pass on the student's address (see gatewayGuard). */
export const CLIENT_IP_HEADER = 'x-wayfare-client-ip';

/**
 * With API_GATEWAY_SECRET set, only the Next.js server (which sends it) gets anything but 404 from
 * the public API address; the liveness path stays open for the platform's checks (readiness runs
 * a query, so it is behind the secret too). Constant-time compare.
 *
 * Once the secret matched, the caller is the BFF, so its `x-wayfare-client-ip` — the student's
 * address as the web platform saw it — becomes `req.ip` for throttling, sessions and audit. That
 * replaces counting proxy hops, which differs per platform and is spoofable without the secret.
 */
export function gatewayGuard(secret: string) {
  const expected = Buffer.from(secret);
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/api/v1/health') return next();
    const given = req.header('x-wayfare-gateway');
    const got = Buffer.from(given ?? '');
    if (got.length === expected.length && timingSafeEqual(got, expected)) {
      const client = req.header(CLIENT_IP_HEADER)?.trim();
      if (client && isIP(client)) {
        // `ip` is a getter on Express's request prototype; an own property shadows it.
        Object.defineProperty(req, 'ip', { value: client, configurable: true });
      }
      return next();
    }
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Not found', requestId: req.requestId },
    });
  };
}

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
  // After the headers (so its 404 carries them), before the body parser (so nothing is parsed).
  if (env.API_GATEWAY_SECRET) app.use(gatewayGuard(env.API_GATEWAY_SECRET));
  app.enableShutdownHooks();
  return app;
}
