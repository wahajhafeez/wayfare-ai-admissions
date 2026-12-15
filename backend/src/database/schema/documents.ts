import {
  CONFIDENCE_LEVELS,
  DOCUMENT_STATUSES,
  DOCUMENT_TYPES,
  type AllowedUploadType,
  type ExtractedField,
} from '@wayfare/shared';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { createdAt, id, updatedAt } from './columns.js';
import { educationRecords, profiles, testScores } from './profile.js';

export const documentType = pgEnum('document_type', DOCUMENT_TYPES);
export const documentStatus = pgEnum('document_status', DOCUMENT_STATUSES);

/** Metadata for a file in the private bucket. File bytes never touch the database. */
export const documents = pgTable(
  'documents',
  {
    id: id(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    type: documentType('type').notNull(),
    status: documentStatus('status').notNull().default('pending_upload'),
    educationRecordId: uuid('education_record_id').references(
      () => educationRecords.id,
      { onDelete: 'set null' },
    ),
    testScoreId: uuid('test_score_id').references(() => testScores.id, {
      onDelete: 'set null',
    }),
    /** Display name only (path stripped). Never used to build the storage key. */
    originalFileName: text('original_file_name').notNull(),
    contentType: text('content_type').$type<AllowedUploadType>().notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    /** Server-generated: documents/<profileId>/<documentId>. */
    storageKey: text('storage_key').notNull(),
    sha256: text('sha256'),
    rejectionReason: text('rejection_reason'),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }),
    /** When the student agreed to send this document to the AI reader (T4). Null = never analysed. */
    analysisConsentedAt: timestamp('analysis_consented_at', {
      withTimezone: true,
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** Soft delete keeps the audit trail; the stored object is removed immediately. */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('documents_profile_id_idx').on(t.profileId),
    index('documents_education_record_id_idx').on(t.educationRecordId),
    index('documents_test_score_id_idx').on(t.testScoreId),
    uniqueIndex('documents_storage_key_key').on(t.storageKey),
  ],
);

export type DocumentRow = typeof documents.$inferSelect;

/** Shared by AI extractions now and by sources later (T5/T6). */
export const confidence = pgEnum('confidence', CONFIDENCE_LEVELS);

/**
 * One row per analysis run of a document (T4). The newest row is the current reading; older rows
 * stay as history. Field values are proposals until the student confirms low-confidence ones.
 */
export const documentExtractions = pgTable(
  'document_extractions',
  {
    id: id(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    agentName: text('agent_name').notNull(),
    promptVersion: text('prompt_version').notNull(),
    model: text('model').notNull(),
    /** What the agent classified the document as ('other' when it isn't an analysable type). */
    detectedType: text('detected_type').notNull(),
    fields: jsonb('fields').$type<ExtractedField[]>().notNull(),
    overallConfidence: confidence('overall_confidence').notNull(),
    needsReview: boolean('needs_review').notNull(),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    latencyMs: integer('latency_ms'),
    reviewedByUserId: uuid('reviewed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('document_extractions_document_id_created_at_idx').on(
      t.documentId,
      t.createdAt,
    ),
    index('document_extractions_reviewed_by_user_id_idx').on(
      t.reviewedByUserId,
    ),
  ],
);

export type DocumentExtractionRow = typeof documentExtractions.$inferSelect;
