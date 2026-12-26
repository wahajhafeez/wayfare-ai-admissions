/**
 * Demo data for a local walkthrough: five TEST student accounts (three with a complete profile,
 * sample documents, a shortlist and a roadmap) and a small TEST-labelled catalog so matches have
 * something to show. Everything goes through the public HTTP API, exactly as the app would do it:
 * nothing is written to the database directly.
 *
 *   ADMIN_EMAIL=… ADMIN_PASSWORD='…' pnpm run demo:seed
 *
 * Needs: the API running (API_URL, default http://localhost:4000/api/v1; API_GATEWAY_SECRET when the
 * deployment sets one), MinIO reachable at the
 * presigned URL the API hands out, an existing platform_admin (pnpm run admin:create), and ideally
 * the worker running so the sample documents get their fake "AI reading".
 *
 * Safety: refuses NODE_ENV=production and any API host other than localhost unless
 * DEMO_SEED_ALLOW_REMOTE=1 is set. Every catalog fact is prefixed "TEST:" and points at
 * example-university.test — illustrative data, never verified facts (product rule 2). Re-running is
 * safe: existing accounts are signed into and only what is missing is added.
 */
import {
  authSessionResponseSchema,
  createUploadResponseSchema,
  documentListResponseSchema,
  matchesResponseSchema,
  profileResponseSchema,
  programDetailSchema,
  roadmapResponseSchema,
  sourceSchema,
  type DocumentType,
  type EducationRecordInput,
  type TestScoreInput,
} from '@wayfare/shared';
import { loadEnvFile } from '../config/env.js';

loadEnvFile();

const API = (process.env.API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');
/**
 * One password for every demo account. The default is fine on a local machine; a hosted API needs
 * DEMO_PASSWORD from env (and the repo is public, so the default is public too — whoever knows it
 * could sign in as the demo students and read whatever a visitor uploaded there).
 */
const LOCAL_DEMO_PASSWORD = 'Wayfare-demo-2026';
export const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? LOCAL_DEMO_PASSWORD;
const NEXT_YEAR = new Date().getUTCFullYear() + 1;

// ─── guard rails ────────────────────────────────────────────────────────────────

if (process.env.NODE_ENV === 'production') {
  console.error('demo:seed refuses to run with NODE_ENV=production.');
  process.exit(1);
}
const host = new URL(API).hostname;
const remote = !['localhost', '127.0.0.1', '::1'].includes(host);
if (remote && process.env.DEMO_SEED_ALLOW_REMOTE !== '1') {
  console.error(`demo:seed only targets a local API (got ${host}). Set DEMO_SEED_ALLOW_REMOTE=1 if you really mean it.`);
  process.exit(1);
}
if (remote && (DEMO_PASSWORD === LOCAL_DEMO_PASSWORD || DEMO_PASSWORD.length < 12)) {
  console.error('A hosted API needs its own DEMO_PASSWORD (12+ characters, not the local default) — the default is in the public repo.');
  process.exit(1);
}
if (remote && !API.startsWith('https://')) {
  console.error('A hosted API must be reached over https (the gateway secret travels in a header).');
  process.exit(1);
}
const adminEmail = process.env.ADMIN_EMAIL;
const adminPassword = process.env.ADMIN_PASSWORD;
if (!adminEmail || !adminPassword) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (an existing platform_admin, see pnpm run admin:create).');
  process.exit(1);
}

// ─── tiny API client ────────────────────────────────────────────────────────────

class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T = unknown>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  opts: { auth?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<T> {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.auth) headers.Authorization = opts.auth;
  // A deployed API behind API_GATEWAY_SECRET answers 404 without this header.
  if (process.env.API_GATEWAY_SECRET) headers['x-wayfare-gateway'] = process.env.API_GATEWAY_SECRET;
  const init: RequestInit = { method, headers };
  if (opts.body !== undefined && method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  const res = await fetch(`${API}${path}`, init);
  const text = await res.text();
  const json: unknown = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string } } | undefined)?.error;
    throw new ApiError(res.status, err?.code ?? 'HTTP_ERROR', `${method} ${path} → ${res.status} ${err?.code ?? ''} ${err?.message ?? text}`);
  }
  return json as T;
}

async function signIn(email: string, password: string): Promise<string> {
  const body = authSessionResponseSchema.parse(await call('POST', '/auth/sign-in', { body: { email, password } }));
  return `Bearer ${body.session.token}`;
}

/** Sign up, or sign in when the account already exists (re-runs). */
async function studentSession(fullName: string, email: string): Promise<{ auth: string; created: boolean }> {
  try {
    const body = authSessionResponseSchema.parse(
      await call('POST', '/auth/sign-up', { body: { fullName, email, password: DEMO_PASSWORD } }),
    );
    return { auth: `Bearer ${body.session.token}`, created: true };
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return { auth: await signIn(email, DEMO_PASSWORD), created: false };
    throw error;
  }
}

// ─── sample files (generated, never real documents) ────────────────────────────

/** A minimal one-page PDF whose only content is a SAMPLE label. Valid for the magic-byte check. */
function samplePdf(label: string): Blob {
  const text = `SAMPLE - Wayfare demo - ${label} - not a real document`.replace(/[()\\]/g, '');
  const stream = `BT /F1 14 Tf 40 760 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([out], { type: 'application/pdf' });
}

async function upload(
  auth: string,
  type: DocumentType,
  fileName: string,
  link: { educationRecordId?: string; testScoreId?: string } = {},
): Promise<string> {
  const file = samplePdf(fileName);
  const created = createUploadResponseSchema.parse(
    await call('POST', '/documents', {
      auth,
      body: { type, fileName, contentType: 'application/pdf', sizeBytes: file.size, ...link },
    }),
  );
  const put = await fetch(created.upload.url, { method: 'PUT', headers: created.upload.headers, body: file });
  if (!put.ok) throw new Error(`Storage PUT for ${fileName} failed: ${put.status} ${await put.text()}`);
  await call('POST', `/documents/${created.document.id}/complete`, { auth });
  return created.document.id;
}

// ─── demo people (fictional) ────────────────────────────────────────────────────

type Person = {
  fullName: string;
  email: string;
  /** How far along the demo takes them. */
  stage: 'complete' | 'partial' | 'new';
  records: EducationRecordInput[];
  test?: TestScoreInput;
  /** Index into the seeded programs, sorted by name: 0 Computer Science, 1 Informatics, 2 Software Engineering. */
  shortlist?: number;
};

const matric = (body: string, marks: number): EducationRecordInput => ({
  level: 'matric',
  status: 'completed',
  institution: `TEST School (${body})`,
  awardingBody: body,
  gradingScheme: 'marks',
  gradeValue: marks,
  gradeScale: 1100,
  completionYear: 2016,
});
const hssc = (body: string, marks: number): EducationRecordInput => ({
  level: 'hssc',
  status: 'completed',
  institution: `TEST College (${body})`,
  awardingBody: body,
  fieldOfStudy: 'Pre-Engineering',
  gradingScheme: 'marks',
  gradeValue: marks,
  gradeScale: 1100,
  completionYear: 2018,
});
const bachelor = (institution: string, field: string, cgpa: number, year = 2022): EducationRecordInput => ({
  level: 'bachelor',
  status: 'completed',
  institution,
  awardingBody: institution,
  fieldOfStudy: field,
  durationYears: 4,
  gradingScheme: 'cgpa',
  gradeValue: cgpa,
  gradeScale: 4,
  completionYear: year,
});

const PEOPLE: Person[] = [
  {
    fullName: 'Ayesha Khan (TEST)',
    email: 'ayesha.demo@example.com',
    stage: 'complete',
    records: [matric('BISE Lahore', 952), hssc('BISE Lahore', 948), bachelor('COMSATS University Islamabad', 'Computer Science', 3.21)],
    test: { test: 'ielts_academic', status: 'taken', overall: 7, subscores: { listening: 7.5, reading: 7, writing: 6.5, speaking: 7 }, testDate: '2026-05-09' },
    shortlist: 0,
  },
  {
    fullName: 'Bilal Raza (TEST)',
    email: 'bilal.demo@example.com',
    stage: 'complete',
    records: [matric('FBISE', 901), hssc('FBISE', 887), bachelor('University of the Punjab', 'Computer Science', 2.9)],
    test: { test: 'ielts_academic', status: 'taken', overall: 6, subscores: { listening: 6.5, reading: 6, writing: 5.5, speaking: 6 }, testDate: '2026-04-18' },
    shortlist: 1,
  },
  {
    fullName: 'Hira Siddiqui (TEST)',
    email: 'hira.demo@example.com',
    stage: 'complete',
    records: [matric('BISE Karachi', 980), hssc('BISE Karachi', 962), bachelor('NED University', 'Software Engineering', 3.6, 2023)],
    test: { test: 'ielts_academic', status: 'booked', testDate: `${NEXT_YEAR}-01-24` },
    shortlist: 2,
  },
  {
    fullName: 'Usman Tariq (TEST)',
    email: 'usman.demo@example.com',
    stage: 'partial',
    records: [bachelor('UET Lahore', 'Electrical Engineering', 3.05)],
  },
  { fullName: 'Sana Malik (TEST)', email: 'sana.demo@example.com', stage: 'new', records: [] },
];

// ─── TEST catalog (admin) ───────────────────────────────────────────────────────

type SeededProgram = { id: string; name: string };

async function seedCatalog(adminAuth: string): Promise<SeededProgram[]> {
  const A = '/admin';
  const existing = (await call<{ data: { id: string; name: string }[] }>('GET', `${A}/programs?limit=100`, { auth: adminAuth })).data.filter(
    (p) => p.name.startsWith('TEST:'),
  );
  const byName = (a: SeededProgram, b: SeededProgram) => a.name.localeCompare(b.name);
  if (existing.length >= 3) {
    console.log(`Catalog: ${existing.length} TEST programs already there, kept.`);
    return existing.sort(byName).slice(0, 3);
  }

  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const source = async (slug: string, title: string, publisher: string) => {
    const url = `https://www.example-university.test/${slug}`;
    try {
      return sourceSchema.parse(
        await call('POST', `${A}/sources`, {
          auth: adminAuth,
          body: { url, type: 'official_university', publisher, title, confidence: 'high', lastVerifiedOn: today, nextVerificationDue: due },
        }),
      );
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 409)) throw error;
      // Same link already cited (a re-run after a partial failure): use that source.
      const page = await call<{ data: unknown[] }>('GET', `${A}/sources?limit=100`, { auth: adminAuth });
      const found = page.data.map((row) => sourceSchema.parse(row)).find((src) => src.url === url);
      if (!found) throw error;
      return found;
    }
  };

  const specs = [
    { country: 'NL', uni: 'TEST: Example University of Delft', city: 'Delft', name: 'TEST: MSc Computer Science', field: 'Computer Science', minCgpa: 3, ielts: 6.5, deadline: `${NEXT_YEAR}-01-15`, tz: 'Europe/Amsterdam' },
    { country: 'NL', uni: 'TEST: Example University of Amsterdam', city: 'Amsterdam', name: 'TEST: MSc Software Engineering', field: 'Software Engineering', minCgpa: 3.5, ielts: 6.5, deadline: `${NEXT_YEAR}-04-01`, tz: 'Europe/Amsterdam' },
    { country: 'DE', uni: 'TEST: Example Technical University', city: 'Munich', name: 'TEST: MSc Informatics', field: 'Computer Science', minCgpa: 2.5, ielts: 6.5, deadline: `${NEXT_YEAR}-05-31`, tz: 'Europe/Berlin' },
  ] as const;

  const programs: SeededProgram[] = [];
  for (const [i, s] of specs.entries()) {
    const src = await source(`demo/msc-${i + 1}`, `${s.name} page`, s.uni);
    const uni = await call<{ id: string }>('POST', `${A}/universities`, {
      auth: adminAuth,
      body: { countryCode: s.country, name: s.uni, city: s.city },
    });
    const program = programDetailSchema.parse(
      await call('POST', `${A}/programs`, {
        auth: adminAuth,
        body: {
          universityId: uni.id,
          name: s.name,
          degreeLevel: 'master',
          field: s.field,
          languagesOfInstruction: ['en'],
          intakeSeasons: ['autumn'],
          programUrl: `https://www.example-university.test/demo/msc-${i + 1}`,
          sourceId: src.id,
        },
      }),
    );
    const P = `${A}/programs/${program.id}`;
    await call('POST', `${P}/requirements`, {
      auth: adminAuth,
      body: {
        kind: 'min_grade',
        description: `TEST: CGPA of at least ${s.minCgpa} out of 4`,
        isMandatory: true,
        rule: { type: 'min_grade', scheme: 'cgpa', minValue: s.minCgpa, scale: 4 },
        sourceId: src.id,
      },
    });
    await call('POST', `${P}/language-requirements`, {
      auth: adminAuth,
      body: { test: 'ielts_academic', minOverall: s.ielts, minSubscores: { writing: 6 }, sourceId: src.id },
    });
    await call('POST', `${P}/deadlines`, {
      auth: adminAuth,
      body: { kind: 'application', intakeSeason: 'autumn', intakeYear: NEXT_YEAR, dueOn: s.deadline, timezone: s.tz, sourceId: src.id },
    });
    programs.push({ id: program.id, name: program.name });
    console.log(`Catalog: ${program.name} (${s.country})`);

    if (i === 0) {
      // One TEST attestation step + rule so the roadmap has a Pakistan step to show.
      const steps = await call<{ id: string; title: string }[]>('GET', `${A}/attestation-steps`, { auth: adminAuth });
      if (!steps.some((st) => st.title.startsWith('TEST:'))) {
        const step = await call<{ id: string }>('POST', `${A}/attestation-steps`, {
          auth: adminAuth,
          body: {
            authority: 'hec',
            title: 'TEST: HEC degree attestation',
            why: 'TEST data: most universities ask for an HEC-attested degree and transcript from Pakistani applicants.',
            requiredDocuments: ['Original degree', 'Transcript', 'CNIC'],
            processingDaysMin: 10,
            processingDaysMax: 20,
            sourceId: src.id,
          },
        });
        await call('POST', `${A}/attestation-rules`, {
          auth: adminAuth,
          body: { stepId: step.id, conditions: {}, sequence: 1, dependsOnStepIds: [] },
        });
        console.log('Catalog: TEST attestation step + rule');
      }
    }
  }
  return programs.sort(byName);
}

// ─── students ───────────────────────────────────────────────────────────────────

async function seedPerson(p: Person, programs: SeededProgram[]): Promise<string> {
  const { auth, created } = await studentSession(p.fullName, p.email);
  const notes: string[] = [created ? 'created' : 'existed'];
  if (p.stage === 'new') return `${p.email}: ${notes.join(', ')} — nothing else on purpose`;

  const P = '/profiles/me';
  await call('PUT', P, {
    auth,
    body: { targetDegreeLevel: 'master', destinationCountries: ['DE', 'NL'], targetIntakeYear: NEXT_YEAR, targetIntakeSeason: 'autumn' },
  });
  let me = profileResponseSchema.parse(await call('GET', P, { auth }));
  for (const record of p.records) {
    if (me.educationRecords.some((r) => r.level === record.level)) continue;
    await call('POST', `${P}/education-records`, { auth, body: record });
  }
  if (p.test && me.testScores.length === 0) await call('POST', `${P}/test-scores`, { auth, body: p.test });
  me = profileResponseSchema.parse(await call('GET', P, { auth }));
  notes.push(`${me.educationRecords.length} qualifications`, p.test ? `IELTS ${p.test.status}` : 'no test');
  if (p.stage === 'partial') return `${p.email}: ${notes.join(', ')} (no documents on purpose)`;

  // Documents: one per qualification, the test report when taken, a passport. Linked, so the
  // completeness checklist fills; then the fake AI reading is requested for the bachelor's transcript.
  // Storage trouble (MinIO down, wrong S3_ENDPOINT) is reported per account, not fatal.
  try {
    const docs = documentListResponseSchema.parse(await call('GET', '/documents', { auth })).documents;
    const has = (pred: (d: (typeof docs)[number]) => boolean) => docs.some((d) => d.status !== 'rejected' && pred(d));
    let uploaded = 0;
    let transcriptId: string | undefined;
    for (const r of me.educationRecords) {
      if (has((d) => d.educationRecordId === r.id)) continue;
      const kind = r.level === 'bachelor' ? 'transcript' : 'degree_certificate';
      const id = await upload(auth, kind, `${r.level}-${kind}.pdf`, { educationRecordId: r.id });
      if (r.level === 'bachelor') transcriptId = id;
      uploaded += 1;
    }
    const taken = me.testScores.find((s) => s.status === 'taken');
    if (taken && !has((d) => d.type === 'english_test_report')) {
      await upload(auth, 'english_test_report', 'ielts-test-report.pdf', { testScoreId: taken.id });
      uploaded += 1;
    }
    if (!has((d) => d.type === 'passport')) {
      await upload(auth, 'passport', 'passport.pdf');
      uploaded += 1;
    }
    notes.push(`${uploaded} documents uploaded`);
    if (transcriptId) {
      await call('POST', `/documents/${transcriptId}/analyze`, { auth, body: { consent: true } }).catch((e: unknown) =>
        notes.push(`analysis not requested (${e instanceof ApiError ? e.code : String(e)})`),
      );
    }
  } catch (error) {
    notes.push(`DOCUMENTS FAILED: ${error instanceof Error ? error.message : String(error)}`);
  }

  // Shortlist → test payment → roadmap → one task in progress.
  if (p.shortlist !== undefined && programs[p.shortlist]) {
    const target = programs[p.shortlist]!;
    const matches = matchesResponseSchema.parse(await call('GET', '/matches', { auth }));
    if (matches.matches.some((m) => m.program.id === target.id)) {
      await call('PUT', `/matches/${target.id}/shortlist`, { auth });
      notes.push(`shortlisted "${target.name}"`);
      const owned = await call<{ hasAssessment: boolean }>('GET', '/billing/assessment', { auth });
      if (!owned.hasAssessment) {
        const payment = await call<{ id: string; status: string }>('POST', '/billing/assessment/checkout', {
          auth,
          headers: { 'Idempotency-Key': `demo-seed-${p.email}` },
        });
        if (payment.status !== 'paid') await call('POST', `/billing/assessment/test-payments/${payment.id}/complete`, { auth });
        notes.push('test assessment paid');
      }
      const roadmap = roadmapResponseSchema.parse(await call('POST', '/roadmap', { auth }));
      const first = roadmap.roadmap?.tasks.find((t) => t.status === 'todo');
      if (first) await call('PATCH', `/roadmap/tasks/${first.id}`, { auth, body: { status: 'in_progress' } });
      notes.push(`roadmap with ${roadmap.roadmap?.tasks.length ?? 0} tasks`);
    } else {
      notes.push(`"${target.name}" is not among this profile's matches, so no shortlist`);
    }
  }
  return `${p.email}: ${notes.join(', ')}`;
}

async function main() {
  console.log(`Seeding demo data through ${API}`);
  const adminAuth = await signIn(adminEmail!, adminPassword!);
  const programs = await seedCatalog(adminAuth);
  const lines: string[] = [];
  for (const p of PEOPLE) lines.push(await seedPerson(p, programs));
  console.log(
    remote
      ? '\nDemo accounts (password: the DEMO_PASSWORD you set)'
      : '\nDemo accounts (password for all: ' + DEMO_PASSWORD + ')',
  );
  for (const l of lines) console.log('  ' + l);
  console.log('\nEverything above is TEST data: fictional people, generated sample PDFs, example-university.test sources.');
}

await main();
