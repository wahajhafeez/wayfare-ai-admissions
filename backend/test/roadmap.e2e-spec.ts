import {
  assessmentStatusSchema,
  paymentSchema,
  roadmapResponseSchema,
} from '@wayfare/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import {
  auditLogs,
  entitlements,
  verificationLogs,
} from '../src/database/schema/index.js';
import { seedProgram, setUpStudent, signUpAdmin } from './factories/catalog.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

describe('Assessment payment, roadmap and tasks (e2e)', () => {
  let t: TestApp;
  const http = () => request(t.app.getHttpServer());
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  async function buyAssessment(auth: string) {
    const payment = paymentSchema.parse(
      (
        await http()
          .post('/api/v1/billing/assessment/checkout')
          .set('Authorization', auth)
          .set('Idempotency-Key', 'checkout-key-1')
          .expect(201)
      ).body,
    );
    await http()
      .post(`/api/v1/billing/assessment/test-payments/${payment.id}/complete`)
      .set('Authorization', auth)
      .expect(200);
    return payment;
  }

  it('sells the assessment once, idempotently, and only grants it when paid', async () => {
    const student = await setUpStudent(t.app);
    const before = assessmentStatusSchema.parse(
      (
        await http()
          .get('/api/v1/billing/assessment')
          .set('Authorization', student.auth)
          .expect(200)
      ).body,
    );
    expect(before).toMatchObject({
      hasAssessment: false,
      testMode: true,
      price: { amountMinor: 500000, currency: 'PKR' },
    });

    await http()
      .post('/api/v1/billing/assessment/checkout')
      .set('Authorization', student.auth)
      .expect(400); // no Idempotency-Key
    const a = await http()
      .post('/api/v1/billing/assessment/checkout')
      .set('Authorization', student.auth)
      .set('Idempotency-Key', 'same-key-123')
      .expect(201);
    const b = await http()
      .post('/api/v1/billing/assessment/checkout')
      .set('Authorization', student.auth)
      .set('Idempotency-Key', 'same-key-123')
      .expect(201);
    expect(b.body.id).toBe(a.body.id); // a retried click never creates a second charge
    expect(a.body.checkoutUrl).toBe(`/assessment/test-checkout/${a.body.id}`);

    const other = await setUpStudent(t.app);
    await http()
      .post(`/api/v1/billing/assessment/test-payments/${a.body.id}/complete`)
      .set('Authorization', other.auth)
      .expect(404);
    expect(await t.db.select().from(entitlements)).toHaveLength(0);

    await http()
      .post(`/api/v1/billing/assessment/test-payments/${a.body.id}/complete`)
      .set('Authorization', student.auth)
      .expect(200);
    await http()
      .post(`/api/v1/billing/assessment/test-payments/${a.body.id}/complete`)
      .set('Authorization', student.auth)
      .expect(200);
    expect(await t.db.select().from(entitlements)).toHaveLength(1);
    await http()
      .post('/api/v1/billing/assessment/checkout')
      .set('Authorization', student.auth)
      .set('Idempotency-Key', 'another-key-1')
      .expect(409);
    const audits = await t.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, a.body.id));
    expect(audits.map((x) => x.action).sort()).toEqual([
      'payment.checkout_started',
      'payment.paid',
    ]);
  });

  it('builds a roadmap from the shortlist and attestation rules, and keeps progress on rebuild', async () => {
    const admin = await signUpAdmin(t.app, t.db);
    const { source, program } = await seedProgram(t.app, admin.auth, {
      country: 'DE',
    });
    const step = await http()
      .post('/api/v1/admin/attestation-steps')
      .set('Authorization', admin.auth)
      .send({
        authority: 'hec',
        title: 'HEC degree attestation (test data)',
        why: 'Illustrative test step.',
        requiredDocuments: ['Degree', 'Transcript'],
        processingDaysMax: 20,
        sourceId: source.id,
      })
      .expect(201);
    await http()
      .post('/api/v1/admin/attestation-rules')
      .set('Authorization', admin.auth)
      .send({
        stepId: step.body.id,
        conditions: {
          educationLevels: ['bachelor'],
          destinationCountries: ['DE'],
        },
        sequence: 1,
        dependsOnStepIds: [],
      })
      .expect(201);
    // Who a step applies to is part of that step's verification history (product rule 2).
    const stepLogs = await t.db
      .select()
      .from(verificationLogs)
      .where(eq(verificationLogs.entityId, step.body.id));
    expect(stepLogs.map((l) => l.action).sort()).toEqual([
      'created',
      'updated',
    ]);
    expect(stepLogs.find((l) => l.action === 'updated')?.note).toMatch(
      /rule for who this step applies to was added/,
    );

    const student = await setUpStudent(t.app, { countries: ['DE'] });
    await http()
      .post('/api/v1/roadmap')
      .set('Authorization', student.auth)
      .expect(402);
    await buyAssessment(student.auth);
    const empty = await http()
      .post('/api/v1/roadmap')
      .set('Authorization', student.auth)
      .expect(422);
    expect(empty.body.error.message).toMatch(/Add at least one program/);

    await http()
      .put(`/api/v1/matches/${program.id}/shortlist`)
      .set('Authorization', student.auth)
      .expect(204);
    const built = roadmapResponseSchema.parse(
      (
        await http()
          .post('/api/v1/roadmap')
          .set('Authorization', student.auth)
          .expect(200)
      ).body,
    );
    const roadmap = built.roadmap;
    expect(roadmap?.checklist.map((s) => s.title)).toEqual([
      'HEC degree attestation (test data)',
    ]);
    expect(roadmap?.tasks.map((x) => x.kind)).toEqual(
      expect.arrayContaining([
        'english_test',
        'attestation',
        'documents',
        'application',
      ]),
    );
    const apply = roadmap?.tasks.find((x) => x.kind === 'application');
    expect(apply?.source?.id).toBe(source.id);

    const hecTask = roadmap?.tasks.find((x) => x.kind === 'attestation');
    await http()
      .patch(`/api/v1/roadmap/tasks/${hecTask?.id}`)
      .set('Authorization', student.auth)
      .send({ status: 'done' })
      .expect(200);
    await http()
      .patch(`/api/v1/roadmap/tasks/${hecTask?.id}`)
      .set('Authorization', student.auth)
      .send({ status: 'finished' })
      .expect(400);
    const other = await setUpStudent(t.app);
    await http()
      .patch(`/api/v1/roadmap/tasks/${hecTask?.id}`)
      .set('Authorization', other.auth)
      .send({ status: 'done' })
      .expect(402);

    // Rebuild: the student's progress on the same step survives.
    const rebuilt = roadmapResponseSchema.parse(
      (
        await http()
          .post('/api/v1/roadmap')
          .set('Authorization', student.auth)
          .expect(200)
      ).body,
    );
    expect(
      rebuilt.roadmap?.tasks.find((x) => x.key === hecTask?.key)?.status,
    ).toBe('done');

    // Data, not code: retire the rule and the step leaves the checklist.
    const rules = await http()
      .get('/api/v1/admin/attestation-rules')
      .set('Authorization', admin.auth)
      .expect(200);
    await http()
      .put(`/api/v1/admin/attestation-rules/${rules.body[0].id}`)
      .set('Authorization', admin.auth)
      .send({
        stepId: step.body.id,
        conditions: { educationLevels: ['bachelor'] },
        sequence: 1,
        dependsOnStepIds: [],
        activeTo: '2026-01-01',
      })
      .expect(200);
    const after = roadmapResponseSchema.parse(
      (
        await http()
          .post('/api/v1/roadmap')
          .set('Authorization', student.auth)
          .expect(200)
      ).body,
    );
    expect(after.roadmap?.checklist).toEqual([]);
    expect(after.roadmap?.tasks.some((x) => x.kind === 'attestation')).toBe(
      false,
    );
    expect(JSON.stringify(after)).not.toMatch(/probab|chance|guarantee"/i);
  });

  // Product rule 2 (regression): a saved roadmap must not keep showing a deadline as clean after
  // the admin flagged or changed it.
  it('shows a flagged or changed deadline on the saved roadmap until it is rebuilt', async () => {
    const admin = await signUpAdmin(t.app, t.db);
    const year = new Date().getUTCFullYear() + 1;
    const { source, program } = await seedProgram(t.app, admin.auth, {
      country: 'DE',
      deadline: `${year}-01-15`,
    });
    const other = await seedProgram(t.app, admin.auth, { country: 'DE' });
    const student = await setUpStudent(t.app, { countries: ['DE'] });
    await buyAssessment(student.auth);
    await http()
      .put(`/api/v1/matches/${program.id}/shortlist`)
      .set('Authorization', student.auth)
      .expect(204);
    const roadmapNow = async (method: 'get' | 'post' = 'get') => {
      const parsed = roadmapResponseSchema.parse(
        (
          await http()
            [method]('/api/v1/roadmap')
            .set('Authorization', student.auth)
            .expect(200)
        ).body,
      );
      if (!parsed.roadmap) throw new Error('expected a roadmap');
      return parsed.roadmap;
    };
    const applyOf = (r: Awaited<ReturnType<typeof roadmapNow>>) => {
      const task = r.tasks.find((x) => x.kind === 'application');
      if (!task) throw new Error('expected an application task');
      return task;
    };

    const built = await roadmapNow('post');
    expect(built.isOutdated).toBe(false);
    expect(applyOf(built)).toMatchObject({
      dueOn: `${year}-01-15`,
      changedSincePlan: false,
      source: { id: source.id, hasConflict: false },
    });

    // 1. The admin flags a conflict on the deadline: the task shows it at once, no rebuild needed.
    const admins = `/api/v1/admin/programs/${program.id}`;
    const detail = await http()
      .get(admins)
      .set('Authorization', admin.auth)
      .expect(200);
    const deadlineId: string = detail.body.deadlines[0].id;
    const conflict = await http()
      .post('/api/v1/admin/conflicts')
      .set('Authorization', admin.auth)
      .send({
        entityType: 'deadline',
        entityId: deadlineId,
        field: 'Application deadline',
        sourceAId: source.id,
        valueA: `${year}-01-15`,
        sourceBId: other.source.id,
        valueB: `${year}-02-01`,
      })
      .expect(201);
    const flagged = await roadmapNow();
    expect(applyOf(flagged).source?.hasConflict).toBe(true);
    expect(applyOf(flagged).changedSincePlan).toBe(false);
    await http()
      .post(`/api/v1/admin/conflicts/${conflict.body.id}/resolve`)
      .set('Authorization', admin.auth)
      .send({ resolutionNote: 'Checked the official page (test).' })
      .expect(200);
    expect(applyOf(await roadmapNow()).source?.hasConflict).toBe(false);

    // 2. The admin moves the deadline: the saved task is marked, not silently rewritten.
    await http()
      .put(`${admins}/deadlines/${deadlineId}`)
      .set('Authorization', admin.auth)
      .send({
        kind: 'application',
        intakeSeason: 'autumn',
        intakeYear: year,
        dueOn: `${year}-02-01`,
        timezone: 'Europe/Amsterdam',
        sourceId: source.id,
      })
      .expect(200);
    const stale = await roadmapNow();
    expect(stale.isOutdated).toBe(true);
    expect(applyOf(stale)).toMatchObject({
      dueOn: `${year}-01-15`,
      changedSincePlan: true,
    });
    const patched = await http()
      .patch(`/api/v1/roadmap/tasks/${applyOf(stale).id}`)
      .set('Authorization', student.auth)
      .send({ status: 'in_progress' })
      .expect(200);
    expect(patched.body).toMatchObject({
      status: 'in_progress',
      changedSincePlan: true,
    });

    // 3. Rebuilding picks up the new date and clears the marks; progress is kept.
    const rebuilt = await roadmapNow('post');
    expect(rebuilt.isOutdated).toBe(false);
    expect(applyOf(rebuilt)).toMatchObject({
      dueOn: `${year}-02-01`,
      changedSincePlan: false,
      status: 'in_progress',
    });
  });

  it('keeps the admin and student areas apart', async () => {
    const admin = await signUpAdmin(t.app, t.db);
    const student = await setUpStudent(t.app);
    await http()
      .get('/api/v1/admin/attestation-steps')
      .set('Authorization', student.auth)
      .expect(403);
    await http()
      .get('/api/v1/roadmap')
      .set('Authorization', admin.auth)
      .expect(403);
    await http()
      .get('/api/v1/billing/assessment')
      .set('Authorization', admin.auth)
      .expect(403);
  });
});
