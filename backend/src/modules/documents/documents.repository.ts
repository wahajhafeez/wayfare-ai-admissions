import { Inject, Injectable } from '@nestjs/common';
import type { CreateUploadData, DocumentStatus } from '@wayfare/shared';
import { and, count, desc, eq, isNull, lt, notInArray } from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import {
  documentExtractions,
  documents,
  type DocumentExtractionRow,
  type DocumentRow,
} from '../../database/schema/index.js';

type Tx = Pick<Database, 'insert' | 'update' | 'delete'>;

const HIDDEN: DocumentStatus[] = ['pending_upload', 'rejected'];

@Injectable()
export class DocumentsRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async insertPending(values: {
    id: string;
    profileId: string;
    storageKey: string;
    data: CreateUploadData;
  }): Promise<DocumentRow> {
    const { data } = values;
    const [row] = await this.db
      .insert(documents)
      .values({
        id: values.id,
        profileId: values.profileId,
        storageKey: values.storageKey,
        type: data.type,
        educationRecordId: data.educationRecordId ?? null,
        testScoreId: data.testScoreId ?? null,
        originalFileName: data.fileName,
        contentType: data.contentType,
        sizeBytes: data.sizeBytes,
      })
      .returning();
    if (!row) throw new Error('Insert into documents returned no row');
    return row;
  }

  /** Any non-deleted document of this profile, whatever its status. */
  async findOwned(
    profileId: string,
    id: string,
  ): Promise<DocumentRow | undefined> {
    const [row] = await this.db
      .select()
      .from(documents)
      .where(
        and(
          eq(documents.id, id),
          eq(documents.profileId, profileId),
          isNull(documents.deletedAt),
        ),
      )
      .limit(1);
    return row;
  }

  /** Documents the student sees: uploaded or further along, newest first. */
  listVisible(profileId: string): Promise<DocumentRow[]> {
    return this.db
      .select()
      .from(documents)
      .where(
        and(
          eq(documents.profileId, profileId),
          isNull(documents.deletedAt),
          notInArray(documents.status, HIDDEN),
        ),
      )
      .orderBy(desc(documents.createdAt));
  }

  /** Counts toward the per-student cap: everything not deleted or rejected. */
  async countActive(profileId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(documents)
      .where(
        and(
          eq(documents.profileId, profileId),
          isNull(documents.deletedAt),
          notInArray(documents.status, ['rejected']),
        ),
      );
    return row?.n ?? 0;
  }

  /** Uploads started but never completed before `olderThan`. */
  listStalePending(profileId: string, olderThan: Date): Promise<DocumentRow[]> {
    return this.db
      .select()
      .from(documents)
      .where(
        and(
          eq(documents.profileId, profileId),
          eq(documents.status, 'pending_upload'),
          isNull(documents.deletedAt),
          // updatedAt, not createdAt: claiming an upload for verification touches the row, so a
          // check that has just started is never swept from under itself.
          lt(documents.updatedAt, olderThan),
        ),
      );
  }

  /** Any non-deleted document, no owner scope. Only for background jobs acting on the system's behalf. */
  async findById(id: string): Promise<DocumentRow | undefined> {
    const [row] = await this.db
      .select()
      .from(documents)
      .where(and(eq(documents.id, id), isNull(documents.deletedAt)))
      .limit(1);
    return row;
  }

  /** Rejected uploads whose files may still be in the bucket (maintenance job), oldest first. */
  listStaleRejected(olderThan: Date, limit: number): Promise<DocumentRow[]> {
    return this.db
      .select()
      .from(documents)
      .where(
        and(
          eq(documents.status, 'rejected'),
          isNull(documents.deletedAt),
          lt(documents.updatedAt, olderThan),
        ),
      )
      .orderBy(documents.updatedAt)
      .limit(limit);
  }

  /** Abandoned uploads across all students (maintenance job), oldest first. */
  listAllStalePending(olderThan: Date, limit: number): Promise<DocumentRow[]> {
    return this.db
      .select()
      .from(documents)
      .where(
        and(
          eq(documents.status, 'pending_upload'),
          isNull(documents.deletedAt),
          // updatedAt, not createdAt: claiming an upload for verification touches the row, so a
          // check that has just started is never swept from under itself.
          lt(documents.updatedAt, olderThan),
        ),
      )
      .orderBy(documents.createdAt)
      .limit(limit);
  }

  /**
   * Atomically claims a pending upload for verification: one conditional UPDATE that only succeeds
   * if the row still looks exactly as the caller read it. A fresh claim moves the key from the
   * upload key to the verified copy's key; a take-over of a dead claim keeps the key and matches
   * on the old claim time. The returned row's `updatedAt` is the claim: every later write by the
   * claimant goes through `updateIfClaimed` with it.
   */
  async claimForVerification(
    id: string,
    seen: { storageKey: string; updatedAt?: Date },
    finalKey: string,
  ): Promise<DocumentRow | undefined> {
    const [row] = await this.db
      .update(documents)
      .set({ storageKey: finalKey, updatedAt: new Date() })
      .where(
        and(
          eq(documents.id, id),
          eq(documents.status, 'pending_upload'),
          eq(documents.storageKey, seen.storageKey),
          seen.updatedAt ? eq(documents.updatedAt, seen.updatedAt) : undefined,
        ),
      )
      .returning();
    return row;
  }

  /**
   * A write by the request that holds the verification claim. Returns nothing when the claim is
   * no longer this request's (someone took it over): the caller must then stop and touch nothing.
   */
  async updateIfClaimed(
    claim: Pick<DocumentRow, 'id' | 'storageKey' | 'updatedAt'>,
    values: Partial<
      Pick<
        DocumentRow,
        | 'status'
        | 'storageKey'
        | 'sha256'
        | 'uploadedAt'
        | 'contentType'
        | 'rejectionReason'
      >
    >,
  ): Promise<DocumentRow | undefined> {
    const [row] = await this.db
      .update(documents)
      .set(values)
      .where(
        and(
          eq(documents.id, claim.id),
          eq(documents.status, 'pending_upload'),
          eq(documents.storageKey, claim.storageKey),
          eq(documents.updatedAt, claim.updatedAt),
        ),
      )
      .returning();
    return row;
  }

  /** Marks documents left in `processing` since before `olderThan` as failed; returns them. */
  failStuckProcessing(olderThan: Date): Promise<DocumentRow[]> {
    return this.db
      .update(documents)
      .set({ status: 'failed', updatedAt: new Date() })
      .where(
        and(
          eq(documents.status, 'processing'),
          isNull(documents.deletedAt),
          lt(documents.updatedAt, olderThan),
        ),
      )
      .returning();
  }

  /** Bumps `updated_at` only (the sweep uses it to defer a row whose storage delete keeps failing). */
  async touch(id: string, at = new Date()): Promise<void> {
    await this.db
      .update(documents)
      .set({ updatedAt: at })
      .where(eq(documents.id, id));
  }

  async update(
    id: string,
    values: Partial<
      Pick<
        DocumentRow,
        | 'status'
        | 'storageKey'
        | 'sha256'
        | 'uploadedAt'
        | 'contentType'
        | 'rejectionReason'
        | 'deletedAt'
        | 'analysisConsentedAt'
      >
    >,
    tx: Tx = this.db,
  ): Promise<DocumentRow> {
    const [row] = await tx
      .update(documents)
      .set(values)
      .where(eq(documents.id, id))
      .returning();
    if (!row) throw new Error(`Document ${id} vanished during update`);
    return row;
  }

  /** Every reading of a document — removed with the document (the fields are the student's PII). */
  async deleteExtractionsFor(documentId: string, tx: Tx = this.db): Promise<number> {
    const rows = await tx
      .delete(documentExtractions)
      .where(eq(documentExtractions.documentId, documentId))
      .returning({ id: documentExtractions.id });
    return rows.length;
  }

  /**
   * The worker's final write: only while the row is still `processing` and not deleted, so a
   * delete that landed mid-run wins and no reading is attached to a deleted document. Returns the
   * row, or undefined when the update did not apply.
   */
  async finishAnalysis(
    id: string,
    status: 'extracted' | 'needs_review' | 'failed',
    tx: Tx = this.db,
  ): Promise<DocumentRow | undefined> {
    const [row] = await tx
      .update(documents)
      .set({ status })
      .where(
        and(
          eq(documents.id, id),
          eq(documents.status, 'processing'),
          isNull(documents.deletedAt),
        ),
      )
      .returning();
    return row;
  }

  /** The current (newest) reading of a document. */
  async latestExtraction(
    documentId: string,
  ): Promise<DocumentExtractionRow | undefined> {
    const [row] = await this.db
      .select()
      .from(documentExtractions)
      .where(eq(documentExtractions.documentId, documentId))
      .orderBy(desc(documentExtractions.createdAt))
      .limit(1);
    return row;
  }

  async insertExtraction(
    values: typeof documentExtractions.$inferInsert,
    tx: Tx = this.db,
  ): Promise<DocumentExtractionRow> {
    const [row] = await tx
      .insert(documentExtractions)
      .values(values)
      .returning();
    if (!row)
      throw new Error('Insert into document_extractions returned no row');
    return row;
  }

  async updateExtraction(
    id: string,
    values: Partial<
      Pick<
        DocumentExtractionRow,
        | 'fields'
        | 'needsReview'
        | 'overallConfidence'
        | 'reviewedAt'
        | 'reviewedByUserId'
      >
    >,
    tx: Tx = this.db,
  ): Promise<DocumentExtractionRow> {
    const [row] = await tx
      .update(documentExtractions)
      .set(values)
      .where(eq(documentExtractions.id, id))
      .returning();
    if (!row) throw new Error(`Extraction ${id} vanished during update`);
    return row;
  }

  /** Runs `work` in one transaction (extraction + document status change together). */
  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work(tx));
  }
}
