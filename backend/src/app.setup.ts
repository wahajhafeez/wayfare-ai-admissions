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
  app.enableShutdownHooks();
  return app;
}
