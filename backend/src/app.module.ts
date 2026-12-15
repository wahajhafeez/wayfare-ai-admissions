import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { EnvModule } from './config/env.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { QueueModule } from './jobs/queue.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { DocumentsModule } from './modules/documents/documents.module.js';
import { MatchingModule } from './modules/matching/matching.module.js';
import { BillingModule } from './modules/billing/billing.module.js';
import { RoadmapModule } from './modules/roadmap/roadmap.module.js';
import { ProfilesModule } from './modules/profiles/profiles.module.js';
import { VerificationModule } from './modules/verification/verification.module.js';
import { StorageModule } from './storage/storage.module.js';

// Domain modules are added ticket by ticket — see docs/IMPLEMENTATION_PROGRESS.md.
@Module({
  imports: [
    EnvModule,
    DatabaseModule,
    StorageModule,
    // The API only enqueues; worker.ts runs the jobs.
    QueueModule.forRoot('api'),
    AuditModule,
    AuthModule,
    ProfilesModule,
    DocumentsModule,
    VerificationModule,
    CatalogModule,
    MatchingModule,
    BillingModule,
    RoadmapModule,
    HealthModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: HttpExceptionFilter }],
})
export class AppModule {}
