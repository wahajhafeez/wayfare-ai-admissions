import { profileResponseSchema } from '@wayfare/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import {
  educationRecords,
  profiles,
  users,
} from '../src/database/schema/index.js';
import { signUpStudent } from './factories/users.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const nextYear = new Date().getUTCFullYear() + 1;
const plans = {
  targetDegreeLevel: 'master',
  destinationCountries: ['DE', 'NL'],
  targetIntakeYear: nextYear,
  targetIntakeSeason: 'autumn',
};
const bachelor = {
  level: 'bachelor',
  status: 'completed',
  institution: 'COMSATS University Islamabad',
  awardingBody: 'COMSATS University Islamabad',
  fieldOfStudy: 'Computer Science',
  durationYears: 4,
  gradingScheme: 'cgpa',
  gradeValue: 3.21,
  gradeScale: 4,
  completionYear: 2022,
  completionMonth: 6,
};
const matric = {
  level: 'matric',
  status: 'completed',
  institution: 'Govt. High School',
  awardingBody: 'BISE Lahore',
  gradingScheme: 'marks',
  gradeValue: 980,
  gradeScale: 1100,
  completionYear: 2016,
};

describe('Profiles (e2e)', () => {
  let t: TestApp;
  const http = () => request(t.app.getHttpServer());
  const P = '/api/v1/profiles/me';

  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  it('requires a session and the student role', async () => {
    await http().get(P).expect(401);
    const { user, auth } = await signUpStudent(t.app);
    await t.db
      .update(users)
      .set({ role: 'platform_admin' })
      .where(eq(users.id, user.id));
    const res = await http().get(P).set('Authorization', auth).expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns an empty profile at 0% before anything is saved', async () => {
    const { auth } = await signUpStudent(t.app);
    const res = await http().get(P).set('Authorization', auth).expect(200);
    const body = profileResponseSchema.parse(res.body);
    expect(body.profile).toMatchObject({
      nationality: 'PK',
      targetDegreeLevel: null,
      destinationCountries: [],
    });
    expect(body.completeness.percent).toBe(0);
  });

  it('saves plans and recomputes completeness', async () => {
    const { auth } = await signUpStudent(t.app);
    const res = await http()
      .put(P)
      .set('Authorization', auth)
      .send(plans)
      .expect(200);
    const body = profileResponseSchema.parse(res.body);
    expect(body.profile.destinationCountries).toEqual(['DE', 'NL']);
    expect(body.completeness.items.find((i) => i.key === 'plans')?.done).toBe(
      true,
    );
    expect(
      body.completeness.items.some((i) => i.key === 'prerequisite_degree'),
    ).toBe(true);

    await http()
      .put(P)
      .set('Authorization', auth)
      .send({ ...plans, destinationCountries: ['US'] })
      .expect(400);
  });

  it('creates, updates and deletes an education record with grades kept as reported', async () => {
    const { auth } = await signUpStudent(t.app);
    const created = await http()
      .post(`${P}/education-records`)
      .set('Authorization', auth)
      .send(bachelor)
      .expect(201);
    expect(created.body).toMatchObject({
      gradeValue: 3.21,
      gradeScale: 4,
      gradingScheme: 'cgpa',
    });
    expect(typeof created.body.gradeValue).toBe('number');

    const updated = await http()
      .put(`${P}/education-records/${created.body.id}`)
      .set('Authorization', auth)
      .send({ ...bachelor, gradeValue: 3.4 })
      .expect(200);
    expect(updated.body.gradeValue).toBe(3.4);

    await http()
      .delete(`${P}/education-records/${created.body.id}`)
      .set('Authorization', auth)
      .expect(204);
    await http()
      .delete(`${P}/education-records/${created.body.id}`)
      .set('Authorization', auth)
      .expect(404);
  });

  it('completes every profile item for a master applicant (documents still to do)', async () => {
    const { auth } = await signUpStudent(t.app);
    await http().put(P).set('Authorization', auth).send(plans).expect(200);
    for (const record of [
      matric,
      {
        ...matric,
        level: 'hssc',
        institution: 'Govt. College',
        gradeValue: 1012,
        completionYear: 2018,
      },
      bachelor,
    ]) {
      await http()
        .post(`${P}/education-records`)
        .set('Authorization', auth)
        .send(record)
        .expect(201);
    }
    await http()
      .post(`${P}/test-scores`)
      .set('Authorization', auth)
      .send({
        test: 'ielts_academic',
        status: 'taken',
        overall: 6.5,
        subscores: { writing: 6 },
        testDate: '2026-09-01',
      })
      .expect(201);

    const body = profileResponseSchema.parse(
      (await http().get(P).set('Authorization', auth).expect(200)).body,
    );
    const done = Object.fromEntries(
      body.completeness.items.map((i) => [i.key, i.done]),
    );
    expect(done).toEqual({
      plans: true,
      secondary_education: true,
      higher_secondary_education: true,
      prerequisite_degree: true,
      english_test: true,
      academic_documents: false,
      english_test_report: false,
      passport_document: false,
    });
    expect(body.educationRecords.map((r) => r.level)).toEqual([
      'matric',
      'hssc',
      'bachelor',
    ]);
    expect(body.testScores[0]).toMatchObject({
      overall: 6.5,
      subscores: { writing: 6 },
    });
  });

  it('never lets a student read or change another student’s records', async () => {
    const owner = await signUpStudent(t.app);
    const other = await signUpStudent(t.app);
    const created = await http()
      .post(`${P}/education-records`)
      .set('Authorization', owner.auth)
      .send(bachelor)
      .expect(201);

    await http()
      .put(`${P}/education-records/${created.body.id}`)
      .set('Authorization', other.auth)
      .send(bachelor)
      .expect(404);
    await http()
      .delete(`${P}/education-records/${created.body.id}`)
      .set('Authorization', other.auth)
      .expect(404);
    const otherView = profileResponseSchema.parse(
      (await http().get(P).set('Authorization', other.auth)).body,
    );
    expect(otherView.educationRecords).toHaveLength(0);
  });

  it('validates input and ids', async () => {
    const { auth } = await signUpStudent(t.app);
    const bad = await http()
      .post(`${P}/education-records`)
      .set('Authorization', auth)
      .send({ ...bachelor, gradeValue: 4.5 })
      .expect(400);
    expect(JSON.stringify(bad.body.error.details)).toContain('gradeValue');
    await http()
      .put(`${P}/education-records/not-a-uuid`)
      .set('Authorization', auth)
      .send(bachelor)
      .expect(400);
    await http()
      .post(`${P}/test-scores`)
      .set('Authorization', auth)
      .send({ test: 'toefl_ibt', status: 'booked' })
      .expect(400);
  });

  it('caps qualifications per profile', async () => {
    const { auth } = await signUpStudent(t.app);
    for (let i = 0; i < 10; i++) {
      await http()
        .post(`${P}/education-records`)
        .set('Authorization', auth)
        .send(matric)
        .expect(201);
    }
    const res = await http()
      .post(`${P}/education-records`)
      .set('Authorization', auth)
      .send(matric)
      .expect(409);
    expect(res.body.error.code).toBe('LIMIT_REACHED');
  });

  it('enforces grade ≤ scale in the database too', async () => {
    const { user, auth } = await signUpStudent(t.app);
    await http().put(P).set('Authorization', auth).send(plans).expect(200);
    const [profile] = await t.db
      .select()
      .from(profiles)
      .where(eq(profiles.userId, user.id));
    await expect(
      t.db.insert(educationRecords).values({
        profileId: profile!.id,
        level: 'bachelor',
        status: 'completed',
        institution: 'X',
        awardingBody: 'X',
        gradingScheme: 'cgpa',
        gradeValue: 5,
        gradeScale: 4,
        completionYear: 2022,
      }),
    ).rejects.toThrow();
  });

  it('exposes no probability or score-like fields (product rule #1)', async () => {
    const { auth } = await signUpStudent(t.app);
    const res = await http()
      .put(P)
      .set('Authorization', auth)
      .send(plans)
      .expect(200);
    expect(JSON.stringify(res.body)).not.toMatch(
      /chance|probabilit|likelihood|score"\s*:/i,
    );
  });
});
