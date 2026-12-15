import { Module } from '@nestjs/common';
import { EnvModule } from './config/env.module.js';
import { DatabaseModule } from './database/database.module.js';
import { JobHandlers } from './jobs/job-handlers.js';
import { QueueModule } from './jobs/queue.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { DocumentsModule } from './modules/documents/documents.module.js';
import { VerificationModule } from './modules/verification/verification.module.js';
import { StorageModule } from './storage/storage.module.js';

/** The worker process: same modules as the API, no HTTP. */
@Module({
  imports: [
    EnvModule,
    DatabaseModule,
    StorageModule,
    QueueModule.forRoot('worker'),
    AuditModule,
    AuthModule,
    DocumentsModule,
    VerificationModule,
    CatalogModule,
  ],
  providers: [JobHandlers],
})
export class WorkerModule {}
