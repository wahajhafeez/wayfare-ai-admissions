import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { devOnlyProviders, ENV, loadEnvFile, type Env } from './config/env.js';
import { startWorker } from './jobs/start-worker.js';

async function bootstrap() {
  loadEnvFile();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const env = app.get<Env>(ENV);
  configureApp(app, env);
  const devOnly = devOnlyProviders(env);
  if (devOnly.length > 0)
    new Logger('Bootstrap').warn(
      `NODE_ENV=${env.NODE_ENV}: development-only providers are ON: ${devOnly.join('; ')}. Never run a real deployment like this.`,
    );
  await app.listen(env.PORT);
  // One free-tier service: the API process also runs the jobs (queue role switched in QueueModule).
  if (env.WORKER_IN_PROCESS) await startWorker(app);
}
await bootstrap();
