import { Logger, type INestApplicationContext } from '@nestjs/common';
import { JobHandlers } from './job-handlers.js';
import { JOB_QUEUE } from './job-queue.js';
import { JOB_SCHEDULES, JOBS, jobPayloadSchemas, type JobName } from './jobs.js';
import { PgBossJobQueue } from './pg-boss-job-queue.js';

/**
 * Registers every job handler and schedule on the context's pg-boss queue. Called by worker.ts
 * (its own process) and by main.ts when WORKER_IN_PROCESS is set (one free-tier service).
 */
export async function startWorker(
  app: INestApplicationContext,
  logger = new Logger('Worker'),
): Promise<void> {
  const queue = app.get(JOB_QUEUE);
  if (!(queue instanceof PgBossJobQueue))
    throw new Error('Worker needs the pg-boss queue');
  const handlers = app.get(JobHandlers);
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
