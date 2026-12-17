import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { devOnlyProviders, ENV, loadEnvFile, type Env } from './config/env.js';
import { JobHandlers } from './jobs/job-handlers.js';
import { JOB_QUEUE } from './jobs/job-queue.js';
import {
  JOB_SCHEDULES,
  JOBS,
  jobPayloadSchemas,
  type JobName,
} from './jobs/jobs.js';
import { PgBossJobQueue } from './jobs/pg-boss-job-queue.js';
import { WorkerModule } from './worker.module.js';

/**
 * Background worker (ARCHITECTURE §3): runs pg-boss jobs with the same Nest modules as the API.
 * Start with `pnpm run dev:worker` (repo root). Runs as its own process in production.
 */
async function bootstrap() {
  loadEnvFile();
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  const logger = new Logger('Worker');
  const queue = app.get(JOB_QUEUE);
  if (!(queue instanceof PgBossJobQueue))
    throw new Error('Worker needs the pg-boss queue');
  const handlers = app.get(JobHandlers);
  const env = app.get<Env>(ENV);
  const devOnly = devOnlyProviders(env);
  if (devOnly.length > 0)
    logger.warn(
      `NODE_ENV=${env.NODE_ENV}: development-only providers are ON: ${devOnly.join('; ')}. Never run a real deployment like this.`,
    );

  for (const name of Object.values(JOBS) as JobName[]) {
    await queue.boss.work(
      name,
      { batchSize: 1, includeMetadata: true },
      async (jobs) => {
        for (const job of jobs) {
          const payload = jobPayloadSchemas[name].parse(job.data);
          await handlers.run(name, payload, {
            retryCount: job.retryCount,
            isLastAttempt: job.retryCount >= job.retryLimit,
          });
        }
      },
    );
  }
  for (const [name, cron] of Object.entries(JOB_SCHEDULES)) {
    await queue.boss.schedule(name, cron, {});
  }
  logger.log(`Worker started: ${Object.values(JOBS).join(', ')}`);
}
await bootstrap();
