import { type DynamicModule, Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { JOB_QUEUE } from './job-queue.js';
import { PgBossJobQueue, type QueueRole } from './pg-boss-job-queue.js';

/** Provides JOB_QUEUE. `api` only sends jobs; `worker` also supervises and schedules. */
@Global()
@Module({})
export class QueueModule {
  static forRoot(role: QueueRole): DynamicModule {
    return {
      module: QueueModule,
      providers: [
        {
          provide: JOB_QUEUE,
          inject: [ENV],
          useFactory: (env: Env) => new PgBossJobQueue(env, role),
        },
      ],
      exports: [JOB_QUEUE],
    };
  }
}
