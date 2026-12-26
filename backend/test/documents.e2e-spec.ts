import {
  createUploadResponseSchema,
  documentListResponseSchema,
  profileResponseSchema,
} from '@wayfare/shared';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { auditLogs, documents, users } from '../src/database/schema/index.js';
import { DocumentsService } from '../src/modules/documents/documents.service.js';
import { signUpStudent } from './factories/users.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const PDF = new TextEncoder().encode(
  '%PDF-1.7\n1 0 obj << >> endobj\ntrailer\n%%EOF\n',
);
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
]);
const HTML = new TextEncoder().encode('<html><script>alert(1)</script></html>');

const passport = (bytes: Uint8Array, contentType = 'application/pdf') => ({
  type: 'passport',
  fileName: 'passport.pdf',
  contentType,
  sizeBytes: bytes.byteLength,
});

describe('Documents (e2e)', () => {
  let t: TestApp;
  const http = () => request(t.app.getHttpServer());
  const D = '/api/v1/documents';

  /** Full happy path: ask for a signed URL, "PUT" the bytes, then complete. */
  const upload = async (
    auth: string,
    body: Record<string, unknown>,
    bytes: Uint8Array,
  ) => {
    const created = createUploadResponseSchema.parse(
      (await http().post(D).set('Authorization', auth).send(body).expect(201))
        .body,
    );
    const key = t.storage.presignedPuts.at(-1)!.key;
    t.storage.simulateUpload(key, bytes);
    return {
      id: created.document.id,
      key,
      complete: () =>
        http()
          .post(`${D}/${created.document.id}/complete`)
          .set('Authorization', auth),
    };
  };

  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  it('requires a session and the student role', async () => {
    await http().get(D).expect(401);
    const { user, auth } = await signUpStudent(t.app);
    await t.db
      .update(users)
      .set({ role: 'platform_admin' })
      .where(eq(users.id, user.id));
    await http().get(D).set('Authorization', auth).expect(403);
  });

  it('issues a signed upload with a server-generated key and the declared size', async () => {
    const { auth } = await signUpStudent(t.app);
    const res = await http()
      .post(D)
      .set('Authorization', auth)
      .send({ ...passport(PDF), fileName: '../../evil.pdf' })
      .expect(201);
    const body = createUploadResponseSchema.parse(res.body);
    expect(body.document).toMatchObject({
      status: 'pending_upload',
      fileName: 'evil.pdf',
      type: 'passport',
    });
    expect(body.upload.headers).toEqual({ 'content-type': 'application/pdf' });
    const put = t.storage.presignedPuts.at(-1)!;
    expect(put.key).toMatch(/^documents\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/);
    expect(put.key).not.toContain('evil');
    expect(put.contentLength).toBe(PDF.byteLength);
  });

  it('rejects disallowed types and sizes before issuing a URL', async () => {
    const { auth } = await signUpStudent(t.app);
    await http()
      .post(D)
      .set('Authorization', auth)
      .send(passport(PDF, 'text/html'))
      .expect(400);
    await http()
      .post(D)
      .set('Authorization', auth)
      .send({ ...passport(PDF), sizeBytes: 11 * 1024 * 1024 })
      .expect(400);
    expect(t.storage.presignedPuts).toHaveLength(0);
  });

  it('completes a verified upload: stores sha256, lists it, offers a download, audits it', async () => {
    const { user, auth } = await signUpStudent(t.app);
    const u = await upload(auth, passport(PDF), PDF);

    await http()
      .get(D)
      .set('Authorization', auth)
      .expect(200)
      .expect(({ body }) => {
        expect(body.documents).toHaveLength(0); // pending uploads aren't listed
      });

    const done = await u.complete().expect(200);
    expect(done.body).toMatchObject({
      status: 'uploaded',
      contentType: 'application/pdf',
    });
    const [row] = await t.db
      .select()
      .from(documents)
      .where(eq(documents.id, u.id));
    expect(row?.sha256).toMatch(/^[0-9a-f]{64}$/);

    await u.complete().expect(200); // idempotent

    const list = documentListResponseSchema.parse(
      (await http().get(D).set('Authorization', auth).expect(200)).body,
    );
    expect(list.documents.map((d) => d.id)).toEqual([u.id]);

    const dl = await http()
      .get(`${D}/${u.id}/download-url`)
      .set('Authorization', auth)
      .expect(200);
    expect(dl.body.url).toContain('download=1');

    const actions = (
      await t.db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.actorUserId, user.id))
    ).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'document.upload_started',
        'document.uploaded',
        'document.downloaded',
      ]),
    );
  });

  it('trusts the bytes, not the label: a PNG declared as JPEG is stored as PNG', async () => {
    const { auth } = await signUpStudent(t.app);
    const u = await upload(
      auth,
      { ...passport(PNG, 'image/jpeg'), fileName: 'scan.jpg' },
      PNG,
    );
    const res = await u.complete().expect(200);
    expect(res.body.contentType).toBe('image/png');
  });

  it('rejects a disguised file and deletes it from storage', async () => {
    const { auth } = await signUpStudent(t.app);
    const u = await upload(auth, passport(HTML), HTML);
    const res = await u.complete().expect(422);
    expect(res.body.error.code).toBe('UNSUPPORTED_FILE');
    expect(t.storage.objects.has(u.key)).toBe(false);
    expect(t.storage.objects.has(`${u.key}.verified`)).toBe(false);
    const [row] = await t.db
      .select()
      .from(documents)
      .where(eq(documents.id, u.id));
    expect(row?.status).toBe('rejected');
    await http()
      .get(`${D}/${u.id}/download-url`)
      .set('Authorization', auth)
      .expect(404);
  });

  it('rejects a size mismatch and reports a missing upload', async () => {
    const { auth } = await signUpStudent(t.app);
    const created = await http()
      .post(D)
      .set('Authorization', auth)
      .send(passport(PDF))
      .expect(201);
    const missing = await http()
      .post(`${D}/${created.body.document.id}/complete`)
      .set('Authorization', auth)
      .expect(409);
    expect(missing.body.error.code).toBe('UPLOAD_INCOMPLETE');

    const u = await upload(
      auth,
      { ...passport(PDF), sizeBytes: PDF.byteLength + 5 },
      PDF,
    );
    await u.complete().expect(422);
  });

  it('keeps every document private to its owner', async () => {
    const owner = await signUpStudent(t.app);
    const other = await signUpStudent(t.app);
    const u = await upload(owner.auth, passport(PDF), PDF);
    await u.complete().expect(200);

    await http()
      .get(`${D}/${u.id}`)
      .set('Authorization', other.auth)
      .expect(404);
    await http()
      .get(`${D}/${u.id}/download-url`)
      .set('Authorization', other.auth)
      .expect(404);
    await http()
      .post(`${D}/${u.id}/complete`)
      .set('Authorization', other.auth)
      .expect(404);
    await http()
      .delete(`${D}/${u.id}`)
      .set('Authorization', other.auth)
      .expect(404);
    // Kept, but only as the verified copy: the key the upload link was signed for is gone.
    expect(t.storage.objects.has(`${u.key}.verified`)).toBe(true);
    expect(t.storage.objects.has(u.key)).toBe(false);
  });

  it('leaves nothing behind when verification fails half-way, and lets a retry work', async () => {
    const { auth } = await signUpStudent(t.app);
    const u = await upload(auth, passport(PDF), PDF);
    // Storage trouble right after the copy was made.
    const read = t.storage.read.bind(t.storage);
    t.storage.read = async () => {
      throw new Error('storage blip');
    };
    await u.complete().expect(500);
    t.storage.read = read;
    expect(t.storage.objects.has(`${u.key}.verified`)).toBe(false); // no orphaned copy
    expect(t.storage.objects.has(u.key)).toBe(true); // the upload is still there to retry
    await u.complete().expect(200);
    expect([...t.storage.objects.keys()]).toEqual([`${u.key}.verified`]);
  });

  it('lets only one request verify an upload, and deletes both keys with the document', async () => {
    const { auth } = await signUpStudent(t.app);
    const u = await upload(auth, passport(PDF), PDF);
    // Another request already claimed this upload (its key now names the verified copy).
    await t.db
      .update(documents)
      .set({ storageKey: `${u.key}.verified` })
      .where(eq(documents.id, u.id));
    const busy = await u.complete().expect(409);
    expect(busy.body.error.message).toMatch(/still being checked/);

    // The claiming request died minutes ago: the next call takes over and finishes the check.
    const dead = await upload(auth, passport(PDF), PDF);
    await t.db
      .update(documents)
      .set({
        storageKey: `${dead.key}.verified`,
        updatedAt: new Date(Date.now() - 6 * 60_000),
      })
      .where(eq(documents.id, dead.id));
    await dead.complete().expect(200);
    expect(t.storage.objects.has(`${dead.key}.verified`)).toBe(true);
    await http()
      .delete(`${D}/${dead.id}`)
      .set('Authorization', auth)
      .expect(204);

    // Deleting removes the upload key and the verified copy, whichever the row points at.
    t.storage.simulateUpload(`${u.key}.verified`, PDF);
    await http().delete(`${D}/${u.id}`).set('Authorization', auth).expect(204);
    expect(t.storage.objects.size).toBe(0);
  });

  it('lets exactly one of two simultaneous take-overs win, and fences off a slow claimant', async () => {
    const { auth } = await signUpStudent(t.app);
    const stale = async () => {
      const u = await upload(auth, passport(PDF), PDF);
      await t.db
        .update(documents)
        .set({
          storageKey: `${u.key}.verified`,
          updatedAt: new Date(Date.now() - 6 * 60_000),
        })
        .where(eq(documents.id, u.id));
      return u;
    };

    // Two requests take over the same dead claim at once (double click / client retry).
    const a = await stale();
    const codes = (await Promise.all([a.complete(), a.complete()]))
      .map((r) => r.status)
      .sort((x, y) => x - y);
    expect([
      [200, 200],
      [200, 409],
    ]).toContainEqual(codes);
    const [rowA] = await t.db
      .select()
      .from(documents)
      .where(eq(documents.id, a.id));
    expect(rowA).toMatchObject({
      status: 'uploaded',
      storageKey: `${a.key}.verified`,
    });
    const kept = t.storage.objects.get(`${a.key}.verified`);
    expect(kept && Buffer.from(kept).equals(Buffer.from(PDF))).toBe(true);

    // A claimant that is slow but alive: while it reads the copy, another request takes the
    // claim over. Its final write must match nothing: it marks nothing and deletes nothing.
    const b = await upload(auth, passport(PDF), PDF);
    const read = t.storage.read.bind(t.storage);
    t.storage.read = async (key: string) => {
      await t.db
        .update(documents)
        .set({ updatedAt: new Date(Date.now() + 1000) }) // what a take-over does
        .where(eq(documents.id, b.id));
      return read(key);
    };
    await b.complete().expect(409);
    t.storage.read = read;
    const [rowB] = await t.db
      .select()
      .from(documents)
      .where(eq(documents.id, b.id));
    expect(rowB?.status).toBe('pending_upload'); // still the new claimant's to finish
    expect(t.storage.objects.has(`${b.key}.verified`)).toBe(true);
    expect(t.storage.objects.has(b.key)).toBe(true);
  });

  it('still answers "rejected" when the file can\'t be deleted, and cleans up later', async () => {
    const { auth } = await signUpStudent(t.app);
    const failing = async (run: () => Promise<unknown>) => {
      const del = t.storage.delete.bind(t.storage);
      t.storage.delete = async () => {
        throw new Error('storage blip');
      };
      try {
        await run();
      } finally {
        t.storage.delete = del;
      }
    };

    // Storage fails exactly when the rejected file should be removed: the student still gets the
    // real answer and the rejection is on record.
    const u = await upload(auth, passport(HTML), HTML);
    await failing(() => u.complete().expect(422));
    expect(t.storage.objects.size).toBeGreaterThan(0); // left behind for now
    const audits = await t.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, u.id));
    expect(audits.map((a) => a.action)).toContain('document.rejected');
    // The next call removes what was left.
    await u.complete().expect(422);
    expect(t.storage.objects.size).toBe(0);

    // And if the student never comes back, the maintenance job does it.
    const v = await upload(auth, passport(HTML), HTML);
    await failing(() => v.complete().expect(422));
    expect(t.storage.objects.size).toBeGreaterThan(0);
    const service = t.app.get(DocumentsService);
    expect(await service.discardAbandonedUploads()).toBe(0); // not old enough yet
    expect(
      await service.discardAbandonedUploads(
        new Date(Date.now() + 2 * 3_600_000),
      ),
    ).toBeGreaterThanOrEqual(1);
    expect(t.storage.objects.size).toBe(0);
  });

  it('ignores a file swapped in through the still-valid upload link', async () => {
    const { auth } = await signUpStudent(t.app);
    const u = await upload(auth, passport(PDF), PDF);
    await u.complete().expect(200);
    // The signed PUT link outlives /complete; a second PUT lands on the old key only.
    t.storage.simulateUpload(u.key, new TextEncoder().encode('MZ not a pdf'));
    const kept = t.storage.objects.get(`${u.key}.verified`);
    expect(kept && Buffer.from(kept).equals(Buffer.from(PDF))).toBe(true);
    const [row] = await t.db
      .select()
      .from(documents)
      .where(eq(documents.id, u.id));
    expect(row?.storageKey).toBe(`${u.key}.verified`);
  });

  it('only links to the caller’s own qualifications', async () => {
    const owner = await signUpStudent(t.app);
    const other = await signUpStudent(t.app);
    const record = await http()
      .post('/api/v1/profiles/me/education-records')
      .set('Authorization', owner.auth)
      .send({
        level: 'matric',
        status: 'completed',
        institution: 'X',
        awardingBody: 'BISE Lahore',
        gradingScheme: 'division',
        division: 'first',
        completionYear: 2016,
      })
      .expect(201);
    const body = {
      type: 'transcript',
      educationRecordId: record.body.id,
      fileName: 't.pdf',
      contentType: 'application/pdf',
      sizeBytes: 100,
    };
    await http()
      .post(D)
      .set('Authorization', other.auth)
      .send(body)
      .expect(404);
    await http()
      .post(D)
      .set('Authorization', owner.auth)
      .send(body)
      .expect(201);
  });

  it('delete removes the file now and keeps an audit trail', async () => {
    const { user, auth } = await signUpStudent(t.app);
    const u = await upload(auth, passport(PDF), PDF);
    await u.complete().expect(200);
    await http().delete(`${D}/${u.id}`).set('Authorization', auth).expect(204);

    expect(t.storage.objects.has(u.key)).toBe(false);
    await http().get(`${D}/${u.id}`).set('Authorization', auth).expect(404);
    const [row] = await t.db
      .select()
      .from(documents)
      .where(eq(documents.id, u.id));
    expect(row?.deletedAt).toBeInstanceOf(Date);
    const deleted = await t.db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.actorUserId, user.id),
          eq(auditLogs.action, 'document.deleted'),
        ),
      );
    expect(deleted).toHaveLength(1);
  });

  it('feeds documents into profile completeness', async () => {
    const { auth } = await signUpStudent(t.app);
    const record = await http()
      .post('/api/v1/profiles/me/education-records')
      .set('Authorization', auth)
      .send({
        level: 'matric',
        status: 'completed',
        institution: 'X',
        awardingBody: 'BISE Lahore',
        gradingScheme: 'division',
        division: 'first',
        completionYear: 2016,
      })
      .expect(201);

    const before = profileResponseSchema.parse(
      (await http().get('/api/v1/profiles/me').set('Authorization', auth)).body,
    );
    const transcript = await upload(
      auth,
      {
        type: 'transcript',
        educationRecordId: record.body.id,
        fileName: 'm.pdf',
        contentType: 'application/pdf',
        sizeBytes: PDF.byteLength,
      },
      PDF,
    );
    await transcript.complete().expect(200);
    await (await upload(auth, passport(PDF), PDF)).complete().expect(200);
    const after = profileResponseSchema.parse(
      (await http().get('/api/v1/profiles/me').set('Authorization', auth)).body,
    );

    const doneIn = (c: typeof before) =>
      Object.fromEntries(c.completeness.items.map((i) => [i.key, i.done]));
    expect(doneIn(before)).toMatchObject({
      academic_documents: false,
      passport_document: false,
    });
    expect(doneIn(after)).toMatchObject({
      academic_documents: true,
      passport_document: true,
    });
    expect(after.completeness.percent).toBeGreaterThan(
      before.completeness.percent,
    );
  });

  it('caps documents per student', async () => {
    const { auth } = await signUpStudent(t.app);
    for (let i = 0; i < 30; i++)
      await http()
        .post(D)
        .set('Authorization', auth)
        .send(passport(PDF))
        .expect(201);
    const res = await http()
      .post(D)
      .set('Authorization', auth)
      .send(passport(PDF))
      .expect(409);
    expect(res.body.error.code).toBe('LIMIT_REACHED');
  });

  it('limits /complete per user, not per address', async () => {
    const a = await signUpStudent(t.app);
    const b = await signUpStudent(t.app);
    const missing = '019b0000-0000-7000-8000-000000000000';
    // Every call counts, even one that ends in 404: the guard runs before the handler.
    for (let i = 0; i < 30; i += 1)
      await http()
        .post(`${D}/${missing}/complete`)
        .set('Authorization', a.auth)
        .expect(404);
    const limited = await http()
      .post(`${D}/${missing}/complete`)
      .set('Authorization', a.auth)
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    // Same address (supertest), other user: not affected.
    await http()
      .post(`${D}/${missing}/complete`)
      .set('Authorization', b.auth)
      .expect(404);
  });

  it('stops the maintenance sweep at its time budget and after repeated failures', async () => {
    const { auth } = await signUpStudent(t.app);
    // Three rejected uploads whose files could not be removed at rejection time.
    const del = t.storage.delete.bind(t.storage);
    t.storage.delete = async () => {
      throw new Error('storage down');
    };
    for (let i = 0; i < 3; i += 1) {
      const u = await upload(auth, passport(HTML), HTML);
      await u.complete().expect(422);
    }
    const before = t.storage.objects.size;
    expect(before).toBeGreaterThanOrEqual(3);
    const service = t.app.get(DocumentsService);
    const later = new Date(Date.now() + 2 * 3_600_000);

    // Budget already spent: nothing is attempted, nothing is removed.
    let ticks = 0;
    const clock = () => (ticks++ === 0 ? 0 : 10 * 60_000);
    expect(
      await service.discardAbandonedUploads(later, 200, { budgetMs: 5 * 60_000, clock }),
    ).toBe(0);
    expect(t.storage.objects.size).toBe(before);

    // Storage still down: the loop gives up after one failure instead of grinding on.
    let attempts = 0;
    t.storage.delete = async () => {
      attempts += 1;
      throw new Error('storage down');
    };
    expect(
      await service.discardAbandonedUploads(later, 200, { maxConsecutiveFailures: 1 }),
    ).toBe(0);
    expect(attempts).toBeLessThanOrEqual(2); // the first row's keys only, then stop

    // Storage back: the next run clears everything.
    t.storage.delete = del;
    expect(await service.discardAbandonedUploads(later)).toBeGreaterThanOrEqual(3);
    expect(t.storage.objects.size).toBe(0);
  });

  it('does not let rows that always fail block the rows behind them', async () => {
    const { auth } = await signUpStudent(t.app);
    const del = t.storage.delete.bind(t.storage);
    t.storage.delete = async () => {
      throw new Error('storage down');
    };
    const poison: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      const u = await upload(auth, passport(HTML), HTML);
      await u.complete().expect(422);
      poison.push(u.key);
    }
    const healthy = await upload(auth, passport(HTML), HTML);
    await healthy.complete().expect(422);
    // Only the poison keys keep failing from now on.
    t.storage.delete = async (key: string) => {
      if (poison.some((k) => key.startsWith(k))) throw new Error('key corrupted');
      return del(key);
    };
    const service = t.app.get(DocumentsService);
    const later = new Date(Date.now() + 2 * 3_600_000);
    // Failure cap of 1: the first poison row stops this run, and is pushed back by being touched…
    expect(await service.discardAbandonedUploads(later, 200, { maxConsecutiveFailures: 1 })).toBe(0);
    // …so the next runs reach the healthy row instead of hitting the same poison row again.
    expect(await service.discardAbandonedUploads(later, 200, { maxConsecutiveFailures: 1 })).toBe(0);
    expect(await service.discardAbandonedUploads(later, 200, { maxConsecutiveFailures: 1 })).toBe(1);
    expect(t.storage.objects.has(`${healthy.key}`) || t.storage.objects.has(`${healthy.key}.verified`)).toBe(false);
    t.storage.delete = del;
  });
});
