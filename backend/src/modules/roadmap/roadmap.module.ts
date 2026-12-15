import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { MatchingModule } from '../matching/matching.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { VerificationModule } from '../verification/verification.module.js';
import { AttestationService } from './attestation.service.js';
import {
  AttestationAdminController,
  RoadmapController,
} from './roadmap.controller.js';
import { RoadmapRepository } from './roadmap.repository.js';
import { RoadmapService } from './roadmap.service.js';

/** Roadmap + attestation rules engine (T8) and task board (T9). */
@Module({
  imports: [
    AuditModule,
    VerificationModule,
    CatalogModule,
    MatchingModule,
    ProfilesModule,
    BillingModule,
  ],
  controllers: [RoadmapController, AttestationAdminController],
  providers: [RoadmapService, AttestationService, RoadmapRepository],
})
export class RoadmapModule {}
