import {
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { PgBoss } from 'pg-boss';
import type { Env } from '../config/env.js';
import type { JobQueue } from './job-queue.js';
import {
  JOB_QUEUE_SETTINGS,
  JOBS,
  jobPayloadSchemas,
  type JobName,
  type JobPayload,
} from './jobs.js';

export type QueueRole = 'api' | 'worker';

/**
 * pg-boss on the app's own Postgres (ADR-002): no Redis. The API only enqueues; the worker process
 * also runs maintenance, cron scheduling and the handlers (see worker.ts).
 */
export class PgBossJobQueue
  implements JobQueue, OnModuleInit, OnApplicationShutdown
{
  readonly boss: PgBoss;
  private readonly logger = new Logger(PgBossJobQueue.name);

  constructor(env: Env, role: QueueRole) {
    this.boss = new PgBoss({
      connectionString: env.DATABASE_URL,
      schema: 'pgboss',
      supervise: role === 'worker',
      schedule: role === 'worker',
    });
    this.boss.on('error', (error) =>
      this.logger.error({ error: String(error) }, 'pg-boss error'),
    );
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.boss.start();
    } catch (error) {
      // The most common local failure: Docker's Postgres isn't running. Say so plainly, then stop.
      this.logger.error(
        { error: String(error) },
        'Cannot reach Postgres for the job queue. Locally: run  pnpm run db:up  then  pnpm run doctor',
      );
      throw error;
    }
    for (const name of Object.values(JOBS)) {
      if (!(await this.boss.getQueue(name))) {
        await this.boss.createQueue(name, JOB_QUEUE_SETTINGS[name]);
      }
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.boss.stop({ graceful: true, timeout: 20_000 });
  }

  async enqueue<N extends JobName>(
    name: N,
    payload: JobPayload<N>,
    options: { singletonKey?: string } = {},
  ): Promise<void> {
    const data = jobPayloadSchemas[name].parse(payload);
    await this.boss.send(
      name,
      data,
      options.singletonKey ? { singletonKey: options.singletonKey } : {},
    );
  }
}
