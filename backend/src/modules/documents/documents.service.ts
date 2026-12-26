import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  ERROR_CODES,
  MAX_DOCUMENTS,
  type CreateUploadData,
  type CreateUploadResponse,
  type DocumentDto,
  type DownloadUrlResponse,
} from '@wayfare/shared';
import { v7 as uuidv7 } from 'uuid';
import { AppException } from '../../common/http/app.exception.js';
import type { RequestMeta } from '../../common/http/request-meta.js';
import type { DocumentRow } from '../../database/schema/index.js';
import {
  OBJECT_STORAGE,
  type ObjectStorage,
} from '../../storage/object-storage.js';
import {
  MALWARE_SCANNER,
  type MalwareScanner,
} from '../../storage/malware-scanner.js';
import { sniffContentType } from '../../storage/sniff.js';
import { AuditService } from '../audit/audit.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { toDocument } from './documents.mapper.js';
import { documentObjectKeys, VERIFIED_SUFFIX } from './storage-keys.js';
import { DocumentsRepository } from './documents.repository.js';
import { safeError } from '../../common/http/safe-error.js';

const UPLOAD_URL_TTL_SECONDS = 10 * 60;
const DOWNLOAD_URL_TTL_SECONDS = 5 * 60;
const STALE_PENDING_MS = 60 * 60 * 1000;
/** The sweep stops after this long so `maintenance.cleanup` always ends before its 600 s expiry. */
const SWEEP_BUDGET_MS = 5 * 60_000;
/** …or when storage looks down (this many failures in a row), instead of grinding through 400 rows. */
const SWEEP_MAX_CONSECUTIVE_FAILURES = 10;

export interface SweepLimits {
  budgetMs?: number;
  maxConsecutiveFailures?: number;
  /** Injected in tests. */
  clock?: () => number;
}
/**
 * A claim older than this was left behind by a crashed request and may be taken over. Longer than
 * the storage client's worst case for copy + read (3 attempts x 30 s each). A slow request that is
 * still alive after it is fenced off by the take-over, so this is about waiting time, not safety.
 */
const STALE_CLAIM_MS = 5 * 60 * 1000;

const notFound = (what = 'Document') =>
  new AppException(
    HttpStatus.NOT_FOUND,
    ERROR_CODES.NOT_FOUND,
    `${what} not found`,
  );

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly repo: DocumentsRepository,
    private readonly profiles: ProfilesService,
    private readonly audit: AuditService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(MALWARE_SCANNER) private readonly scanner: MalwareScanner,
  ) {}

  async createUpload(
    userId: string,
    data: CreateUploadData,
    meta: RequestMeta,
  ): Promise<CreateUploadResponse> {
    const profileId = await this.profiles.ensureProfileId(userId);
    await this.discardStalePending(profileId);

    if ((await this.repo.countActive(profileId)) >= MAX_DOCUMENTS) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ERROR_CODES.LIMIT_REACHED,
        `You can keep up to ${MAX_DOCUMENTS} documents`,
      );
    }
    if (
      data.educationRecordId &&
      !(await this.profiles.ownsEducationRecord(
        profileId,
        data.educationRecordId,
      ))
    ) {
      throw notFound('Qualification');
    }
    if (
      data.testScoreId &&
      !(await this.profiles.ownsTestScore(profileId, data.testScoreId))
    ) {
      throw notFound('Test');
    }

    const id = uuidv7();
    const row = await this.repo.insertPending({
      id,
      profileId,
      storageKey: `documents/${profileId}/${id}`,
      data,
    });
    const upload = await this.storage.presignPut(row.storageKey, {
      contentType: data.contentType,
      contentLength: data.sizeBytes,
      expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
    });
    await this.audit.record({
      action: 'document.upload_started',
      actorUserId: userId,
      entityType: 'document',
      entityId: id,
      metadata: { type: data.type },
      ip: meta.ip,
      requestId: meta.requestId,
    });
    return {
      document: toDocument(row),
      upload: {
        url: upload.url,
        method: 'PUT',
        headers: upload.headers,
        expiresAt: upload.expiresAt.toISOString(),
      },
    };
  }

  /**
   * Called after the browser's PUT. Verifies the stored object instead of trusting the client:
   * it exists, has the declared size, its magic bytes are an allowed type and it passes the
   * safety scan.
   *
   * The signed upload link stays valid for a few minutes after this call, so the object under
   * the upload key could still be replaced. Everything is therefore checked on a server-side
   * copy under a key no link was ever signed for, and only that copy is kept. The row is claimed
   * first (its key moves to the copy's key in one UPDATE), so two calls can't verify at once and
   * every clean-up path knows about the copy from the moment it can exist.
   */
  async completeUpload(
    userId: string,
    id: string,
    meta: RequestMeta,
  ): Promise<DocumentDto> {
    const doc = await this.findOwnedOrThrow(userId, id);
    if (doc.status !== 'pending_upload') {
      if (doc.status === 'rejected') {
        // The row is marked rejected before its objects are deleted, so a storage error at that
        // moment could leave the file behind. Every later call cleans up again (best effort).
        await this.deleteObjects(doc).catch((error: unknown) =>
          this.logger.warn(
            { documentId: doc.id, error: safeError(error) },
            'Could not delete a rejected upload; the maintenance job will retry',
          ),
        );
        throw this.unsupported(doc.rejectionReason ?? 'This file was rejected');
      }
      return toDocument(doc); // idempotent
    }
    const stillChecking = new AppException(
      HttpStatus.CONFLICT,
      ERROR_CODES.UPLOAD_INCOMPLETE,
      'This file is still being checked. Try again in a moment.',
    );
    // A claim left by a request that died (crash, lost DB write) may be taken over once it is old
    // enough that no live request can still hold it. The take-over is the same single conditional
    // UPDATE as a fresh claim, so two take-overs can't both win, and it changes the claim time,
    // which fences the old claimant off: its later writes match nothing and it stops.
    const takingOver = doc.storageKey.endsWith(VERIFIED_SUFFIX);
    if (takingOver && Date.now() - doc.updatedAt.getTime() < STALE_CLAIM_MS)
      throw stillChecking;
    const [uploadKey, finalKey] = documentObjectKeys(doc.storageKey);

    const size = await this.storage.size(uploadKey);
    if (size === null) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ERROR_CODES.UPLOAD_INCOMPLETE,
        "We haven't received the file yet",
      );
    }
    // A wrong size is rejected below without reading the object, but only after the claim, so the
    // rejection is one conditional write like every other outcome.
    const claim = await this.repo.claimForVerification(
      doc.id,
      takingOver
        ? { storageKey: doc.storageKey, updatedAt: doc.updatedAt }
        : { storageKey: uploadKey },
      finalKey,
    );
    if (!claim) throw stillChecking; // another request holds the claim

    let bytes: Uint8Array | null = null;
    let actualType: ReturnType<typeof sniffContentType> = null;
    let clean = false;
    try {
      if (size === doc.sizeBytes) {
        await this.storage.copy(uploadKey, finalKey);
        bytes = await this.storage.read(finalKey);
        actualType = sniffContentType(bytes);
        // Scanned here, not only before AI reading: every stored file can be downloaded again.
        clean = actualType !== null && (await this.scanner.scan(bytes)).clean;
      }
    } catch (error) {
      // Storage or scanner trouble: release the claim so a retry can work. The copy is dropped
      // only if the claim was still ours (otherwise it now belongs to whoever took over).
      if (await this.repo.updateIfClaimed(claim, { storageKey: uploadKey }))
        await this.storage.delete(finalKey).catch(() => undefined);
      throw error;
    }

    const reason =
      bytes === null || bytes.byteLength !== doc.sizeBytes
        ? 'The uploaded file does not match what was declared'
        : !actualType
          ? 'Only PDF, JPG and PNG files are accepted'
          : !clean
            ? 'This file failed the safety check'
            : null;
    if (reason || !actualType || !bytes) {
      const why = reason ?? 'Only PDF, JPG and PNG files are accepted';
      const rejected = await this.repo.updateIfClaimed(claim, {
        status: 'rejected',
        rejectionReason: why,
      });
      if (!rejected) throw stillChecking; // lost the claim: touch nothing
      // Audit first, so a storage error can't skip the record of the rejection.
      await this.audit.record({
        action: 'document.rejected',
        actorUserId: userId,
        entityType: 'document',
        entityId: doc.id,
        metadata: { reason: why },
        ip: meta.ip,
        requestId: meta.requestId,
      });
      // If the file can't be removed right now, the student still gets the real answer; a later
      // call and the maintenance job (discardAbandonedUploads) remove what is left.
      await this.deleteObjects(claim).catch((error: unknown) =>
        this.logger.warn(
          { documentId: doc.id, error: safeError(error) },
          'Could not delete a rejected upload; the maintenance job will retry',
        ),
      );
      throw this.unsupported(why);
    }

    const updated = await this.repo.updateIfClaimed(claim, {
      status: 'uploaded',
      contentType: actualType, // trust the bytes, not the browser's label
      sha256: createHash('sha256').update(bytes).digest('hex'),
      uploadedAt: new Date(),
    });
    // Lost the claim while checking (this request was slow and another took over): the copy now
    // belongs to that request, so nothing is marked and nothing is deleted here.
    if (!updated) throw stillChecking;
    // Only the verified copy is kept.
    await this.storage.delete(uploadKey).catch((error: unknown) => {
      this.logger.warn(
        { documentId: doc.id, error: safeError(error) },
        'Could not delete the upload key after verification',
      );
    });
    await this.audit.record({
      action: 'document.uploaded',
      actorUserId: userId,
      entityType: 'document',
      entityId: doc.id,
      metadata: {
        type: doc.type,
        sizeBytes: bytes.byteLength,
        contentType: actualType,
      },
      ip: meta.ip,
      requestId: meta.requestId,
    });
    return toDocument(updated);
  }

  /** Removes everything stored for a document (upload key and verified copy). */
  private async deleteObjects(doc: Pick<DocumentRow, 'storageKey'>) {
    // Both keys are always attempted: a failure on one must not leave the other behind.
    const results = await Promise.allSettled(
      documentObjectKeys(doc.storageKey).map((key) => this.storage.delete(key)),
    );
    const failed = results.find((r) => r.status === 'rejected');
    if (failed)
      throw new Error(`Could not delete stored file: ${String(failed.reason)}`);
  }

  async list(userId: string): Promise<DocumentDto[]> {
    const profileId = await this.profiles.findProfileId(userId);
    return profileId
      ? (await this.repo.listVisible(profileId)).map(toDocument)
      : [];
  }

  async get(userId: string, id: string): Promise<DocumentDto> {
    return toDocument(await this.findOwnedOrThrow(userId, id));
  }

  async downloadUrl(
    userId: string,
    id: string,
    meta: RequestMeta,
  ): Promise<DownloadUrlResponse> {
    const doc = await this.findOwnedOrThrow(userId, id);
    if (doc.status === 'pending_upload' || doc.status === 'rejected')
      throw notFound();
    const { url, expiresAt } = await this.storage.presignGet(doc.storageKey, {
      contentType: doc.contentType,
      downloadName: doc.originalFileName,
      expiresInSeconds: DOWNLOAD_URL_TTL_SECONDS,
    });
    await this.audit.record({
      action: 'document.downloaded',
      actorUserId: userId,
      entityType: 'document',
      entityId: doc.id,
      ip: meta.ip,
      requestId: meta.requestId,
    });
    return { url, expiresAt: expiresAt.toISOString() };
  }

  /**
   * Removes the stored file and every reading of it now; keeps the row (soft-deleted) for the audit
   * trail. The readings hold the student's extracted personal data, so they do not outlive the file.
   */
  async delete(userId: string, id: string, meta: RequestMeta): Promise<void> {
    const doc = await this.findOwnedOrThrow(userId, id);
    await this.deleteObjects(doc);
    await this.repo.transaction(async (tx) => {
      await this.repo.update(doc.id, { deletedAt: new Date() }, tx);
      await this.repo.deleteExtractionsFor(doc.id, tx);
    });
    await this.audit.record({
      action: 'document.deleted',
      actorUserId: userId,
      entityType: 'document',
      entityId: doc.id,
      metadata: { type: doc.type },
      ip: meta.ip,
      requestId: meta.requestId,
    });
  }

  private async findOwnedOrThrow(
    userId: string,
    id: string,
  ): Promise<DocumentRow> {
    const profileId = await this.profiles.findProfileId(userId);
    const doc = profileId && (await this.repo.findOwned(profileId, id));
    if (!doc) throw notFound();
    return doc;
  }

  private unsupported(reason: string) {
    return new AppException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      ERROR_CODES.UNSUPPORTED_FILE,
      reason,
    );
  }

  /**
   * Maintenance job: abandoned uploads of every student, in batches; returns how many were removed.
   * Bounded in time and in consecutive failures so that a storage outage never makes the job outlive
   * its queue expiry and overlap the next run. A row whose delete failed is touched, so it leaves the
   * "older than the cutoff" window for one more period and the rows behind it get their turn: a few
   * permanently failing keys can never block the sweep for everyone else.
   */
  async discardAbandonedUploads(
    now = new Date(),
    batchSize = 200,
    limits: SweepLimits = {},
  ): Promise<number> {
    const budgetMs = limits.budgetMs ?? SWEEP_BUDGET_MS;
    const maxConsecutiveFailures =
      limits.maxConsecutiveFailures ?? SWEEP_MAX_CONSECUTIVE_FAILURES;
    const clock = limits.clock ?? Date.now;
    const startedAt = clock();
    const cutoff = new Date(now.getTime() - STALE_PENDING_MS);
    // Rejected uploads too: their file is deleted when they are rejected, but if storage failed at
    // that moment (or the still-valid upload link was used again) a file can be left behind, and
    // nobody may ever call `complete` for that row again. The cutoff is longer than the link's life.
    const stale = [
      ...(await this.repo.listAllStalePending(cutoff, batchSize)),
      ...(await this.repo.listStaleRejected(cutoff, batchSize)),
    ];
    let removed = 0;
    let failures = 0;
    let failedInARow = 0;
    let index = 0;
    for (; index < stale.length; index += 1) {
      if (clock() - startedAt >= budgetMs) break;
      if (failedInARow >= maxConsecutiveFailures) break;
      const doc = stale[index] as (typeof stale)[number];
      try {
        await this.deleteObjects(doc);
        await this.repo.update(doc.id, { deletedAt: now });
        removed += 1;
        failedInARow = 0;
      } catch (error) {
        failures += 1;
        failedInARow += 1;
        this.logger.warn(
          { documentId: doc.id, error: safeError(error) },
          'Failed to discard abandoned upload',
        );
        // Push it to the back of the queue; best effort (if this fails too, the next run sees it).
        await this.repo.touch(doc.id).catch(() => undefined);
      }
    }
    if (index < stale.length)
      this.logger.warn(
        {
          removed,
          failures,
          left: stale.length - index,
          reason:
            failedInARow >= maxConsecutiveFailures
              ? 'consecutive_failures'
              : 'time_budget',
        },
        'Abandoned-upload sweep stopped early; the rest waits for the next run',
      );
    return removed;
  }

  /** Abandoned uploads (tab closed mid-upload) are cleaned up before starting a new one. */
  private async discardStalePending(profileId: string): Promise<void> {
    const stale = await this.repo.listStalePending(
      profileId,
      new Date(Date.now() - STALE_PENDING_MS),
    );
    for (const doc of stale) {
      try {
        await this.deleteObjects(doc);
        await this.repo.update(doc.id, { deletedAt: new Date() });
      } catch (error) {
        this.logger.warn(
          { documentId: doc.id, error: safeError(error) },
          'Failed to discard stale upload',
        );
      }
    }
  }
}
