import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { ConflictsController } from './conflicts.controller.js';
import { ConflictsService } from './conflicts.service.js';
import { HttpPageFetcher, PAGE_FETCHER } from './page-fetcher.js';
import { SourceCheckService } from './source-check.service.js';
import { SourcesController } from './sources.controller.js';
import { SourcesRepository } from './sources.repository.js';
import { SourcesService } from './sources.service.js';
import { VerificationLogsService } from './verification-logs.service.js';
import { VerificationRepository } from './verification.repository.js';

/**
 * Verification domain: sources (T5), and since T6 the append-only verification_logs, fact
 * conflicts and automatic re-verification. Other modules use the exported services only.
 */
@Module({
  imports: [AuditModule],
  controllers: [SourcesController, ConflictsController],
  providers: [
    SourcesService,
    SourcesRepository,
    VerificationRepository,
    VerificationLogsService,
    ConflictsService,
    SourceCheckService,
    { provide: PAGE_FETCHER, useClass: HttpPageFetcher },
  ],
  exports: [
    SourcesService,
    VerificationLogsService,
    ConflictsService,
    SourceCheckService,
  ],
})
export class VerificationModule {}
