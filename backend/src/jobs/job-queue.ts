import type { JobName, JobPayload } from './jobs.js';

export const JOB_QUEUE = Symbol('JOB_QUEUE');

/** Port for enqueueing background work. pg-boss in dev/prod; an in-memory fake in tests. */
export interface JobQueue {
  enqueue<N extends JobName>(
    name: N,
    payload: JobPayload<N>,
    options?: {
      /** Only one queued/active job per key (e.g. one analysis per document at a time). */
      singletonKey?: string;
    },
  ): Promise<void>;
}
