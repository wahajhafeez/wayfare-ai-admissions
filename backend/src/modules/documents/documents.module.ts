import { Module } from '@nestjs/common';
import { AiModule } from '../../ai/ai.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { DocumentAnalysisService } from './document-analysis.service.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsRepository } from './documents.repository.js';
import { DocumentsService } from './documents.service.js';

@Module({
  imports: [ProfilesModule, AuditModule, AiModule],
  controllers: [DocumentsController],
  providers: [DocumentsService, DocumentAnalysisService, DocumentsRepository],
  exports: [DocumentsService, DocumentAnalysisService],
})
export class DocumentsModule {}
