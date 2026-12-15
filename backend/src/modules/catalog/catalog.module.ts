import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { VerificationModule } from '../verification/verification.module.js';
import { CatalogRepository } from './catalog.repository.js';
import { CatalogService } from './catalog.service.js';
import { PortalsController } from './portals.controller.js';
import { ProgramsController } from './programs.controller.js';
import { UniversitiesController } from './universities.controller.js';
import { VerificationQueueController } from './verification-queue.controller.js';

/** Catalog domain (T5). Cites sources only through VerificationModule's SourcesService. */
@Module({
  imports: [AuditModule, VerificationModule],
  controllers: [
    PortalsController,
    UniversitiesController,
    ProgramsController,
    VerificationQueueController,
  ],
  providers: [CatalogService, CatalogRepository],
  exports: [CatalogService],
})
export class CatalogModule {}
