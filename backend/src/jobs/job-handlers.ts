import { Inject, Injectable, Logger } from '@nestjs/common';
import { AuthService } from '../modules/auth/auth.service.js';
import { CatalogService } from '../modules/catalog/catalog.service.js';
import { DocumentAnalysisService } from '../modules/documents/document-analysis.service.js';
import { DocumentsService } from '../modules/documents/documents.service.js';
import { SourceCheckService } from '../modules/verification/source-check.service.js';
import { JOB_QUEUE, type JobQueue } from './job-queue.js';
import type { JobContext, JobName, JobPayload } from './jobs.js';

type Handlers = {
  [N in JobName]: (
    payload: JobPayload<N>,
    context: JobContext,
  ) => Promise<void>;
};

/** Maps every job name to the domain service that does the work. Exhaustive by type. */
@Injectable()
export class JobHandlers {
  private readonly logger = new Logger(JobHandlers.name);
  readonly handlers: Handlers;

  constructor(
    analysis: DocumentAnalysisService,
    documents: DocumentsService,
    auth: AuthService,
    checks: SourceCheckService,
    catalog: CatalogService,
    @Inject(JOB_QUEUE) queue: JobQueue,
  ) {
    this.handlers = {
      'document.analyze': (payload, context) =>
        analysis.runAnalysis(payload.documentId, context),
      'maintenance.cleanup': async () => {
        // Cheap DB-only steps first; the storage sweep (bounded, see discardAbandonedUploads) last,
        // so a storage outage can never starve them.
        const stuck = await analysis.failStuckAnalyses();
        const sessions = await auth.purgeExpiredSessions();
        const lockouts = await auth.purgeStaleSignInFailures();
        const uploads = await documents.discardAbandonedUploads();
        this.logger.log(
          { sessions, lockouts, uploads, stuck },
          'Maintenance cleanup done',
        );
      },
      // Composed here so the verification and catalog modules don't depend on each other's jobs.
      'source.reverify': async (payload, context) => {
        const outcome = await checks.recheck(payload.sourceId, context);
        if (outcome.changed) {
          const programs = await catalog.flagSourceChanged(payload.sourceId);
          this.logger.log(
            { sourceId: payload.sourceId, programs },
            'Source changed; programs flagged',
          );
        }
      },
      'source.reverify-scan': async () => {
        const ids = await checks.dueSourceIds();
        for (const sourceId of ids) {
          await queue.enqueue(
            'source.reverify',
            { sourceId },
            { singletonKey: `source.reverify:${sourceId}` },
          );
        }
        this.logger.log({ queued: ids.length }, 'Re-verification scan done');
      },
    };
  }

  run<N extends JobName>(
    name: N,
    payload: JobPayload<N>,
    context: JobContext,
  ): Promise<void> {
    return (
      this.handlers[name] as (p: JobPayload<N>, c: JobContext) => Promise<void>
    )(payload, context);
  }
}
