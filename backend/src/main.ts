import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { devOnlyProviders, ENV, loadEnvFile, type Env } from './config/env.js';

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
}
await bootstrap();
