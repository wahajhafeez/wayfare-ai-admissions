import {
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { PgBoss } from 'pg-boss';
import type { Env } from '../config/env.js';
import type { JobQueue } from './job-queue.js';
import {
  JOB_QUEUE_POLICY,
  JOB_QUEUE_SETTINGS,
  JOBS,
  jobPayloadSchemas,
  type JobName,
  type JobPayload,
} from './jobs.js';
import { safeError } from '../common/http/safe-error.js';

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

  constructor(
    env: Env,
    private readonly role: QueueRole,
  ) {
    this.boss = new PgBoss({
      connectionString: env.DATABASE_URL,
      schema: 'pgboss',
      max: env.QUEUE_POOL_MAX,
      ...(env.DATABASE_SSL === 'require'
        ? { ssl: { rejectUnauthorized: false } }
        : {}),
      supervise: role === 'worker',
      schedule: role === 'worker',
    });
    this.boss.on('error', (error) =>
      this.logger.error({ error: safeError(error) }, 'pg-boss error'),
    );
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.boss.start();
    } catch (error) {
      // The most common local failure: Docker's Postgres isn't running. Say so plainly, then stop.
      this.logger.error(
        { error: safeError(error) },
        'Cannot reach Postgres for the job queue. Locally: run  pnpm run db:up  then  pnpm run doctor',
      );
      throw error;
    }
    for (const name of Object.values(JOBS)) {
      const wanted = {
        ...JOB_QUEUE_SETTINGS[name],
        policy: JOB_QUEUE_POLICY[name],
      };
      const existing = await this.boss.getQueue(name);
      if (!existing) {
        await this.boss.createQueue(name, wanted);
      } else if (existing.policy !== wanted.policy && this.role === 'worker') {
        // Only the worker does this (one process, so two boots can't race over the same queue).
        // A queue's policy can't be changed in place. Jobs still waiting in it are dropped; the
        // maintenance job and the 6-hourly scan put the work back.
        this.logger.warn(
          { queue: name, from: existing.policy, to: wanted.policy },
          'Recreating queue with a new policy',
        );
        await this.boss.deleteQueue(name);
        await this.boss.createQueue(name, wanted);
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
    const id = await this.boss.send(
      name,
      data,
      options.singletonKey ? { singletonKey: options.singletonKey } : {},
    );
    // null = the queue's policy refused it because a job with this key is already queued or
    // running. That job does the work; say so, so a "lost" request can be traced.
    if (id === null)
      this.logger.log(
        { queue: name, singletonKey: options.singletonKey },
        'Job not queued: one with the same key is already queued or running',
      );
  }
}
