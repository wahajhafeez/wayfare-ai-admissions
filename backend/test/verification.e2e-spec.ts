import {
  conflictSchema,
  programDetailSchema,
  sourceSchema,
  verificationLogSchema,
  verificationQueueSchema,
  type Source,
} from '@wayfare/shared';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { JobHandlers } from '../src/jobs/job-handlers.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { CatalogService } from '../src/modules/catalog/catalog.service.js';
import { DocumentAnalysisService } from '../src/modules/documents/document-analysis.service.js';
import { DocumentsService } from '../src/modules/documents/documents.service.js';
import {
  SourceCheckService,
  TransientCheckError,
} from '../src/modules/verification/source-check.service.js';
import {
  auditLogs,
  deadlines,
  sources,
  users,
  verificationLogs,
} from '../src/database/schema/index.js';
import { signUpStudent } from './factories/users.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const API = '/api/v1/admin';
const DAY = 86_400_000;
const day = (offset: number) =>
  new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
const FIRST_TRY = { retryCount: 0, isLastAttempt: false };
const LAST_TRY = { retryCount: 2, isLastAttempt: true };

// Illustrative test data only — not verified catalog facts.
let seq = 0;

describe('Verification (e2e)', () => {
  let t: TestApp;
  let auth: string;
  let adminId: string;
  const http = () => request(t.app.getHttpServer());

  beforeEach(async () => {
    t = await createTestApp();
    const admin = await signUpStudent(t.app);
    await t.db
      .update(users)
      .set({ role: 'platform_admin' })
      .where(eq(users.id, admin.user.id));
    auth = admin.auth;
    adminId = admin.user.id;
  });
  afterEach(() => t.close());

  async function source(over: Record<string, unknown> = {}): Promise<Source> {
    const res = await http()
      .post(`${API}/sources`)
      .set('Authorization', auth)
      .send({
        url: `https://www.example-university.nl/page-${++seq}`,
        type: 'official_university',
        publisher: 'Example University',
        title: `Admissions page ${seq}`,
        confidence: 'high',
        lastVerifiedOn: day(0),
        nextVerificationDue: day(14),
        ...over,
      })
      .expect(201);
    return sourceSchema.parse(res.body);
  }

  /** A program with one application deadline, both citing `src`. */
  async function programWithDeadline(src: Source) {
    const uni = await http()
      .post(`${API}/universities`)
      .set('Authorization', auth)
      .send({
        countryCode: 'NL',
        name: `Example University ${++seq}`,
        city: 'Delft',
      })
      .expect(201);
    const program = programDetailSchema.parse(
      (
        await http()
          .post(`${API}/programs`)
          .set('Authorization', auth)
          .send({
            universityId: uni.body.id,
            name: 'MSc Example Engineering',
            degreeLevel: 'master',
            field: 'Computer Science',
            languagesOfInstruction: ['en'],
            intakeSeasons: ['autumn'],
            programUrl: 'https://www.example-university.nl/msc',
            sourceId: src.id,
          })
          .expect(201)
      ).body,
    );
    const deadline = await http()
      .post(`${API}/programs/${program.id}/deadlines`)
      .set('Authorization', auth)
      .send({
        kind: 'application',
        intakeSeason: 'autumn',
        intakeYear: 2027,
        dueOn: '2027-01-15',
        timezone: 'Europe/Amsterdam',
        sourceId: src.id,
      })
      .expect(201);
    return { program, deadlineId: deadline.body.id as string };
  }

  const getProgram = async (id: string) =>
    programDetailSchema.parse(
      (
        await http()
          .get(`${API}/programs/${id}`)
          .set('Authorization', auth)
          .expect(200)
      ).body,
    );
  const logsOf = async (sourceId: string) =>
    verificationLogSchema
      .array()
      .parse(
        (
          await http()
            .get(`${API}/sources/${sourceId}/logs`)
            .set('Authorization', auth)
            .expect(200)
        ).body,
      );
  const handlers = () =>
    new JobHandlers(
      t.app.get(DocumentAnalysisService),
      t.app.get(DocumentsService),
      t.app.get(AuthService),
      t.app.get(SourceCheckService),
      t.app.get(CatalogService),
      t.queue,
    );

  it('logs every change to a source and the facts citing it, append-only', async () => {
    const src = await source();
    const { program, deadlineId } = await programWithDeadline(src);
    const D = `${API}/programs/${program.id}/deadlines/${deadlineId}`;
    await http()
      .put(D)
      .set('Authorization', auth)
      .send({
        kind: 'application',
        intakeSeason: 'autumn',
        intakeYear: 2027,
        dueOn: '2027-02-01',
        timezone: 'Europe/Amsterdam',
        sourceId: src.id,
      })
      .expect(200);
    await http().delete(D).set('Authorization', auth).expect(204);

    const logs = await logsOf(src.id);
    const summary = logs.map((l) => `${l.entityType}:${l.action}`).reverse();
    expect(summary).toEqual([
      'source:created',
      'program:created',
      'deadline:created',
      'deadline:updated',
      'deadline:retired',
    ]);
    const update = logs.find((l) => l.action === 'updated');
    expect(update).toMatchObject({
      actorType: 'user',
      actorUserId: adminId,
      previousValue: expect.objectContaining({ dueOn: '2027-01-15' }),
      newValue: expect.objectContaining({ dueOn: '2027-02-01' }),
    });

    // History can't be rewritten or erased.
    await expect(
      t.db.update(verificationLogs).set({ note: 'edited' }),
    ).rejects.toThrow();
    await expect(t.db.delete(verificationLogs)).rejects.toThrow();
  });

  it('flags conflicting sources without choosing a value, and resolves only with a note', async () => {
    const official = await source();
    const other = await source({
      type: 'official_portal',
      publisher: 'Studielink',
    });
    const { program, deadlineId } = await programWithDeadline(official);

    const bad = await http()
      .post(`${API}/conflicts`)
      .set('Authorization', auth)
      .send({
        entityType: 'deadline',
        entityId: deadlineId,
        field: 'Application deadline',
        sourceAId: official.id,
        valueA: '2027-01-15',
        sourceBId: official.id,
        valueB: '2027-04-01',
      })
      .expect(400);
    expect(bad.body.error.details[0].path).toEqual(['sourceBId']);
    await http()
      .post(`${API}/conflicts`)
      .set('Authorization', auth)
      .send({
        entityType: 'deadline',
        entityId: program.id,
        field: 'x',
        sourceAId: official.id,
        valueA: 'a',
        sourceBId: other.id,
        valueB: 'b',
      })
      .expect(404);

    const conflict = conflictSchema.parse(
      (
        await http()
          .post(`${API}/conflicts`)
          .set('Authorization', auth)
          .send({
            entityType: 'deadline',
            entityId: deadlineId,
            field: 'Application deadline',
            sourceAId: official.id,
            valueA: '2027-01-15',
            sourceBId: other.id,
            valueB: '2027-04-01',
          })
          .expect(201)
      ).body,
    );
    expect(conflict).toMatchObject({ status: 'open', programId: program.id });

    const flagged = await getProgram(program.id);
    expect(flagged.deadlines[0]?.source.hasConflict).toBe(true);
    expect(flagged.deadlines[0]?.dueOn).toBe('2027-01-15'); // neither value silently chosen
    expect(flagged.source.hasConflict).toBe(false); // the conflict is about the deadline only

    const queue = verificationQueueSchema.parse(
      (
        await http()
          .get(`${API}/verification-queue`)
          .set('Authorization', auth)
          .expect(200)
      ).body,
    );
    expect(queue.conflicts.map((c) => c.id)).toEqual([conflict.id]);

    await http()
      .post(`${API}/conflicts/${conflict.id}/resolve`)
      .set('Authorization', auth)
      .send({ resolutionNote: ' ' })
      .expect(400);
    await http()
      .post(`${API}/conflicts/${conflict.id}/resolve`)
      .set('Authorization', auth)
      .send({
        resolutionNote:
          'University page is authoritative; Studielink shows last year.',
      })
      .expect(200);
    await http()
      .post(`${API}/conflicts/${conflict.id}/resolve`)
      .set('Authorization', auth)
      .send({ resolutionNote: 'again' })
      .expect(409);

    const after = await getProgram(program.id);
    expect(after.deadlines[0]?.source.hasConflict).toBe(false);
    expect(after.deadlines[0]?.dueOn).toBe('2027-01-15');
    const actions = (await logsOf(official.id)).map((l) => l.action);
    expect(actions).toEqual(
      expect.arrayContaining(['conflict_flagged', 'conflict_resolved']),
    );
    const audits = await t.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, conflict.id));
    expect(audits.map((a) => a.action).sort()).toEqual([
      'conflict.flagged',
      'conflict.resolved',
    ]);
  });

  it('re-verifies unchanged pages and flags changed ones without touching facts', async () => {
    const src = await source({
      lastVerifiedOn: day(-14),
      nextVerificationDue: day(1),
    });
    const { program, deadlineId } = await programWithDeadline(src);
    const checks = t.app.get(SourceCheckService);

    // Saving a source queues its baseline check straight away, so the baseline is the page the
    // admin just read (not whatever the page says days later).
    expect(t.queue.take('source.reverify')).toEqual([
      expect.objectContaining({
        payload: { sourceId: src.id },
        singletonKey: `source.reverify:${src.id}`,
      }),
    ]);

    // The scanner picks up sources due within the look-ahead window (and any without a baseline).
    await handlers().run('source.reverify-scan', {}, FIRST_TRY);
    expect(t.queue.take('source.reverify')).toEqual([
      expect.objectContaining({
        payload: { sourceId: src.id },
        singletonKey: `source.reverify:${src.id}`,
      }),
    ]);

    t.pages.respond(
      src.url,
      { ok: true, contentHash: 'h1' },
      { ok: true, contentHash: 'h1' },
      { ok: true, contentHash: 'h2' },
    );
    await handlers().run('source.reverify', { sourceId: src.id }, FIRST_TRY); // baseline
    let [row] = await t.db.select().from(sources).where(eq(sources.id, src.id));
    expect(row).toMatchObject({ contentHash: 'h1', status: 'active' });
    expect(row?.nextVerificationDue.toISOString().slice(0, 10)).toBe(day(1)); // a baseline isn't a verification

    await handlers().run('source.reverify', { sourceId: src.id }, FIRST_TRY); // unchanged
    [row] = await t.db.select().from(sources).where(eq(sources.id, src.id));
    expect(row?.nextVerificationDue.toISOString().slice(0, 10)).toBe(day(15)); // same 15-day window from today

    await handlers().run('source.reverify', { sourceId: src.id }, FIRST_TRY); // changed
    [row] = await t.db.select().from(sources).where(eq(sources.id, src.id));
    expect(row).toMatchObject({ status: 'change_detected', contentHash: 'h1' });
    const [deadline] = await t.db
      .select()
      .from(deadlines)
      .where(eq(deadlines.id, deadlineId));
    expect(deadline?.dueOn).toBe('2027-01-15'); // the fact is never rewritten by the job

    const detail = await getProgram(program.id);
    expect(detail.status).toBe('needs_reverification');
    expect(detail.deadlines[0]?.source).toMatchObject({
      isStale: true,
      status: 'change_detected',
    });
    const queue = verificationQueueSchema.parse(
      (
        await http()
          .get(`${API}/verification-queue`)
          .set('Authorization', auth)
          .expect(200)
      ).body,
    );
    expect(queue.changed.map((s) => s.id)).toEqual([src.id]);
    // A flagged source waits for an admin: no new fetch. A retried job still reports the change,
    // so its second step (flagging the programs, idempotent) can't be lost.
    expect(await checks.recheck(src.id, FIRST_TRY)).toEqual({ changed: true });

    // "Re-checked → active" is refused while the source that flagged it is still unverified: it
    // names the source, and nothing is logged or changed.
    const refused = await http()
      .post(`${API}/programs/${program.id}/reactivate`)
      .set('Authorization', auth)
      .send({ note: 'looks fine' })
      .expect(409);
    expect(refused.body.error.details.sources.map((x: { id: string }) => x.id)).toEqual([src.id]);
    expect((await getProgram(program.id)).status).toBe('needs_reverification');

    // An admin re-checks by hand: active again, fresh baseline next time.
    await http()
      .post(`${API}/sources/${src.id}/verify`)
      .set('Authorization', auth)
      .send({ nextVerificationDue: day(-1) })
      .expect(400);
    const verified = sourceSchema.parse(
      (
        await http()
          .post(`${API}/sources/${src.id}/verify`)
          .set('Authorization', auth)
          .send({
            nextVerificationDue: day(30),
            note: 'Checked: deadline unchanged, only the page layout moved.',
          })
          .expect(200)
      ).body,
    );
    expect(verified).toMatchObject({ status: 'active', isStale: false });
    [row] = await t.db.select().from(sources).where(eq(sources.id, src.id));
    expect(row?.contentHash).toBeNull();

    const actions = (await logsOf(src.id))
      .filter((l) => l.entityType === 'source')
      .map((l) => `${l.actorType}:${l.action}`);
    expect(actions.reverse()).toEqual([
      'user:created',
      'job:baseline_recorded',
      'job:verified',
      'job:change_detected',
      'user:verified',
    ]);
    const programLog = (await logsOf(src.id)).find(
      (l) => l.entityType === 'program' && l.actorType === 'job',
    );
    expect(programLog?.newValue).toEqual({ status: 'needs_reverification' });

    // Re-verifying the source does not touch the program: the admin re-checks its facts and sets
    // it active, with a note that the log keeps beside the job's entry. A note is required.
    expect((await getProgram(program.id)).status).toBe('needs_reverification');
    await http()
      .post(`${API}/programs/${program.id}/reactivate`)
      .set('Authorization', auth)
      .send({ note: '' })
      .expect(400);
    const active = programDetailSchema.parse(
      (
        await http()
          .post(`${API}/programs/${program.id}/reactivate`)
          .set('Authorization', auth)
          .send({ note: 'Requirements and deadline re-checked on the program page; unchanged.' })
          .expect(200)
      ).body,
    );
    expect(active.status).toBe('active');
    const reactivated = (await logsOf(src.id)).find(
      (l) => l.entityType === 'program' && l.actorType === 'user' && l.action === 'verified',
    );
    expect(reactivated?.newValue).toEqual({ status: 'active' });
    expect(reactivated?.note).toMatch(/re-checked/);
    expect(reactivated?.sourceId).toBe(src.id); // beside the job's flag entry, under the changed source
    const [audit] = await t.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'program.reactivated'), eq(auditLogs.entityId, program.id)));
    expect(audit?.metadata).toMatchObject({ note: expect.stringMatching(/re-checked/), sourcesChecked: [src.id] });
    // Only a flagged program can be set active this way; an edit form covers every other change.
    await http()
      .post(`${API}/programs/${program.id}/reactivate`)
      .set('Authorization', auth)
      .send({ note: 'again' })
      .expect(409);
    // Admin only, and never a hint that a program exists.
    const student = await signUpStudent(t.app);
    await http()
      .post(`${API}/programs/${program.id}/reactivate`)
      .set('Authorization', student.auth)
      .send({ note: 'nope' })
      .expect(403);
    await http()
      .post(`${API}/programs/01a2a25e-0000-7000-8000-000000000000/reactivate`)
      .set('Authorization', auth)
      .send({ note: 'missing program' })
      .expect(404);
  });

  it('retries temporary failures, then marks a source unreachable', async () => {
    const src = await source();
    const checks = t.app.get(SourceCheckService);
    t.pages.respond(src.url, {
      ok: false,
      reason: 'http',
      status: 503,
      transient: true,
    });

    await expect(checks.recheck(src.id, FIRST_TRY)).rejects.toBeInstanceOf(
      TransientCheckError,
    );
    for (let i = 1; i <= 3; i++) await checks.recheck(src.id, LAST_TRY);
    const [row] = await t.db
      .select()
      .from(sources)
      .where(eq(sources.id, src.id));
    expect(row).toMatchObject({ status: 'unreachable', checkFailures: 3 });
    const actions = (await logsOf(src.id)).map((l) => l.action);
    expect(actions.filter((a) => a === 'check_failed')).toHaveLength(2);
    expect(actions).toContain('unreachable');
  });

  it('stops checking a page whose robots.txt disallows it', async () => {
    const src = await source();
    t.pages.respond(src.url, { ok: false, reason: 'robots', transient: false });
    await t.app.get(SourceCheckService).recheck(src.id, FIRST_TRY);
    const [row] = await t.db
      .select()
      .from(sources)
      .where(eq(sources.id, src.id));
    expect(row?.status).toBe('unreachable');
    const [log] = await t.db
      .select()
      .from(verificationLogs)
      .where(
        and(
          eq(verificationLogs.entityId, src.id),
          eq(verificationLogs.action, 'unreachable'),
        ),
      );
    expect(log?.note).toMatch(/robots\.txt/);
  });

  it('is admin-only', async () => {
    const student = await signUpStudent(t.app);
    for (const path of ['/verification-queue', '/conflicts']) {
      await http()
        .get(`${API}${path}`)
        .set('Authorization', student.auth)
        .expect(403);
    }
    await http()
      .post(`${API}/conflicts`)
      .set('Authorization', student.auth)
      .send({})
      .expect(403);
  });
});
