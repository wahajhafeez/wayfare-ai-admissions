// Local visual-review harness (not part of the suite): the real API on :4000 with an in-memory
// Postgres and seeded TEST data, so the web app can be looked at without Docker.
// Run: HARNESS=1 pnpm exec vitest run --config vitest.config.e2e.ts test/dev-harness.e2e-spec.ts
import request from 'supertest';
import { blurryTranscript } from '../src/ai/agents/document-analysis/fixtures/model-outputs.js';
import { DocumentAnalysisService } from '../src/modules/documents/document-analysis.service.js';
import { seedProgram, setUpStudent, signUpAdmin } from './factories/catalog.js';
import { createTestApp } from './helpers/test-app.js';

describe.runIf(process.env.HARNESS === '1')('dev harness', () => {
  it('serves until killed', async () => {
    const t = await createTestApp({ env: { NODE_ENV: 'development' } });
    const admin = await signUpAdmin(t.app, t.db); // student1@example.com
    const a = await seedProgram(t.app, admin.auth, {
      country: 'NL',
      minCgpa: 3,
    });
    await seedProgram(t.app, admin.auth, { country: 'NL', minCgpa: 3.5 });
    await seedProgram(t.app, admin.auth, { country: 'DE', minCgpa: 2.5 });
    const http = () => request(t.app.getHttpServer());
    const step = await http()
      .post('/api/v1/admin/attestation-steps')
      .set('Authorization', admin.auth)
      .send({
        authority: 'hec',
        title: 'TEST: HEC degree attestation',
        why: 'TEST data: universities ask for an attested degree.',
        requiredDocuments: ['Original degree', 'Transcript'],
        processingDaysMin: 10,
        processingDaysMax: 20,
        sourceId: a.source.id,
      });
    if (step.status === 201)
      await http()
        .post('/api/v1/admin/attestation-rules')
        .set('Authorization', admin.auth)
        .send({
          stepId: step.body.id,
          conditions: {},
          sequence: 1,
          dependsOnStepIds: [],
        });
    await setUpStudent(t.app, { ielts: 7 }); // student2@example.com: profile only
    // student3@example.com: further along (a program on the list, the test assessment, a roadmap
    // with one task in progress), so the roadmap and task screens have something to show.
    const far = await setUpStudent(t.app, { ielts: 7 });
    const as = (r: request.Test) => r.set('Authorization', far.auth);
    await as(http().put(`/api/v1/matches/${a.program.id}/shortlist`));
    const pay = await as(
      http().post('/api/v1/billing/assessment/checkout'),
    ).set('Idempotency-Key', 'harness-checkout');
    await as(
      http().post(
        `/api/v1/billing/assessment/test-payments/${pay.body.id}/complete`,
      ),
    );
    // …and a transcript already read by the (fake) AI, linked to the bachelor's, so the document
    // screen shows the reading and the "use these values on your profile" card.
    const profile = (await as(http().get('/api/v1/profiles/me'))).body as {
      educationRecords: { id: string }[];
    };
    const pdf = Buffer.from('%PDF-1.4\n% SAMPLE transcript for the review harness\n%%EOF\n');
    const upload = (
      await as(http().post('/api/v1/documents')).send({
        type: 'transcript',
        educationRecordId: profile.educationRecords[0]?.id,
        fileName: 'SAMPLE-transcript.pdf',
        contentType: 'application/pdf',
        sizeBytes: pdf.byteLength,
      })
    ).body as { document: { id: string } };
    t.storage.simulateUpload(t.storage.presignedPuts.at(-1)!.key, pdf);
    await as(http().post(`/api/v1/documents/${upload.document.id}/complete`));
    t.llm.respondWith(blurryTranscript);
    await as(http().post(`/api/v1/documents/${upload.document.id}/analyze`)).send({ consent: true });
    for (const job of t.queue.take('document.analyze')) {
      await t.app
        .get(DocumentAnalysisService)
        .runAnalysis((job.payload as { documentId: string }).documentId, {
          retryCount: 0,
          isLastAttempt: true,
        });
    }
    const built = await as(http().post('/api/v1/roadmap'));
    const first = built.body.roadmap?.tasks?.[0]?.id;
    if (first)
      await as(http().patch(`/api/v1/roadmap/tasks/${first}`)).send({
        status: 'in_progress',
      });
    // Loopback only: the seeded accounts use the fixed test password from the factories.
    await t.app.listen(4000, '127.0.0.1');
    console.log('HARNESS READY', step.status);
    await new Promise(() => undefined);
  }, 2_000_000_000);
});
