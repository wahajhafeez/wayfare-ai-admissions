import type { NestExpressApplication } from '@nestjs/platform-express';
import { programDetailSchema, sourceSchema } from '@wayfare/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { Database } from '../../src/database/database.module.js';
import { users } from '../../src/database/schema/index.js';
import { signUpStudent } from './users.js';

// Illustrative test data only — not verified catalog facts.
let seq = 0;
const A = '/api/v1/admin';

export async function signUpAdmin(app: NestExpressApplication, db: Database) {
  const admin = await signUpStudent(app);
  await db
    .update(users)
    .set({ role: 'platform_admin' })
    .where(eq(users.id, admin.user.id));
  return admin;
}

/** A source + university + master's program with a CGPA rule, an IELTS minimum and a deadline. */
export async function seedProgram(
  app: NestExpressApplication,
  adminAuth: string,
  over: { country?: 'DE' | 'NL'; deadline?: string; minCgpa?: number } = {},
) {
  const http = () => request(app.getHttpServer());
  seq += 1;
  const today = new Date().toISOString().slice(0, 10);
  const source = sourceSchema.parse(
    (
      await http()
        .post(`${A}/sources`)
        .set('Authorization', adminAuth)
        .send({
          url: `https://www.example-university.test/msc-${seq}`,
          type: 'official_university',
          publisher: 'Example University',
          title: `MSc page ${seq}`,
          confidence: 'high',
          lastVerifiedOn: today,
          nextVerificationDue: new Date(Date.now() + 30 * 86_400_000)
            .toISOString()
            .slice(0, 10),
        })
        .expect(201)
    ).body,
  );
  const uni = await http()
    .post(`${A}/universities`)
    .set('Authorization', adminAuth)
    .send({
      countryCode: over.country ?? 'NL',
      name: `Example University ${seq}`,
      city: 'Delft',
    })
    .expect(201);
  const program = programDetailSchema.parse(
    (
      await http()
        .post(`${A}/programs`)
        .set('Authorization', adminAuth)
        .send({
          universityId: uni.body.id,
          name: `MSc Example ${seq}`,
          degreeLevel: 'master',
          field: 'Computer Science',
          languagesOfInstruction: ['en'],
          intakeSeasons: ['autumn'],
          programUrl: `https://www.example-university.test/msc-${seq}`,
          sourceId: source.id,
        })
        .expect(201)
    ).body,
  );
  const P = `${A}/programs/${program.id}`;
  await http()
    .post(`${P}/requirements`)
    .set('Authorization', adminAuth)
    .send({
      kind: 'min_grade',
      description: `CGPA of at least ${over.minCgpa ?? 3} out of 4`,
      isMandatory: true,
      rule: {
        type: 'min_grade',
        scheme: 'cgpa',
        minValue: over.minCgpa ?? 3,
        scale: 4,
      },
      sourceId: source.id,
    })
    .expect(201);
  await http()
    .post(`${P}/language-requirements`)
    .set('Authorization', adminAuth)
    .send({ test: 'ielts_academic', minOverall: 6.5, sourceId: source.id })
    .expect(201);
  await http()
    .post(`${P}/deadlines`)
    .set('Authorization', adminAuth)
    .send({
      kind: 'application',
      intakeSeason: 'autumn',
      intakeYear: new Date().getUTCFullYear() + 1,
      dueOn: over.deadline ?? `${new Date().getUTCFullYear() + 1}-01-15`,
      timezone: 'Europe/Amsterdam',
      sourceId: source.id,
    })
    .expect(201);
  return { source, program };
}

/** A master's applicant from Pakistan: BS CS 3.21/4, planning autumn next year. */
export async function setUpStudent(
  app: NestExpressApplication,
  opts: { ielts?: number; countries?: string[] } = {},
) {
  const http = () => request(app.getHttpServer());
  const student = await signUpStudent(app);
  const P = '/api/v1/profiles/me';
  await http()
    .put(P)
    .set('Authorization', student.auth)
    .send({
      targetDegreeLevel: 'master',
      destinationCountries: opts.countries ?? ['DE', 'NL'],
      targetIntakeYear: new Date().getUTCFullYear() + 1,
      targetIntakeSeason: 'autumn',
    })
    .expect(200);
  await http()
    .post(`${P}/education-records`)
    .set('Authorization', student.auth)
    .send({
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
    })
    .expect(201);
  if (opts.ielts !== undefined) {
    await http()
      .post(`${P}/test-scores`)
      .set('Authorization', student.auth)
      .send({
        test: 'ielts_academic',
        status: 'taken',
        overall: opts.ielts,
        testDate: '2026-05-01',
      })
      .expect(201);
  }
  return student;
}
