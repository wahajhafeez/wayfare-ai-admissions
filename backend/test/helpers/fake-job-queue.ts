import type { JobQueue } from '../../src/jobs/job-queue.js';
import {
  jobPayloadSchemas,
  type JobName,
  type JobPayload,
} from '../../src/jobs/jobs.js';

/** In-memory JobQueue: records what was enqueued. Tests run the handler themselves. */
export class FakeJobQueue implements JobQueue {
  readonly jobs: { name: JobName; payload: unknown; singletonKey?: string }[] =
    [];

  async enqueue<N extends JobName>(
    name: N,
    payload: JobPayload<N>,
    options: { singletonKey?: string } = {},
  ) {
    this.jobs.push({
      name,
      payload: jobPayloadSchemas[name].parse(payload),
      singletonKey: options.singletonKey,
    });
  }

  take(name: JobName) {
    const taken = this.jobs.filter((j) => j.name === name);
    this.jobs.splice(
      0,
      this.jobs.length,
      ...this.jobs.filter((j) => j.name !== name),
    );
    return taken;
  }
}
