import { matchDetailSchema, matchesResponseSchema } from '@wayfare/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { programs } from '../src/database/schema/index.js';
import { signUpStudent } from './factories/users.js';
import { seedProgram, setUpStudent, signUpAdmin } from './factories/catalog.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

describe('Matching (e2e)', () => {
  let t: TestApp;
  const http = () => request(t.app.getHttpServer());
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  it('asks for plans and a degree before matching anything', async () => {
    const { auth } = await signUpStudent(t.app);
    const res = matchesResponseSchema.parse(
      (
        await http()
          .get('/api/v1/matches')
          .set('Authorization', auth)
          .expect(200)
      ).body,
    );
    expect(res).toMatchObject({ profileReady: false, matches: [] });
    expect(res.missing[0]).toMatch(/study plans/);
  });

  it('explains every verdict and buckets programs without any score', async () => {
    const admin = await signUpAdmin(t.app, t.db);
    const ok = await seedProgram(t.app, admin.auth, { minCgpa: 3 });
    const high = await seedProgram(t.app, admin.auth, { minCgpa: 3.5 });
    await seedProgram(t.app, admin.auth, { country: 'DE' });
    const student = await setUpStudent(t.app, { ielts: 7, countries: ['NL'] });

    const listRes = await http()
      .get('/api/v1/matches')
      .set('Authorization', student.auth)
      .expect(200);
    // Product rule 1 is checked on the raw response: schema.parse drops unknown keys, so a
    // stray "score" field would never show up in the parsed object.
    expect(listRes.text).not.toMatch(/probab|chance|percent|score"/i);
    const list = matchesResponseSchema.parse(listRes.body);
    expect(list.profileReady).toBe(true);
    expect(list.matches.map((m) => [m.program.id, m.bucket])).toEqual([
      [ok.program.id, 'highly_compatible'],
      [high.program.id, 'not_yet_compatible'],
    ]); // the DE program is filtered out by the student's countries
    expect(list.matches[0]?.nextDeadline?.dueOn).toMatch(/-01-15$/);
    expect(JSON.stringify(list)).not.toMatch(/probab|chance|percent|score"/i);

    const detailRes = await http()
      .get(`/api/v1/matches/${high.program.id}`)
      .set('Authorization', student.auth)
      .expect(200);
    expect(detailRes.text).not.toMatch(/probab|chance|percent|score"/i);
    expect(detailRes.headers['cache-control']).toBe('no-store');
    expect(detailRes.headers['x-content-type-options']).toBe('nosniff');
    const detail = matchDetailSchema.parse(detailRes.body);
    const grade = detail.items.find((i) => i.key !== 'english');
    expect(grade).toMatchObject({ verdict: 'does_not_meet' });
    expect(grade?.reason).toMatch(/3.21 \/ 4 is below the minimum 3.5 \/ 4/);
    expect(grade?.source.id).toBe(high.source.id);
    expect(detail.items.find((i) => i.key === 'english')?.verdict).toBe(
      'meets',
    );
  });

  it('shortlists only programs the student can apply to', async () => {
    const admin = await signUpAdmin(t.app, t.db);
    const { program } = await seedProgram(t.app, admin.auth);
    const de = await seedProgram(t.app, admin.auth, { country: 'DE' });
    const student = await setUpStudent(t.app, { countries: ['NL'] });
    await http()
      .put(`/api/v1/matches/${program.id}/shortlist`)
      .set('Authorization', student.auth)
      .expect(204);
    await http()
      .put(`/api/v1/matches/${de.program.id}/shortlist`)
      .set('Authorization', student.auth)
      .expect(404);
    const list = matchesResponseSchema.parse(
      (
        await http()
          .get('/api/v1/matches')
          .set('Authorization', student.auth)
          .expect(200)
      ).body,
    );
    expect(list.matches[0]?.shortlisted).toBe(true);
    expect(list.matches[0]?.bucket).toBe('not_yet_compatible'); // no English test yet
    await http()
      .delete(`/api/v1/matches/${program.id}/shortlist`)
      .set('Authorization', student.auth)
      .expect(204);
  });

  it('keeps a program that is being re-checked visible, with nothing confirmed', async () => {
    const admin = await signUpAdmin(t.app, t.db);
    const { program } = await seedProgram(t.app, admin.auth, { minCgpa: 3 });
    const student = await setUpStudent(t.app, { ielts: 7, countries: ['NL'] });
    await http()
      .put(`/api/v1/matches/${program.id}/shortlist`)
      .set('Authorization', student.auth)
      .expect(204);
    // What the re-verification job does when a cited page changes.
    await t.db
      .update(programs)
      .set({ status: 'needs_reverification' })
      .where(eq(programs.id, program.id));

    const list = matchesResponseSchema.parse(
      (
        await http()
          .get('/api/v1/matches')
          .set('Authorization', student.auth)
          .expect(200)
      ).body,
    );
    // Still listed and still on the student's list: it must not vanish without a word.
    expect(list.matches).toHaveLength(1);
    expect(list.matches[0]).toMatchObject({
      bucket: 'potentially_compatible',
      shortlisted: true,
      program: { status: 'needs_reverification' },
    });
    const detail = matchDetailSchema.parse(
      (
        await http()
          .get(`/api/v1/matches/${program.id}`)
          .set('Authorization', student.auth)
          .expect(200)
      ).body,
    );
    expect(detail.items.every((i) => i.verdict === 'uncertain')).toBe(true);
    expect(detail.items[0]?.reason).toMatch(/re-checking its facts/);
  });

  it('is for students only', async () => {
    const admin = await signUpAdmin(t.app, t.db);
    await http()
      .get('/api/v1/matches')
      .set('Authorization', admin.auth)
      .expect(403);
    await http().get('/api/v1/matches').expect(401);
  });
});
