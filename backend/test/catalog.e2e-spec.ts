import { vi } from 'vitest';
import {
  countrySchema,
  pageSchema,
  portalSchema,
  programDetailSchema,
  programSummarySchema,
  sourceSchema,
  universitySchema,
} from '@wayfare/shared';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import {
  auditLogs,
  requirements,
  sources,
  users,
} from '../src/database/schema/index.js';
import { CatalogRepository } from '../src/modules/catalog/catalog.repository.js';
import { CatalogService } from '../src/modules/catalog/catalog.service.js';
import { seedProgram as seedFullProgram } from './factories/catalog.js';
import { signUpStudent } from './factories/users.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const API = '/api/v1';
const today = new Date().toISOString().slice(0, 10);
const inDays = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

// Illustrative test data only — not verified catalog facts.
let seq = 0;
const sourceBody = (over: Record<string, unknown> = {}) => ({
  url: `https://www.example-university.de/programs/page-${++seq}`,
  type: 'official_university',
  publisher: 'Example University',
  title: 'MSc Example — admission requirements',
  confidence: 'high',
  lastVerifiedOn: today,
  nextVerificationDue: inDays(30),
  ...over,
});

describe('Catalog (e2e)', () => {
  let t: TestApp;
  const http = () => request(t.app.getHttpServer());

  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  async function signUpAdmin() {
    const { user, auth } = await signUpStudent(t.app);
    await t.db
      .update(users)
      .set({ role: 'platform_admin' })
      .where(eq(users.id, user.id));
    return { user, auth };
  }

  /** Creates a source, a university and a program; returns their ids. */
  async function seedProgram(auth: string) {
    const source = sourceSchema.parse(
      (
        await http()
          .post(`${API}/admin/sources`)
          .set('Authorization', auth)
          .send(sourceBody())
          .expect(201)
      ).body,
    );
    const uni = universitySchema.parse(
      (
        await http()
          .post(`${API}/admin/universities`)
          .set('Authorization', auth)
          .send({
            countryCode: 'DE',
            name: `Example University ${++seq}`,
            city: 'Berlin',
          })
          .expect(201)
      ).body,
    );
    const program = programDetailSchema.parse(
      (
        await http()
          .post(`${API}/admin/programs`)
          .set('Authorization', auth)
          .send({
            universityId: uni.id,
            name: 'MSc Example Informatics',
            degreeLevel: 'master',
            field: 'Computer Science',
            languagesOfInstruction: ['en'],
            durationMonths: 24,
            ects: 120,
            tuitionAmountMinor: 0,
            intakeSeasons: ['autumn'],
            programUrl: 'https://www.example-university.de/msc-informatics',
            sourceId: source.id,
          })
          .expect(201)
      ).body,
    );
    return { source, uni, program };
  }

  it('is admin-only', async () => {
    await http().get(`${API}/admin/programs`).expect(401);
    const { auth } = await signUpStudent(t.app);
    for (const path of [
      '/programs',
      '/sources',
      '/universities',
      '/countries',
      '/application-portals',
    ]) {
      const res = await http()
        .get(`${API}/admin${path}`)
        .set('Authorization', auth)
        .expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
    await http()
      .post(`${API}/admin/sources`)
      .set('Authorization', auth)
      .send(sourceBody())
      .expect(403);
  });

  it('ships Germany and the Netherlands as the MVP countries (D7)', async () => {
    const { auth } = await signUpAdmin();
    const res = await http()
      .get(`${API}/admin/countries`)
      .set('Authorization', auth)
      .expect(200);
    const list = countrySchema.array().parse(res.body);
    expect(list.map((c) => c.code).sort()).toEqual(['DE', 'NL']);
    expect(list.every((c) => c.isActiveDestination)).toBe(true);
  });

  it('validates sources and keeps one row per link', async () => {
    const { auth } = await signUpAdmin();
    const post = (body: Record<string, unknown>) =>
      http().post(`${API}/admin/sources`).set('Authorization', auth).send(body);

    const bad = await post(
      sourceBody({
        url: 'http://insecure.example.de',
        nextVerificationDue: today,
      }),
    ).expect(400);
    const paths = bad.body.error.details.map((d: { path: string[] }) =>
      d.path.join('.'),
    );
    expect(paths).toEqual(
      expect.arrayContaining(['url', 'nextVerificationDue']),
    );
    await post(
      sourceBody({
        lastVerifiedOn: inDays(2),
        nextVerificationDue: inDays(40),
      }),
    ).expect(400);

    const body = sourceBody();
    await post(body).expect(201);
    const dup = await post(body).expect(409);
    expect(dup.body.error.code).toBe('CONFLICT');
  });

  it('loads many programs with a fixed number of queries, in the order asked, dropping unknown ids', async () => {
    const admin = await signUpAdmin();
    const a = await seedFullProgram(t.app, admin.auth, { country: 'DE' });
    const b = await seedFullProgram(t.app, admin.auth, { country: 'NL' });
    const c = await seedFullProgram(t.app, admin.auth, { minCgpa: 3.5 });
    const catalog = t.app.get(CatalogService);
    const repo = t.app.get(CatalogRepository);
    const one = await Promise.all([a, b, c].map((p) => catalog.getProgram(p.program.id)));

    const spies = {
      findPrograms: vi.spyOn(repo, 'findPrograms'),
      reqs: vi.spyOn(repo, 'listRequirementsFor'),
      langs: vi.spyOn(repo, 'listLanguageRequirementsFor'),
      dates: vi.spyOn(repo, 'listDeadlinesFor'),
      single: vi.spyOn(repo, 'findProgram'),
    };
    const many = await catalog.getPrograms([
      c.program.id,
      '019b0000-0000-7000-8000-00000000dead',
      a.program.id,
      b.program.id,
      a.program.id, // repeated → once
    ]);
    expect(many.map((p) => p.id)).toEqual([c.program.id, a.program.id, b.program.id]);
    expect(many).toEqual([one[2], one[0], one[1]]);
    for (const key of ['findPrograms', 'reqs', 'langs', 'dates'] as const) {
      expect(spies[key]).toHaveBeenCalledTimes(1);
    }
    expect(spies.single).not.toHaveBeenCalled();
    expect(await catalog.getPrograms([])).toEqual([]);
  });

  it('creates a program with sourced facts and returns freshness on every fact', async () => {
    const { auth } = await signUpAdmin();
    const { source, program } = await seedProgram(auth);
    const P = `${API}/admin/programs/${program.id}`;

    await http()
      .post(`${P}/requirements`)
      .set('Authorization', auth)
      .send({
        kind: 'subject_background',
        description: 'Bachelor in computer science or a related field.',
        isMandatory: true,
        sourceId: source.id,
      })
      .expect(201);
    await http()
      .post(`${P}/language-requirements`)
      .set('Authorization', auth)
      .send({
        test: 'ielts_academic',
        minOverall: 6.5,
        minSubscores: { writing: 6 },
        sourceId: source.id,
      })
      .expect(201);
    await http()
      .post(`${P}/deadlines`)
      .set('Authorization', auth)
      .send({
        kind: 'application',
        intakeSeason: 'autumn',
        intakeYear: 2027,
        dueOn: '2027-05-31',
        timezone: 'Europe/Berlin',
        appliesTo: 'non-EU applicants',
        sourceId: source.id,
      })
      .expect(201);

    const res = await http().get(P).set('Authorization', auth).expect(200);
    const detail = programDetailSchema.parse(res.body);
    expect(detail.requirements).toHaveLength(1);
    expect(detail.languageRequirements[0]).toMatchObject({
      minOverall: 6.5,
      minSubscores: { writing: 6 },
    });
    expect(detail.deadlines[0]).toMatchObject({
      dueOn: '2027-05-31',
      timezone: 'Europe/Berlin',
    });
    for (const fact of [
      detail,
      ...detail.requirements,
      ...detail.languageRequirements,
      ...detail.deadlines,
    ]) {
      expect(fact.source).toMatchObject({
        id: source.id,
        isStale: false,
        hasConflict: false,
        url: source.url,
      });
    }
  });

  it('marks facts from a source past its re-verification date as stale (product rule #2)', async () => {
    const { auth } = await signUpAdmin();
    const stale = sourceSchema.parse(
      (
        await http()
          .post(`${API}/admin/sources`)
          .set('Authorization', auth)
          .send(
            sourceBody({
              lastVerifiedOn: '2025-01-10',
              nextVerificationDue: '2025-02-10',
            }),
          )
          .expect(201)
      ).body,
    );
    expect(stale.isStale).toBe(true);
    const { program } = await seedProgram(auth);
    await http()
      .post(`${API}/admin/programs/${program.id}/deadlines`)
      .set('Authorization', auth)
      .send({
        kind: 'application',
        intakeSeason: 'autumn',
        intakeYear: 2027,
        dueOn: '2027-01-15',
        timezone: 'Europe/Amsterdam',
        sourceId: stale.id,
      })
      .expect(201);
    const detail = programDetailSchema.parse(
      (
        await http()
          .get(`${API}/admin/programs/${program.id}`)
          .set('Authorization', auth)
          .expect(200)
      ).body,
    );
    expect(detail.deadlines[0]?.source.isStale).toBe(true);
    expect(detail.source.isStale).toBe(false);

    const list = await http()
      .get(`${API}/admin/sources?stale=true`)
      .set('Authorization', auth)
      .expect(200);
    expect(list.body.data.map((s: { id: string }) => s.id)).toEqual([stale.id]);
  });

  it('refuses facts without a current source', async () => {
    const { auth } = await signUpAdmin();
    const { source, program } = await seedProgram(auth);
    const missing = await http()
      .post(`${API}/admin/programs/${program.id}/requirements`)
      .set('Authorization', auth)
      .send({
        kind: 'other',
        description: 'x',
        isMandatory: false,
        sourceId: '01a21400-0000-7000-8000-00000000dead',
      })
      .expect(400);
    expect(missing.body.error.details[0].path).toEqual(['sourceId']);

    await http()
      .put(`${API}/admin/sources/${source.id}`)
      .set('Authorization', auth)
      .send({ ...sourceBody({ url: source.url }), status: 'retired' })
      .expect(200);
    const retired = await http()
      .post(`${API}/admin/programs/${program.id}/requirements`)
      .set('Authorization', auth)
      .send({
        kind: 'other',
        description: 'x',
        isMandatory: false,
        sourceId: source.id,
      })
      .expect(400);
    expect(retired.body.error.message).toMatch(/retired/);

    // The schema itself refuses to drop a cited source.
    await expect(
      t.db.delete(sources).where(eq(sources.id, source.id)),
    ).rejects.toThrow();
  });

  it('validates fact inputs', async () => {
    const { auth } = await signUpAdmin();
    const { source, program } = await seedProgram(auth);
    const P = `${API}/admin/programs/${program.id}`;
    const lang = await http()
      .post(`${P}/language-requirements`)
      .set('Authorization', auth)
      .send({
        test: 'ielts_academic',
        minOverall: 10,
        minSubscores: { reading: 12 },
        sourceId: source.id,
      })
      .expect(400);
    expect(
      lang.body.error.details.map((d: { path: string[] }) => d.path.join('.')),
    ).toEqual(['minOverall', 'minSubscores.reading']);
    await http()
      .post(`${P}/deadlines`)
      .set('Authorization', auth)
      .send({
        kind: 'application',
        intakeSeason: 'autumn',
        intakeYear: 2027,
        dueOn: '2027-01-15',
        timezone: 'Mars/Olympus',
        sourceId: source.id,
      })
      .expect(400);
    const tuition = await http()
      .put(P)
      .set('Authorization', auth)
      .send({
        ...program,
        universityId: program.university.id,
        sourceId: source.id,
        programUrl: program.programUrl,
        tuitionAmountMinor: 150000,
        status: 'active',
      })
      .expect(400);
    expect(
      tuition.body.error.details.map((d: { path: string[] }) => d.path[0]),
    ).toEqual(['tuitionCurrency', 'tuitionPeriod']);
  });

  it('retires facts and programs instead of deleting them', async () => {
    const { auth } = await signUpAdmin();
    const { source, uni, program } = await seedProgram(auth);
    const P = `${API}/admin/programs/${program.id}`;
    const req = await http()
      .post(`${P}/requirements`)
      .set('Authorization', auth)
      .send({
        kind: 'aps',
        description: 'APS certificate required.',
        isMandatory: true,
        sourceId: source.id,
      })
      .expect(201);

    await http()
      .delete(`${P}/requirements/${req.body.id}`)
      .set('Authorization', auth)
      .expect(204);
    await http()
      .delete(`${P}/requirements/${req.body.id}`)
      .set('Authorization', auth)
      .expect(404);
    const detail = programDetailSchema.parse(
      (await http().get(P).set('Authorization', auth).expect(200)).body,
    );
    expect(detail.requirements).toEqual([]);
    const [row] = await t.db
      .select()
      .from(requirements)
      .where(eq(requirements.id, req.body.id));
    expect(row?.retiredAt).toBeInstanceOf(Date);

    await http()
      .put(P)
      .set('Authorization', auth)
      .send({
        universityId: uni.id,
        name: program.name,
        degreeLevel: 'master',
        field: program.field,
        languagesOfInstruction: ['en'],
        intakeSeasons: ['autumn'],
        programUrl: program.programUrl,
        sourceId: source.id,
        status: 'retired',
      })
      .expect(200);
    const active = await http()
      .get(`${API}/admin/programs?status=active`)
      .set('Authorization', auth)
      .expect(200);
    expect(active.body.data).toEqual([]);
    const retired = pageSchema(programSummarySchema).parse(
      (
        await http()
          .get(`${API}/admin/programs?status=retired&country=DE`)
          .set('Authorization', auth)
          .expect(200)
      ).body,
    );
    expect(retired.data.map((p) => p.id)).toEqual([program.id]);
  });

  it('pages lists with a cursor and rejects duplicate universities', async () => {
    const { auth } = await signUpAdmin();
    for (const name of ['Uni A', 'Uni B', 'Uni C']) {
      await http()
        .post(`${API}/admin/universities`)
        .set('Authorization', auth)
        .send({ countryCode: 'NL', name, city: 'Delft' })
        .expect(201);
    }
    const dup = await http()
      .post(`${API}/admin/universities`)
      .set('Authorization', auth)
      .send({ countryCode: 'NL', name: 'Uni A', city: 'Delft' })
      .expect(409);
    expect(dup.body.error.details[0].path).toEqual(['name']);

    const first = pageSchema(universitySchema).parse(
      (
        await http()
          .get(`${API}/admin/universities?country=NL&limit=2`)
          .set('Authorization', auth)
          .expect(200)
      ).body,
    );
    expect(first.data.map((u) => u.name)).toEqual(['Uni C', 'Uni B']);
    expect(first.nextCursor).not.toBeNull();
    const second = pageSchema(universitySchema).parse(
      (
        await http()
          .get(
            `${API}/admin/universities?country=NL&limit=2&cursor=${first.nextCursor}`,
          )
          .set('Authorization', auth)
          .expect(200)
      ).body,
    );
    expect(second.data.map((u) => u.name)).toEqual(['Uni A']);
    expect(second.nextCursor).toBeNull();
    await http()
      .get(`${API}/admin/universities?limit=500`)
      .set('Authorization', auth)
      .expect(400);
  });

  it('links portals to universities and programs', async () => {
    const { auth } = await signUpAdmin();
    const { source, uni, program } = await seedProgram(auth);
    const portal = portalSchema.parse(
      (
        await http()
          .post(`${API}/admin/application-portals`)
          .set('Authorization', auth)
          .send({
            name: 'Example Portal',
            type: 'direct',
            url: 'https://apply.example-university.de',
            sourceId: source.id,
          })
          .expect(201)
      ).body,
    );
    expect(portal.source.id).toBe(source.id);
    const updated = universitySchema.parse(
      (
        await http()
          .put(`${API}/admin/universities/${uni.id}`)
          .set('Authorization', auth)
          .send({
            countryCode: 'DE',
            name: uni.name,
            city: 'Berlin',
            defaultPortalId: portal.id,
          })
          .expect(200)
      ).body,
    );
    expect(updated.defaultPortal).toEqual({
      id: portal.id,
      name: 'Example Portal',
    });
    expect(updated.programCount).toBe(1);
    const bad = await http()
      .put(`${API}/admin/universities/${uni.id}`)
      .set('Authorization', auth)
      .send({
        countryCode: 'DE',
        name: uni.name,
        city: 'Berlin',
        defaultPortalId: program.id,
      })
      .expect(400);
    expect(bad.body.error.details[0].path).toEqual(['defaultPortalId']);
  });

  it('audits every catalog change with the acting admin', async () => {
    const { user, auth } = await signUpAdmin();
    const { program } = await seedProgram(auth);
    const rows = await t.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.actorUserId, user.id)));
    expect(rows.map((r) => r.action)).toEqual(
      expect.arrayContaining([
        'source.created',
        'university.created',
        'program.created',
      ]),
    );
    expect(rows.find((r) => r.action === 'program.created')?.entityId).toBe(
      program.id,
    );
  });

  it('exposes no probability or score-like fields (product rule #1)', async () => {
    const { auth } = await signUpAdmin();
    const { program } = await seedProgram(auth);
    const res = await http()
      .get(`${API}/admin/programs/${program.id}`)
      .set('Authorization', auth)
      .expect(200);
    expect(JSON.stringify(res.body)).not.toMatch(
      /probab|chance|score"|percent/i,
    );
  });
});
