import {
  ANALYZABLE_DOCUMENT_TYPES,
  type DocumentDto,
  type ExtractionDto,
} from '@wayfare/shared';
import type {
  DocumentExtractionRow,
  DocumentRow,
} from '../../database/schema/index.js';

export function toDocument(row: DocumentRow): DocumentDto {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    educationRecordId: row.educationRecordId,
    testScoreId: row.testScoreId,
    fileName: row.originalFileName,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    rejectionReason: row.rejectionReason,
    uploadedAt: row.uploadedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

type DetectedType = ExtractionDto['detectedType'];
const asDetectedType = (value: string): DetectedType =>
  (ANALYZABLE_DOCUMENT_TYPES as readonly string[]).includes(value)
    ? (value as DetectedType)
    : 'other';

export function toExtraction(
  row: DocumentExtractionRow,
  document: Pick<DocumentRow, 'type'>,
): ExtractionDto {
  return {
    id: row.id,
    documentId: row.documentId,
    detectedType: asDetectedType(row.detectedType),
    typeMatches: row.detectedType === document.type,
    fields: row.fields,
    overallConfidence: row.overallConfidence,
    needsReview: row.needsReview,
    model: row.model,
    promptVersion: row.promptVersion,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
