import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { devOnlyProviders, ENV, loadEnvFile, type Env } from './config/env.js';
import { startWorker } from './jobs/start-worker.js';
import { WorkerModule } from './worker.module.js';

/**
 * Background worker (ARCHITECTURE §3): runs pg-boss jobs with the same Nest modules as the API.
 * Start with `pnpm run dev:worker` (repo root). Its own process in production, unless the API runs
 * with WORKER_IN_PROCESS=true (then main.ts calls startWorker itself and this file is not used).
 */
async function bootstrap() {
  loadEnvFile();
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  const logger = new Logger('Worker');
  const env = app.get<Env>(ENV);
  const devOnly = devOnlyProviders(env);
  if (devOnly.length > 0)
    logger.warn(
      `NODE_ENV=${env.NODE_ENV}: development-only providers are ON: ${devOnly.join('; ')}. Never run a real deployment like this.`,
    );
  await startWorker(app, logger);
}
await bootstrap();
