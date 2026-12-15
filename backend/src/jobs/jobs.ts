import { z } from 'zod';

/** Every background job. Names are pg-boss queue names (letters, digits, . _ - /). */
export const JOBS = {
  documentAnalyze: 'document.analyze',
  maintenanceCleanup: 'maintenance.cleanup',
  sourceReverify: 'source.reverify',
  sourceReverifyScan: 'source.reverify-scan',
} as const;
export type JobName = (typeof JOBS)[keyof typeof JOBS];

/** Payloads are validated when enqueued and again when a worker picks them up (ADR-004). */
export const jobPayloadSchemas = {
  'document.analyze': z.object({ documentId: z.uuid() }),
  'maintenance.cleanup': z.object({}),
  'source.reverify': z.object({ sourceId: z.uuid() }),
  'source.reverify-scan': z.object({}),
} as const satisfies Record<JobName, z.ZodType>;
export type JobPayload<N extends JobName> = z.output<
  (typeof jobPayloadSchemas)[N]
>;

/**
 * `exclusive`: at most one queued or active job per `singletonKey`, which is what JobQueue.enqueue
 * promises. With pg-boss's default `standard` policy a singletonKey alone does not dedupe, so the
 * same document or source could be processed twice.
 */
export const JOB_QUEUE_POLICY: Record<JobName, 'standard' | 'exclusive'> = {
  'document.analyze': 'exclusive',
  'maintenance.cleanup': 'standard',
  'source.reverify': 'exclusive',
  'source.reverify-scan': 'standard',
};

export interface JobQueueSettings {
  retryLimit: number;
  retryDelay: number;
  retryBackoff: boolean;
  expireInSeconds: number;
}

/**
 * Retries cover transient failures only (LLM timeouts, rate limits, storage blips). Handlers mark
 * permanent failures themselves and return without throwing, so those are never retried.
 */
export const JOB_QUEUE_SETTINGS: Record<JobName, JobQueueSettings> = {
  'document.analyze': {
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    expireInSeconds: 300,
  },
  'maintenance.cleanup': {
    retryLimit: 1,
    retryDelay: 60,
    retryBackoff: false,
    expireInSeconds: 600,
  },
  // Page fetches: retried for timeouts, 429 and 5xx (TransientCheckError), then recorded as failed.
  'source.reverify': {
    retryLimit: 2,
    retryDelay: 300,
    retryBackoff: true,
    expireInSeconds: 120,
  },
  'source.reverify-scan': {
    retryLimit: 1,
    retryDelay: 300,
    retryBackoff: false,
    expireInSeconds: 300,
  },
};

/** Cron schedules (UTC), registered by the worker. */
export const JOB_SCHEDULES: Partial<Record<JobName, string>> = {
  'maintenance.cleanup': '*/15 * * * *',
  // Every 6 hours: enqueue a check for each active source due within REVERIFY_LOOKAHEAD_DAYS.
  'source.reverify-scan': '17 */6 * * *',
};

export interface JobContext {
  /** 0 on the first try. */
  retryCount: number;
  /** True when a failure now will not be retried — the handler must leave records in a final state. */
  isLastAttempt: boolean;
}

export interface JobHandler<N extends JobName> {
  handle(payload: JobPayload<N>, context: JobContext): Promise<void>;
}
