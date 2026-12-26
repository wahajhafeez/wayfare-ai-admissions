import {
  MAX_ANALYSES_PER_DAY,
  analyzeDocumentResponseSchema,
  applyExtractionResponseSchema,
  createUploadResponseSchema,
  documentSchema,
  extractionSchema,
  profileResponseSchema,
  profileSuggestionsSchema,
} from '@wayfare/shared';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import {
  blurryTranscript,
  cleanTranscript,
  ieltsReport,
  malformed,
} from '../src/ai/agents/document-analysis/fixtures/model-outputs.js';
import { LlmTransientError } from '../src/ai/llm-client.js';
import {
  auditLogs,
  documents,
  sessions,
  users,
} from '../src/database/schema/index.js';
import { SourceCheckService } from '../src/modules/verification/source-check.service.js';
import { CatalogService } from '../src/modules/catalog/catalog.service.js';
import { JobHandlers } from '../src/jobs/job-handlers.js';
import { DocumentAnalysisService } from '../src/modules/documents/document-analysis.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { DocumentsService } from '../src/modules/documents/documents.service.js';
import { signUpStudent } from './factories/users.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const PDF = new TextEncoder().encode('%PDF-1.7\nSAMPLE transcript\n%%EOF\n');
const D = '/api/v1/documents';
const FIRST_TRY = { retryCount: 0, isLastAttempt: false };
const LAST_TRY = { retryCount: 3, isLastAttempt: true };

describe('Document analysis (e2e)', () => {
  let t: TestApp;
  const http = () => request(t.app.getHttpServer());
  const service = () => t.app.get(DocumentAnalysisService);

  const uploaded = async (auth: string, type = 'transcript') => {
    const created = createUploadResponseSchema.parse(
      (
        await http()
          .post(D)
          .set('Authorization', auth)
          .send({
            type,
            fileName: 'SAMPLE.pdf',
            contentType: 'application/pdf',
            sizeBytes: PDF.byteLength,
          })
          .expect(201)
      ).body,
    );
    t.storage.simulateUpload(t.storage.presignedPuts.at(-1)!.key, PDF);
    await http()
      .post(`${D}/${created.document.id}/complete`)
      .set('Authorization', auth)
      .expect(200);
    return created.document.id;
  };
  const analyze = (
    auth: string,
    id: string,
    body: object = { consent: true },
  ) => http().post(`${D}/${id}/analyze`).set('Authorization', auth).send(body);
  /** What the worker would do for the queued job. */
  const runQueued = async (context = FIRST_TRY) => {
    for (const job of t.queue.take('document.analyze')) {
      await service().runAnalysis(
        (job.payload as { documentId: string }).documentId,
        context,
      );
    }
  };
  const status = async (auth: string, id: string) =>
    documentSchema.parse(
      (await http().get(`${D}/${id}`).set('Authorization', auth).expect(200))
        .body,
    ).status;

  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  it('needs explicit consent before anything is queued', async () => {
    const { auth } = await signUpStudent(t.app);
    const id = await uploaded(auth);
    const res = await analyze(auth, id, {}).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    await analyze(auth, id, { consent: false }).expect(400);
    expect(t.queue.jobs).toHaveLength(0);
  });

  it('never leaves a document waiting in "processing"', async () => {
    const { auth } = await signUpStudent(t.app);
    const id = await uploaded(auth);

    // The queue is down: nothing was queued, so the document goes back to where it was.
    const enqueue = t.queue.enqueue.bind(t.queue);
    t.queue.enqueue = async () => {
      throw new Error('queue down');
    };
    await analyze(auth, id).expect(500);
    expect(await status(auth, id)).toBe('uploaded');
    t.queue.enqueue = enqueue;

    // The job was queued but lost (worker crash): the maintenance sweep fails it after 45 minutes.
    await analyze(auth, id).expect(202);
    t.queue.take('document.analyze');
    expect(await service().failStuckAnalyses()).toBe(0); // not old enough yet
    expect(
      await service().failStuckAnalyses(new Date(Date.now() + 46 * 60_000)),
    ).toBe(1);
    expect(await status(auth, id)).toBe('failed');
    await analyze(auth, id).expect(202); // and the student can try again
  });

  it('queues one job, then stores a reading the student can see', async () => {
    const { auth } = await signUpStudent(t.app);
    const id = await uploaded(auth);
    t.llm.respondWith(cleanTranscript);

    const res = analyzeDocumentResponseSchema.parse(
      (await analyze(auth, id).expect(202)).body,
    );
    expect(res.document.status).toBe('processing');
    await analyze(auth, id).expect(202); // idempotent while queued
    expect(t.queue.jobs).toEqual([
      {
        name: 'document.analyze',
        payload: { documentId: id },
        singletonKey: id,
      },
    ]);
    const [doc] = await t.db
      .select()
      .from(documents)
      .where(eq(documents.id, id));
    expect(doc?.analysisConsentedAt).toBeInstanceOf(Date);

    await runQueued();
    expect(await status(auth, id)).toBe('extracted');
    const reading = extractionSchema.parse(
      (
        await http()
          .get(`${D}/${id}/extraction`)
          .set('Authorization', auth)
          .expect(200)
      ).body,
    );
    expect(reading).toMatchObject({
      detectedType: 'transcript',
      typeMatches: true,
      needsReview: false,
      model: 'fake',
    });
    expect(reading.fields.find((f) => f.key === 'grade_value')).toMatchObject({
      value: '3.21',
      confidence: 'high',
    });
    // Never a probability or score anywhere in the payload (product rule #1).
    expect(JSON.stringify(reading)).not.toMatch(/chance|probability|percent/i);
    expect(t.llm.calls[0]?.files[0]).toEqual({
      mimeType: 'application/pdf',
      bytes: PDF.byteLength,
    });
  });

  it('flags low confidence, then clears it when the student confirms', async () => {
    const { auth } = await signUpStudent(t.app);
    const id = await uploaded(auth);
    t.llm.respondWith(blurryTranscript);
    await analyze(auth, id).expect(202);
    await runQueued();
    expect(await status(auth, id)).toBe('needs_review');

    const reviewed = extractionSchema.parse(
      (
        await http()
          .patch(`${D}/${id}/extraction`)
          .set('Authorization', auth)
          .send({ fields: [{ key: 'completion_date', value: '2022-06-30' }] })
          .expect(200)
      ).body,
    );
    expect(reviewed.needsReview).toBe(false);
    expect(reviewed.reviewedAt).not.toBeNull();
    expect(
      reviewed.fields.find((f) => f.key === 'completion_date'),
    ).toMatchObject({
      value: '2022-06-30',
      confidence: 'high',
      confirmedByStudent: true,
    });
    expect(await status(auth, id)).toBe('extracted');

    await http()
      .patch(`${D}/${id}/extraction`)
      .set('Authorization', auth)
      .send({ fields: [{ key: 'passport_number', value: 'x' }] })
      .expect(400);
  });

  it('offers the reading as profile changes and applies the ticked ones to the linked qualification', async () => {
    const { auth } = await signUpStudent(t.app);
    const record = (
      await http()
        .post('/api/v1/profiles/me/education-records')
        .set('Authorization', auth)
        .send({
          level: 'bachelor',
          status: 'completed',
          institution: 'SAMPLE University of Lahore',
          awardingBody: 'Punjab',
          gradingScheme: 'percentage',
          gradeValue: 70,
          completionYear: 2021,
        })
        .expect(201)
    ).body as { id: string };
    const created = createUploadResponseSchema.parse(
      (
        await http()
          .post(D)
          .set('Authorization', auth)
          .send({
            type: 'transcript',
            educationRecordId: record.id,
            fileName: 'SAMPLE.pdf',
            contentType: 'application/pdf',
            sizeBytes: PDF.byteLength,
          })
          .expect(201)
      ).body,
    );
    const id = created.document.id;
    t.storage.simulateUpload(t.storage.presignedPuts.at(-1)!.key, PDF);
    await http().post(`${D}/${id}/complete`).set('Authorization', auth).expect(200);

    // Before any reading there is nothing to apply.
    await http().get(`${D}/${id}/extraction/profile-changes`).set('Authorization', auth).expect(404);

    t.llm.respondWith(cleanTranscript);
    await analyze(auth, id).expect(202);
    await runQueued();

    const changes = profileSuggestionsSchema.parse(
      (await http().get(`${D}/${id}/extraction/profile-changes`).set('Authorization', auth).expect(200)).body,
    );
    expect(changes.target).toBe('education_record');
    expect(changes.linkedId).toBe(record.id);
    expect(changes.changes.map((c) => [c.group, c.field])).toEqual([
      ['awarding_body', 'awardingBody'],
      ['completion_date', 'completionYear'],
      ['completion_date', 'completionMonth'],
      ['grade', 'gradingScheme'],
      ['grade', 'gradeValue'],
      ['grade', 'gradeScale'],
    ]);
    // Institution matched already, so it is not offered; the reading's confidence travels with each value.
    expect(changes.changes.find((c) => c.field === 'completionYear')).toMatchObject({
      current: 2021,
      proposed: 2022,
      confidence: 'medium',
      confirmedByStudent: false,
    });

    // Half a group is refused before anything is written (the scheme without its value and scale).
    const half = await http()
      .post(`${D}/${id}/extraction/apply`)
      .set('Authorization', auth)
      .send({ sourceKeys: ['grading_scheme'] })
      .expect(400);
    expect(half.body.error.code).toBe('VALIDATION_FAILED');
    expect(half.body.error.details.map((d: { path: string[] }) => d.path.join('.')).sort()).toEqual([
      'sourceKeys.grade_scale',
      'sourceKeys.grade_value',
    ]);
    const untouched = profileResponseSchema.parse(
      (await http().get('/api/v1/profiles/me').set('Authorization', auth).expect(200)).body,
    );
    expect(untouched.educationRecords[0]).toMatchObject({ gradingScheme: 'percentage', gradeValue: 70, completionYear: 2021 });
    // A field with nothing to take over is refused too.
    await http()
      .post(`${D}/${id}/extraction/apply`)
      .set('Authorization', auth)
      .send({ sourceKeys: ['institution'] })
      .expect(400);

    const applied = applyExtractionResponseSchema.parse(
      (
        await http()
          .post(`${D}/${id}/extraction/apply`)
          .set('Authorization', auth)
          .send({ sourceKeys: ['grading_scheme', 'grade_value', 'grade_scale', 'completion_date'] })
          .expect(200)
      ).body,
    );
    expect(applied.applied.sort()).toEqual(['completion_date', 'grade_scale', 'grade_value', 'grading_scheme']);
    // Only the awarding body is still different.
    expect(applied.suggestions.changes.map((c) => c.field)).toEqual(['awardingBody']);
    // Taking a value over confirmed it.
    expect(applied.extraction.fields.find((f) => f.key === 'completion_date')).toMatchObject({
      confirmedByStudent: true,
      confidence: 'high',
    });

    const profile = profileResponseSchema.parse(
      (await http().get('/api/v1/profiles/me').set('Authorization', auth).expect(200)).body,
    );
    expect(profile.educationRecords[0]).toMatchObject({
      institution: 'SAMPLE University of Lahore',
      awardingBody: 'Punjab',
      gradingScheme: 'cgpa',
      gradeValue: 3.21,
      gradeScale: 4,
      completionYear: 2022,
      completionMonth: 6,
    });
    const audit = await t.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'document.extraction_applied'), eq(auditLogs.entityId, id)));
    expect(audit).toHaveLength(1);
    expect(audit[0]?.metadata).toMatchObject({ target: 'education_record', linkedId: record.id });
    // The audit row names the fields, never the values.
    expect(JSON.stringify(audit[0]?.metadata)).not.toMatch(/3\.21|4\.00|2022|Lahore|cgpa/);
    // Another student cannot see or use this reading.
    const other = await signUpStudent(t.app);
    await http().get(`${D}/${id}/extraction/profile-changes`).set('Authorization', other.auth).expect(404);
    await http()
      .post(`${D}/${id}/extraction/apply`)
      .set('Authorization', other.auth)
      .send({ sourceKeys: ['awarding_body'] })
      .expect(404);
  });

  it('copies a test report onto a booked test, section by section, and shows the status change', async () => {
    const { auth } = await signUpStudent(t.app);
    const score = (
      await http()
        .post('/api/v1/profiles/me/test-scores')
        .set('Authorization', auth)
        .send({ test: 'ielts_academic', status: 'booked', testDate: '2026-09-01' })
        .expect(201)
    ).body as { id: string };
    const created = createUploadResponseSchema.parse(
      (
        await http()
          .post(D)
          .set('Authorization', auth)
          .send({
            type: 'english_test_report',
            testScoreId: score.id,
            fileName: 'SAMPLE-trf.pdf',
            contentType: 'application/pdf',
            sizeBytes: PDF.byteLength,
          })
          .expect(201)
      ).body,
    );
    const id = created.document.id;
    t.storage.simulateUpload(t.storage.presignedPuts.at(-1)!.key, PDF);
    await http().post(`${D}/${id}/complete`).set('Authorization', auth).expect(200);
    t.llm.respondWith(ieltsReport);
    await analyze(auth, id).expect(202);
    await runQueued();

    const changes = profileSuggestionsSchema.parse(
      (await http().get(`${D}/${id}/extraction/profile-changes`).set('Authorization', auth).expect(200)).body,
    );
    expect(changes.target).toBe('test_score');
    expect(changes.changes.map((c) => [c.group, c.field, c.proposed])).toEqual([
      ['overall', 'overall', 6.5],
      ['overall', 'status', 'taken'],
      ['listening', 'listening', 7],
      ['reading', 'reading', 6.5],
      ['writing', 'writing', 6.25],
      ['speaking', 'speaking', 6],
    ]);
    // 6.25 is not an IELTS band: the profile's own rules refuse it, by field.
    const bad = await http()
      .post(`${D}/${id}/extraction/apply`)
      .set('Authorization', auth)
      .send({ sourceKeys: ['overall', 'listening', 'reading', 'writing', 'speaking'] })
      .expect(400);
    expect(bad.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: ['subscores', 'writing'] })]),
    );
    const applied = applyExtractionResponseSchema.parse(
      (
        await http()
          .post(`${D}/${id}/extraction/apply`)
          .set('Authorization', auth)
          .send({ sourceKeys: ['overall', 'listening', 'reading', 'speaking'] })
          .expect(200)
      ).body,
    );
    expect(applied.applied.sort()).toEqual(['listening', 'overall', 'reading', 'speaking']);
    expect(applied.suggestions.changes.map((c) => c.field)).toEqual(['writing']);
    const profile = profileResponseSchema.parse(
      (await http().get('/api/v1/profiles/me').set('Authorization', auth).expect(200)).body,
    );
    expect(profile.testScores[0]).toMatchObject({
      status: 'taken',
      overall: 6.5,
      subscores: { listening: 7, reading: 6.5, speaking: 6 },
      testDate: '2026-09-01',
    });
  });

  it('a reading of a document that failed or was rejected since cannot be reviewed or applied', async () => {
    const { auth } = await signUpStudent(t.app);
    const id = await uploaded(auth);
    t.llm.respondWith(cleanTranscript);
    await analyze(auth, id).expect(202);
    await runQueued();
    await t.db.update(documents).set({ status: 'failed' }).where(eq(documents.id, id));
    await http()
      .patch(`${D}/${id}/extraction`)
      .set('Authorization', auth)
      .send({ fields: [{ key: 'grade_value', value: '3.21' }] })
      .expect(404);
    await http().get(`${D}/${id}/extraction/profile-changes`).set('Authorization', auth).expect(404);
    expect(await status(auth, id)).toBe('failed');
  });

  it('refuses to apply a reading of a document that is not linked to the profile', async () => {
    const { auth } = await signUpStudent(t.app);
    const id = await uploaded(auth);
    t.llm.respondWith(cleanTranscript);
    await analyze(auth, id).expect(202);
    await runQueued();
    const changes = profileSuggestionsSchema.parse(
      (await http().get(`${D}/${id}/extraction/profile-changes`).set('Authorization', auth).expect(200)).body,
    );
    expect(changes).toMatchObject({ target: null, linkedId: null, changes: [] });
    const res = await http()
      .post(`${D}/${id}/extraction/apply`)
      .set('Authorization', auth)
      .send({ sourceKeys: ['grade_value'] })
      .expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('retries transient provider errors, and fails cleanly on the last attempt', async () => {
    const { auth } = await signUpStudent(t.app);
    const id = await uploaded(auth);
    await analyze(auth, id).expect(202);
    const [job] = t.queue.take('document.analyze');
    const documentId = (job!.payload as { documentId: string }).documentId;

    t.llm.respondWith(new LlmTransientError('Gemini responded 429'));
    await expect(
      service().runAnalysis(documentId, FIRST_TRY),
    ).rejects.toBeInstanceOf(LlmTransientError);
    expect(await status(auth, id)).toBe('processing');

    t.llm.respondWith(new LlmTransientError('Gemini responded 503'));
    await service().runAnalysis(documentId, LAST_TRY);
    expect(await status(auth, id)).toBe('failed');
    await http()
      .get(`${D}/${id}/extraction`)
      .set('Authorization', auth)
      .expect(404);
  });

  it('marks the document failed when the model output never matches, and allows a new try', async () => {
    const { auth } = await signUpStudent(t.app);
    const id = await uploaded(auth);
    t.llm.respondWith(malformed, malformed);
    await analyze(auth, id).expect(202);
    await runQueued();
    expect(await status(auth, id)).toBe('failed');

    t.llm.respondWith(cleanTranscript);
    await analyze(auth, id).expect(202);
    await runQueued();
    expect(await status(auth, id)).toBe('extracted');
  });

  it('refuses types that are not read automatically, and other students’ documents', async () => {
    const a = await signUpStudent(t.app);
    const b = await signUpStudent(t.app);
    const cv = await uploaded(a.auth, 'cv');
    expect((await analyze(a.auth, cv).expect(422)).body.error.code).toBe(
      'UNSUPPORTED_FILE',
    );

    const id = await uploaded(a.auth);
    await analyze(b.auth, id).expect(404);
    await http()
      .get(`${D}/${id}/extraction`)
      .set('Authorization', b.auth)
      .expect(404);
    await http()
      .patch(`${D}/${id}/extraction`)
      .set('Authorization', b.auth)
      .send({ fields: [{ key: 'student_name', value: 'x' }] })
      .expect(404);
  });

  it('requires the student role', async () => {
    const { user, auth } = await signUpStudent(t.app);
    const id = await uploaded(auth);
    await t.db
      .update(users)
      .set({ role: 'platform_admin' })
      .where(eq(users.id, user.id));
    await analyze(auth, id).expect(403);
    await http().post(`${D}/${id}/analyze`).send({ consent: true }).expect(401);
  });

  it('caps analyses per student per day', async () => {
    const { user, auth } = await signUpStudent(t.app);
    const id = await uploaded(auth);
    await t.db.insert(auditLogs).values(
      Array.from({ length: MAX_ANALYSES_PER_DAY }, () => ({
        action: 'document.analysis_requested',
        actorUserId: user.id,
        entityType: 'document',
        entityId: id,
      })),
    );
    expect((await analyze(auth, id).expect(429)).body.error.code).toBe(
      'RATE_LIMITED',
    );
  });

  it('does nothing for a document deleted while queued', async () => {
    const { auth } = await signUpStudent(t.app);
    const id = await uploaded(auth);
    await analyze(auth, id).expect(202);
    await http().delete(`${D}/${id}`).set('Authorization', auth).expect(204);
    await runQueued();
    expect(t.llm.calls).toHaveLength(0);
  });

  it('discards a reading finished after the document was deleted mid-run, and deleting removes readings', async () => {
    const { documentExtractions, documents } = await import('../src/database/schema/index.js');
    const { auth } = await signUpStudent(t.app);
    // 1. Delete lands while the model is "reading": nothing is stored, status stays deleted.
    const racing = await uploaded(auth);
    t.llm.respondWith(cleanTranscript);
    t.llm.beforeAnswer = async () => {
      await http().delete(`${D}/${racing}`).set('Authorization', auth).expect(204);
    };
    await analyze(auth, racing).expect(202);
    await runQueued();
    expect(
      await t.db.select().from(documentExtractions).where(eq(documentExtractions.documentId, racing)),
    ).toHaveLength(0);
    const [row] = await t.db.select().from(documents).where(eq(documents.id, racing));
    expect(row?.deletedAt).not.toBeNull();
    expect(row?.status).toBe('processing'); // untouched by the worker; the sweep handles it

    // 2. A finished reading goes when its document goes (it holds the student's data).
    const done = await uploaded(auth);
    t.llm.respondWith(cleanTranscript);
    await analyze(auth, done).expect(202);
    await runQueued();
    expect(
      await t.db.select().from(documentExtractions).where(eq(documentExtractions.documentId, done)),
    ).toHaveLength(1);
    await http().delete(`${D}/${done}`).set('Authorization', auth).expect(204);
    expect(
      await t.db.select().from(documentExtractions).where(eq(documentExtractions.documentId, done)),
    ).toHaveLength(0);
    await http().get(`${D}/${done}/extraction`).set('Authorization', auth).expect(404);
  });

  it('audits analysis without storing what was read', async () => {
    const { auth } = await signUpStudent(t.app);
    const id = await uploaded(auth);
    t.llm.respondWith(cleanTranscript);
    await analyze(auth, id).expect(202);
    await runQueued();
    const rows = await t.db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityId, id),
          eq(auditLogs.action, 'document.analyzed'),
        ),
      );
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0]?.metadata)).not.toContain('SAMPLE');
  });

  it('maintenance job removes expired sessions and abandoned uploads', async () => {
    const { user, auth } = await signUpStudent(t.app);
    await t.db.insert(sessions).values({
      userId: user.id,
      tokenHash: 'expired-token-hash',
      expiresAt: new Date(Date.now() - 1000),
    });
    const created = createUploadResponseSchema.parse(
      (
        await http()
          .post(D)
          .set('Authorization', auth)
          .send({
            type: 'passport',
            fileName: 'p.pdf',
            contentType: 'application/pdf',
            sizeBytes: 10,
          })
          .expect(201)
      ).body,
    );
    await t.db
      .update(documents)
      .set({
        createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        updatedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      })
      .where(eq(documents.id, created.document.id));

    const handlers = new JobHandlers(
      service(),
      t.app.get(DocumentsService),
      t.app.get(AuthService),
      t.app.get(SourceCheckService),
      t.app.get(CatalogService),
      t.queue,
    );
    await handlers.run('maintenance.cleanup', {}, FIRST_TRY);

    expect(
      await t.db
        .select()
        .from(sessions)
        .where(eq(sessions.tokenHash, 'expired-token-hash')),
    ).toHaveLength(0);
    const [doc] = await t.db
      .select()
      .from(documents)
      .where(eq(documents.id, created.document.id));
    expect(doc?.deletedAt).toBeInstanceOf(Date);
    await http().get('/api/v1/auth/me').set('Authorization', auth).expect(200); // live session kept
  });
});
