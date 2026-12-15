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
import { DocumentsRepository } from './documents.repository.js';

const UPLOAD_URL_TTL_SECONDS = 10 * 60;
const DOWNLOAD_URL_TTL_SECONDS = 5 * 60;
const STALE_PENDING_MS = 60 * 60 * 1000;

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
   * copy under a key no link was ever signed for, and only that copy is kept.
   */
  async completeUpload(
    userId: string,
    id: string,
    meta: RequestMeta,
  ): Promise<DocumentDto> {
    const doc = await this.findOwnedOrThrow(userId, id);
    if (doc.status !== 'pending_upload') {
      if (doc.status === 'rejected')
        throw this.unsupported(doc.rejectionReason ?? 'This file was rejected');
      return toDocument(doc); // idempotent
    }

    if ((await this.storage.size(doc.storageKey)) === null) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ERROR_CODES.UPLOAD_INCOMPLETE,
        "We haven't received the file yet",
      );
    }
    const uploadKey = doc.storageKey;
    const finalKey = `${uploadKey}.verified`;
    await this.storage.copy(uploadKey, finalKey);
    await this.storage.delete(uploadKey);
    const rejectCopy = (reason: string) =>
      this.reject({ ...doc, storageKey: finalKey }, userId, meta, reason);

    const bytes = await this.storage.read(finalKey);
    if (bytes.byteLength !== doc.sizeBytes)
      return rejectCopy('The uploaded file does not match what was declared');

    const actualType = sniffContentType(bytes);
    if (!actualType)
      return rejectCopy('Only PDF, JPG and PNG files are accepted');

    // Scanned here, not only before AI reading: every stored file can be downloaded again.
    if (!(await this.scanner.scan(bytes)).clean)
      return rejectCopy('This file failed the safety check');

    const updated = await this.repo.update(doc.id, {
      status: 'uploaded',
      storageKey: finalKey,
      contentType: actualType, // trust the bytes, not the browser's label
      sha256: createHash('sha256').update(bytes).digest('hex'),
      uploadedAt: new Date(),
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

  /** Removes the stored file now; keeps the row (soft-deleted) for the audit trail. */
  async delete(userId: string, id: string, meta: RequestMeta): Promise<void> {
    const doc = await this.findOwnedOrThrow(userId, id);
    await this.storage.delete(doc.storageKey);
    await this.repo.update(doc.id, { deletedAt: new Date() });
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

  private async reject(
    doc: DocumentRow,
    userId: string,
    meta: RequestMeta,
    reason: string,
  ): Promise<never> {
    await this.storage.delete(doc.storageKey);
    await this.repo.update(doc.id, {
      status: 'rejected',
      rejectionReason: reason,
    });
    await this.audit.record({
      action: 'document.rejected',
      actorUserId: userId,
      entityType: 'document',
      entityId: doc.id,
      metadata: { reason },
      ip: meta.ip,
      requestId: meta.requestId,
    });
    throw this.unsupported(reason);
  }

  private unsupported(reason: string) {
    return new AppException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      ERROR_CODES.UNSUPPORTED_FILE,
      reason,
    );
  }

  /** Maintenance job: abandoned uploads of every student, in batches. Returns how many were removed. */
  async discardAbandonedUploads(
    now = new Date(),
    batchSize = 200,
  ): Promise<number> {
    const stale = await this.repo.listAllStalePending(
      new Date(now.getTime() - STALE_PENDING_MS),
      batchSize,
    );
    let removed = 0;
    for (const doc of stale) {
      try {
        await this.storage.delete(doc.storageKey);
        await this.repo.update(doc.id, { deletedAt: now });
        removed += 1;
      } catch (error) {
        this.logger.warn(
          { documentId: doc.id, error: String(error) },
          'Failed to discard abandoned upload',
        );
      }
    }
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
        await this.storage.delete(doc.storageKey);
        await this.repo.update(doc.id, { deletedAt: new Date() });
      } catch (error) {
        this.logger.warn(
          { documentId: doc.id, error: String(error) },
          'Failed to discard stale upload',
        );
      }
    }
  }
}
