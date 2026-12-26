import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  ERROR_CODES,
  MAX_ANALYSES_PER_DAY,
  changeWasWritten,
  educationRecordInputSchema,
  isAnalyzable,
  mergeEducationChanges,
  mergeTestScoreChanges,
  missingFromGroups,
  proposeProfileChanges,
  testScoreInputSchema,
  type ApplyExtractionRequest,
  type ApplyExtractionResponse,
  type DocumentDto,
  type DocumentStatus,
  type ExtractedField,
  type ExtractionDto,
  type ProfileSuggestions,
  type ReviewExtractionRequest,
} from '@wayfare/shared';
import { DocumentAnalysisAgent } from '../../ai/agents/document-analysis/document-analysis.agent.js';
import { summarize } from '../../ai/agents/document-analysis/document-analysis.validate.js';
import { LlmTransientError } from '../../ai/llm-client.js';
import { AppException } from '../../common/http/app.exception.js';
import { safeError } from '../../common/http/safe-error.js';
import type { RequestMeta } from '../../common/http/request-meta.js';
import type { DocumentRow } from '../../database/schema/index.js';
import type { JobContext } from '../../jobs/jobs.js';
import { JOB_QUEUE, type JobQueue } from '../../jobs/job-queue.js';
import {
  MALWARE_SCANNER,
  type MalwareScanner,
} from '../../storage/malware-scanner.js';
import {
  OBJECT_STORAGE,
  type ObjectStorage,
} from '../../storage/object-storage.js';
import { AuditService } from '../audit/audit.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { toDocument, toExtraction } from './documents.mapper.js';
import { documentObjectKeys } from './storage-keys.js';
import { DocumentsRepository } from './documents.repository.js';

/** Longer than every retry of `document.analyze` can take (see JOB_QUEUE_SETTINGS). */
const STUCK_PROCESSING_MS = 45 * 60 * 1000;

/** A document may be (re)analysed from these states; `processing` means a run is already queued. */
const ANALYZABLE_FROM: readonly DocumentStatus[] = [
  'uploaded',
  'extracted',
  'needs_review',
  'failed',
];
const DAY_MS = 86_400_000;

const notFound = (what = 'Document') =>
  new AppException(
    HttpStatus.NOT_FOUND,
    ERROR_CODES.NOT_FOUND,
    `${what} not found`,
  );

/**
 * T4 flow: student consents → `document.analyze` job → worker scans the file, runs the Document
 * Analysis Agent and stores the reading → student confirms low-confidence fields.
 */
@Injectable()
export class DocumentAnalysisService {
  private readonly logger = new Logger(DocumentAnalysisService.name);

  constructor(
    private readonly repo: DocumentsRepository,
    private readonly profiles: ProfilesService,
    private readonly audit: AuditService,
    private readonly agent: DocumentAnalysisAgent,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(MALWARE_SCANNER) private readonly scanner: MalwareScanner,
  ) {}

  /** Student asked (with consent) for the AI reader. Returns at once; the work runs in the worker. */
  async requestAnalysis(
    userId: string,
    id: string,
    meta: RequestMeta,
  ): Promise<DocumentDto> {
    const doc = await this.findOwnedOrThrow(userId, id);
    if (!isAnalyzable(doc.type)) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ERROR_CODES.UNSUPPORTED_FILE,
        'This kind of document isn’t read automatically',
      );
    }
    if (doc.status === 'processing') return toDocument(doc); // idempotent: already queued
    if (!ANALYZABLE_FROM.includes(doc.status)) throw notFound();

    const since = new Date(Date.now() - DAY_MS);
    if (
      (await this.audit.countSince(
        userId,
        'document.analysis_requested',
        since,
      )) >= MAX_ANALYSES_PER_DAY
    ) {
      throw new AppException(
        HttpStatus.TOO_MANY_REQUESTS,
        ERROR_CODES.RATE_LIMITED,
        `You can have up to ${MAX_ANALYSES_PER_DAY} documents read per day. Please try again tomorrow.`,
      );
    }

    const updated = await this.repo.update(doc.id, {
      status: 'processing',
      analysisConsentedAt: new Date(),
    });
    try {
      await this.queue.enqueue(
        'document.analyze',
        { documentId: doc.id },
        { singletonKey: doc.id },
      );
    } catch (error) {
      // Nothing was queued: put the document back, or it would wait in "processing" forever.
      await this.repo.update(doc.id, { status: doc.status });
      throw error;
    }
    await this.audit.record({
      action: 'document.analysis_requested',
      actorUserId: userId,
      entityType: 'document',
      entityId: doc.id,
      metadata: { type: doc.type },
      ip: meta.ip,
      requestId: meta.requestId,
    });
    return toDocument(updated);
  }

  /** Worker side of `document.analyze`. Leaves the document in a final state unless it rethrows for a retry. */
  async runAnalysis(documentId: string, context: JobContext): Promise<void> {
    const doc = await this.repo.findById(documentId);
    // Deleted, or no longer waiting (e.g. a duplicate job): nothing to do.
    if (!doc || doc.status !== 'processing' || !isAnalyzable(doc.type)) return;

    try {
      const bytes = await this.storage.read(doc.storageKey);
      // The file must still be the one that was verified at upload (no hash = never verified).
      if (createHash('sha256').update(bytes).digest('hex') !== doc.sha256) {
        for (const key of documentObjectKeys(doc.storageKey))
          await this.storage.delete(key);
        await this.repo.update(doc.id, {
          status: 'rejected',
          rejectionReason: 'The stored file changed after it was checked',
        });
        await this.recordSystem('document.rejected', doc, {
          reason: 'hash_mismatch',
        });
        return;
      }
      const scan = await this.scanner.scan(bytes);
      if (!scan.clean) {
        for (const key of documentObjectKeys(doc.storageKey))
          await this.storage.delete(key);
        await this.repo.update(doc.id, {
          status: 'rejected',
          rejectionReason: 'This file failed the safety check',
        });
        await this.recordSystem('document.rejected', doc, {
          reason: 'malware_scan',
        });
        return;
      }

      const outcome = await this.agent.analyze({
        declaredType: doc.type,
        contentType: doc.contentType,
        bytes,
      });
      const runMeta = {
        model: outcome.model,
        promptVersion: outcome.promptVersion,
        inputTokens: outcome.usage.inputTokens,
        outputTokens: outcome.usage.outputTokens,
        latencyMs: outcome.latencyMs,
      };
      if (!outcome.ok) {
        await this.repo.update(doc.id, { status: 'failed' });
        await this.recordSystem('document.analysis_failed', doc, {
          reason: outcome.reason,
          ...runMeta,
        });
        return;
      }

      const { extraction } = outcome;
      const finished = await this.repo.transaction(async (tx) => {
        // A delete that landed while the model was reading wins: nothing is stored for it.
        const row = await this.repo.finishAnalysis(
          doc.id,
          extraction.needsReview ? 'needs_review' : 'extracted',
          tx,
        );
        if (!row) return false;
        await this.repo.insertExtraction(
          {
            documentId: doc.id,
            agentName: outcome.agentName,
            promptVersion: outcome.promptVersion,
            model: outcome.model,
            detectedType: extraction.detectedType,
            fields: extraction.fields,
            overallConfidence: extraction.overallConfidence,
            needsReview: extraction.needsReview,
            inputTokens: outcome.usage.inputTokens,
            outputTokens: outcome.usage.outputTokens,
            latencyMs: outcome.latencyMs,
          },
          tx,
        );
        return true;
      });
      if (!finished) {
        this.logger.log({ documentId: doc.id }, 'Document deleted or changed during analysis; reading discarded');
        return;
      }
      // Metadata only: never field values (they are the student's personal data).
      await this.recordSystem('document.analyzed', doc, {
        needsReview: extraction.needsReview,
        typeMatches: extraction.typeMatches,
        overallConfidence: extraction.overallConfidence,
        ...runMeta,
      });
    } catch (error) {
      if (error instanceof LlmTransientError && !context.isLastAttempt)
        throw error; // queue retries
      this.logger.error(
        {
          documentId: doc.id,
          error: safeError(error), // never the raw message: a failed insert would carry the fields
          retryCount: context.retryCount,
        },
        'Document analysis failed',
      );
      await this.repo.update(doc.id, { status: 'failed' });
      await this.recordSystem('document.analysis_failed', doc, {
        reason:
          error instanceof LlmTransientError ? 'provider_unavailable' : 'error',
      });
    }
  }

  /**
   * Maintenance job: a document still "processing" long after every retry would have finished
   * lost its job (worker crash, expired job). Mark it failed so the student can try again.
   */
  async failStuckAnalyses(now = new Date()): Promise<number> {
    const stuck = await this.repo.failStuckProcessing(
      new Date(now.getTime() - STUCK_PROCESSING_MS),
    );
    for (const doc of stuck) {
      await this.recordSystem('document.analysis_failed', doc, {
        reason: 'job_lost',
      });
    }
    return stuck.length;
  }

  async getExtraction(userId: string, id: string): Promise<ExtractionDto> {
    const doc = await this.findOwnedOrThrow(userId, id);
    const row = await this.repo.latestExtraction(doc.id);
    if (!row) throw notFound('Reading');
    return toExtraction(row, doc);
  }

  /** The student confirms (same value) or corrects (new value) fields. Their word wins: confidence high. */
  async reviewExtraction(
    userId: string,
    id: string,
    body: ReviewExtractionRequest,
    meta: RequestMeta,
  ): Promise<ExtractionDto> {
    const { doc, row } = await this.readingOrThrow(userId, id);

    const known = new Set(row.fields.map((f) => f.key));
    const unknown = body.fields
      .filter((f) => !known.has(f.key))
      .map((f) => f.key);
    if (unknown.length > 0) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_FAILED,
        'Request is invalid',
        unknown.map((key) => ({
          path: ['fields', key],
          message: 'Not a field of this document',
        })),
      );
    }

    const changes = new Map(body.fields.map((f) => [f.key, f.value]));
    let corrected = 0;
    const fields: ExtractedField[] = row.fields.map((field) => {
      if (!changes.has(field.key)) return field;
      const value = changes.get(field.key) ?? null;
      if (value !== field.value) corrected += 1;
      return {
        ...field,
        value,
        confidence: 'high',
        evidence: 'Confirmed by the student',
        confirmedByStudent: true,
      };
    });
    const typeMatches = row.detectedType === doc.type;
    const summary = summarize(fields, typeMatches);

    const updated = await this.repo.transaction(async (tx) => {
      const ext = await this.repo.updateExtraction(
        row.id,
        {
          fields,
          ...summary,
          reviewedAt: new Date(),
          reviewedByUserId: userId,
        },
        tx,
      );
      await this.repo.update(
        doc.id,
        { status: summary.needsReview ? 'needs_review' : 'extracted' },
        tx,
      );
      return ext;
    });
    await this.audit.record({
      action: 'document.extraction_reviewed',
      actorUserId: userId,
      entityType: 'document',
      entityId: doc.id,
      metadata: {
        confirmed: body.fields.length - corrected,
        corrected,
        needsReview: summary.needsReview,
      },
      ip: meta.ip,
      requestId: meta.requestId,
    });
    return toExtraction(updated, doc);
  }

  /** What the reading would change on the linked qualification or test — nothing is written. */
  async profileChanges(userId: string, id: string): Promise<ProfileSuggestions> {
    const { doc, row } = await this.readingOrThrow(userId, id);
    return proposeProfileChanges(
      row.fields,
      doc.type,
      await this.linkedRecord(userId, doc),
    );
  }

  /**
   * The student takes chosen values over into the profile. Their tick is the confirmation, so the
   * fields are marked confirmed too. The whole merged record is validated by the profile's own
   * schema, so a half-chosen set (a CGPA without its scale) is refused with field details.
   */
  async applyToProfile(
    userId: string,
    id: string,
    body: ApplyExtractionRequest,
    meta: RequestMeta,
  ): Promise<ApplyExtractionResponse> {
    const { doc, row } = await this.readingOrThrow(userId, id);
    const linked = await this.linkedRecord(userId, doc);
    if (!linked) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ERROR_CODES.CONFLICT,
        'Link this document to a qualification or test on your profile first',
      );
    }
    const before = proposeProfileChanges(row.fields, doc.type, linked);
    const offered = new Set(before.changes.map((c) => c.sourceKey));
    const notOffered = body.sourceKeys.filter((k) => !offered.has(k));
    if (notOffered.length > 0) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_FAILED,
        'Request is invalid',
        notOffered.map((key) => ({
          path: ['sourceKeys', key],
          message: 'Nothing to take over from this field',
        })),
      );
    }
    // A group (the grade; a date's year and month) is taken whole or not at all.
    const chosenKeys = new Set(body.sourceKeys);
    const missing = missingFromGroups(before.changes, chosenKeys);
    if (missing.length > 0) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_FAILED,
        'These values only make sense together',
        missing.map((key) => ({
          path: ['sourceKeys', key],
          message: 'Tick this too, or untick the values it belongs with',
        })),
      );
    }
    const chosen = before.changes.filter((c) => chosenKeys.has(c.sourceKey));
    const invalid = (issues: { path: PropertyKey[]; message: string }[]) =>
      new AppException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_FAILED,
        'These values don’t fit together on your profile yet',
        issues.map((i) => ({ path: i.path.map(String), message: i.message })),
      );

    // The schema may normalise a value away (a division on a CGPA record); only what it keeps
    // counts as applied, so nothing is reported, confirmed or audited that was not written.
    const notWritten = (saved: Record<string, unknown>) =>
      chosen.filter((c) => !changeWasWritten(c, saved));
    const refuse = (dropped: typeof chosen) =>
      invalid(
        dropped.map((c) => ({
          path: [c.field],
          message: 'Your profile has no place for this value under the chosen grading scheme',
        })),
      );
    if (linked.target === 'education_record') {
      const parsed = educationRecordInputSchema.safeParse(
        mergeEducationChanges(linked.record, chosen),
      );
      if (!parsed.success) throw invalid(parsed.error.issues);
      const dropped = notWritten(parsed.data as Record<string, unknown>);
      if (dropped.length > 0) throw refuse(dropped);
      await this.profiles.updateEducationRecord(userId, linked.record.id, parsed.data);
    } else {
      const parsed = testScoreInputSchema.safeParse(
        mergeTestScoreChanges(linked.score, chosen),
      );
      if (!parsed.success) throw invalid(parsed.error.issues);
      const dropped = notWritten(parsed.data as Record<string, unknown>);
      if (dropped.length > 0) throw refuse(dropped);
      await this.profiles.updateTestScore(userId, linked.score.id, parsed.data);
    }

    // Taking a value over is confirming it.
    const applied = new Set(chosen.map((c) => c.sourceKey));
    const fields: ExtractedField[] = row.fields.map((f) =>
      applied.has(f.key) && !f.confirmedByStudent
        ? { ...f, confidence: 'high', evidence: 'Confirmed by the student', confirmedByStudent: true }
        : f,
    );
    const summary = summarize(fields, row.detectedType === doc.type);
    const updated = await this.repo.transaction(async (tx) => {
      const ext = await this.repo.updateExtraction(
        row.id,
        { fields, ...summary, reviewedAt: new Date(), reviewedByUserId: userId },
        tx,
      );
      await this.repo.update(
        doc.id,
        { status: summary.needsReview ? 'needs_review' : 'extracted' },
        tx,
      );
      return ext;
    });
    await this.audit.record({
      action: 'document.extraction_applied',
      actorUserId: userId,
      entityType: 'document',
      entityId: doc.id,
      metadata: {
        target: linked.target,
        linkedId: before.linkedId,
        fields: [...applied],
      },
      ip: meta.ip,
      requestId: meta.requestId,
    });
    const after = proposeProfileChanges(fields, doc.type, await this.linkedRecord(userId, doc));
    return { applied: [...applied], suggestions: after, extraction: toExtraction(updated, doc) };
  }

  /** The current reading of a document that still stands: not mid-run, not rejected or failed since. */
  private async readingOrThrow(userId: string, id: string) {
    const doc = await this.findOwnedOrThrow(userId, id);
    const row = await this.repo.latestExtraction(doc.id);
    if (!row || (doc.status !== 'extracted' && doc.status !== 'needs_review'))
      throw notFound('Reading');
    return { doc, row };
  }

  /** The qualification or test this document was uploaded for, as the profile shows it. */
  private async linkedRecord(userId: string, doc: DocumentRow) {
    if (!doc.educationRecordId && !doc.testScoreId) return null;
    const profile = await this.profiles.getMine(userId);
    if (doc.educationRecordId) {
      const record = profile.educationRecords.find((r) => r.id === doc.educationRecordId);
      return record ? ({ target: 'education_record', record } as const) : null;
    }
    const score = profile.testScores.find((s) => s.id === doc.testScoreId);
    return score ? ({ target: 'test_score', score } as const) : null;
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

  private recordSystem(
    action: string,
    doc: DocumentRow,
    metadata: Record<string, unknown>,
  ) {
    return this.audit.record({
      action,
      actorUserId: null,
      entityType: 'document',
      entityId: doc.id,
      metadata,
    });
  }
}
