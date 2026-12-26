import { Controller, Get } from '@nestjs/common';
import {
  apiErrorSchema,
  authSessionResponseSchema,
  meResponseSchema,
} from '@wayfare/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { Roles } from '../src/common/decorators/auth.decorators.js';
import { auditLogs, sessions, signInFailures, users } from '../src/database/schema/index.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

@Controller('test-admin-only')
class AdminOnlyController {
  @Roles('platform_admin')
  @Get()
  ok() {
    return { ok: true };
  }
}

const validUser = {
  fullName: 'Bilal Raza',
  email: 'Bilal@Example.com',
  password: 'correct horse battery staple',
};

describe('Auth + RBAC (e2e)', () => {
  let t: TestApp;
  const http = () => request(t.app.getHttpServer());

  const signUp = async (body = validUser) => {
    const res = await http()
      .post('/api/v1/auth/sign-up')
      .send(body)
      .expect(201);
    return authSessionResponseSchema.parse(res.body);
  };

  beforeEach(async () => {
    t = await createTestApp({ controllers: [AdminOnlyController] });
  });
  afterEach(() => t.close());

  describe('POST /auth/sign-up', () => {
    it('creates a student, normalizes email and returns a session', async () => {
      const res = await http()
        .post('/api/v1/auth/sign-up')
        .send(validUser)
        .expect(201);
      const body = authSessionResponseSchema.parse(res.body);
      expect(body.user).toMatchObject({
        email: 'bilal@example.com',
        role: 'student',
      });
      expect(JSON.stringify(res.body)).not.toMatch(/password/i);

      const [row] = await t.db
        .select()
        .from(users)
        .where(eq(users.id, body.user.id));
      expect(row?.passwordHash).toMatch(/^\$argon2id\$/);
      const [session] = await t.db
        .select()
        .from(sessions)
        .where(eq(sessions.userId, body.user.id));
      expect(session?.tokenHash).not.toBe(body.session.token); // only the hash is stored
    });

    it('rejects a duplicate email (case-insensitive) with 409 EMAIL_TAKEN', async () => {
      await signUp();
      const res = await http()
        .post('/api/v1/auth/sign-up')
        .send({ ...validUser, email: 'BILAL@example.com' })
        .expect(409);
      expect(apiErrorSchema.parse(res.body).error.code).toBe('EMAIL_TAKEN');
    });

    it('rejects invalid input with 400 and field details', async () => {
      const res = await http()
        .post('/api/v1/auth/sign-up')
        .send({ fullName: '', email: 'not-an-email', password: 'short' })
        .expect(400);
      const { error } = apiErrorSchema.parse(res.body);
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.requestId).toBeTruthy();
      expect(JSON.stringify(error.details)).toContain('password');
    });

    it('cannot self-assign a role', async () => {
      const body = await signUp({
        ...validUser,
        role: 'platform_admin',
      } as typeof validUser);
      expect(body.user.role).toBe('student');
    });
  });

  describe('POST /auth/sign-in', () => {
    it('signs in with the right password', async () => {
      await signUp();
      const res = await http()
        .post('/api/v1/auth/sign-in')
        .send({ email: ' bilal@EXAMPLE.com', password: validUser.password })
        .expect(200);
      expect(authSessionResponseSchema.parse(res.body).user.email).toBe(
        'bilal@example.com',
      );
    });

    it('returns the same 401 for a wrong password and an unknown email', async () => {
      await signUp();
      const wrong = await http()
        .post('/api/v1/auth/sign-in')
        .send({ email: validUser.email, password: 'wrong password here' })
        .expect(401);
      const unknown = await http()
        .post('/api/v1/auth/sign-in')
        .send({ email: 'nobody@example.com', password: 'whatever password' })
        .expect(401);
      expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(unknown.body.error).toMatchObject({
        code: wrong.body.error.code,
        message: wrong.body.error.message,
      });

      const failures = await t.db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.action, 'auth.sign_in_failed'));
      expect(failures).toHaveLength(2);
    });
  });

  describe('session lifecycle', () => {
    it('GET /auth/me requires a valid bearer token', async () => {
      await http().get('/api/v1/auth/me').expect(401);
      await http()
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer not-a-real-token')
        .expect(401);

      const { session, user } = await signUp();
      const res = await http()
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${session.token}`)
        .expect(200);
      expect(meResponseSchema.parse(res.body).user.id).toBe(user.id);
    });

    it('sign-out revokes the session', async () => {
      const { session } = await signUp();
      const auth = `Bearer ${session.token}`;
      await http()
        .post('/api/v1/auth/sign-out')
        .set('Authorization', auth)
        .expect(204);
      await http()
        .get('/api/v1/auth/me')
        .set('Authorization', auth)
        .expect(401);
    });

    it('rejects expired sessions', async () => {
      const { session, user } = await signUp();
      await t.db
        .update(sessions)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(sessions.userId, user.id));
      await http()
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${session.token}`)
        .expect(401);
    });

    it('rejects sessions of soft-deleted users', async () => {
      const { session, user } = await signUp();
      await t.db
        .update(users)
        .set({ deletedAt: new Date() })
        .where(eq(users.id, user.id));
      await http()
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${session.token}`)
        .expect(401);
    });
  });

  describe('RBAC', () => {
    it('blocks students from platform_admin routes and allows admins', async () => {
      const { session, user } = await signUp();
      const auth = `Bearer ${session.token}`;
      const denied = await http()
        .get('/api/v1/test-admin-only')
        .set('Authorization', auth)
        .expect(403);
      expect(denied.body.error.code).toBe('FORBIDDEN');

      await t.db
        .update(users)
        .set({ role: 'platform_admin' })
        .where(eq(users.id, user.id));
      await http()
        .get('/api/v1/test-admin-only')
        .set('Authorization', auth)
        .expect(200);
    });
  });
});

describe('Auth rate limiting (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({ env: { AUTH_RATE_LIMIT_PER_MINUTE: '3' } });
  });
  afterAll(() => t.close());

  it('returns 429 RATE_LIMITED after too many sign-in attempts', async () => {
    const attempt = () =>
      request(t.app.getHttpServer())
        .post('/api/v1/auth/sign-in')
        .send({ email: 'x@example.com', password: 'wrong password' });
    for (let i = 0; i < 3; i++) await attempt().expect(401);
    const res = await attempt().expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('Sign-in lockout (e2e)', () => {
  let t: TestApp;
  const http = () => request(t.app.getHttpServer());
  const attempt = (email: string, password: string) =>
    http().post('/api/v1/auth/sign-in').send({ email, password });

  beforeAll(async () => {
    // A generous per-address budget so the lockout, not the throttle, is what answers.
    t = await createTestApp({ env: { AUTH_RATE_LIMIT_PER_MINUTE: '1000' } });
  });
  afterAll(() => t.close());

  it('locks an email after 10 failures, refuses the right password while locked, and audits it', async () => {
    const email = 'locked@example.com';
    await http()
      .post('/api/v1/auth/sign-up')
      .send({ fullName: 'Locked Out', email, password: validUser.password })
      .expect(201);

    for (let i = 0; i < 9; i++) await attempt(email, 'wrong password').expect(401);
    const tenth = await attempt(email, 'wrong password').expect(429);
    expect(tenth.body.error.code).toBe('RATE_LIMITED');
    expect(Number(tenth.headers['retry-after'])).toBeGreaterThan(0);
    expect(tenth.body.error.message).not.toMatch(/exist|unknown/i);

    // The right password does not open a locked account.
    const right = await attempt(email, validUser.password).expect(429);
    expect(right.body.error.code).toBe('RATE_LIMITED');

    const locks = await t.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'auth.locked'));
    expect(locks).toHaveLength(1);
    expect(locks[0]?.metadata).toMatchObject({ failures: 10 });
  });

  it('locks unknown emails the same way, so the response never reveals whether an account exists', async () => {
    const email = 'nobody@example.com';
    for (let i = 0; i < 9; i++) await attempt(email, 'wrong password').expect(401);
    const tenth = await attempt(email, 'wrong password').expect(429);
    expect(tenth.body.error.code).toBe('RATE_LIMITED');
  });

  it('reserves attempts before checking passwords, so a parallel burst cannot try more than 10', async () => {
    const email = 'burst@example.com';
    await http()
      .post('/api/v1/auth/sign-up')
      .send({ fullName: 'Burst', email, password: validUser.password })
      .expect(201);
    const locksBefore = (
      await t.db.select().from(auditLogs).where(eq(auditLogs.action, 'auth.locked'))
    ).length;
    const results = await Promise.all(
      Array.from({ length: 30 }, () => attempt(email, 'wrong password')),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((c) => c === 401)).toHaveLength(9);
    expect(statuses.filter((c) => c === 429)).toHaveLength(21);
    const locksAfter = (
      await t.db.select().from(auditLogs).where(eq(auditLogs.action, 'auth.locked'))
    ).length;
    expect(locksAfter - locksBefore).toBe(1);
    // Known and unknown emails answer the lock identically.
    const known = await attempt(email, validUser.password).expect(429);
    const unknown = await attempt('ghost@example.com', 'x'.repeat(12));
    expect(known.body.error.message).toMatch(/Too many sign-in attempts/);
    expect(known.headers['retry-after']).toBeDefined();
    expect(unknown.status).toBe(401);
  });

  it('counts the window from the first attempt and forgets expired locks', async () => {
    const service = t.app.get(AuthService);
    const meta = { ip: '127.0.0.1', requestId: 'test', userAgent: 'vitest' };
    const email = 'window@example.com';
    const t0 = new Date('2026-12-26T10:00:00Z');
    const at = (minutes: number) => new Date(t0.getTime() + minutes * 60_000);
    const fail = async (when: Date) => {
      try {
        await service.signIn({ email, password: 'wrong password' }, meta, when);
        throw new Error('signed in with a wrong password');
      } catch (e) {
        return e as { getStatus(): number };
      }
    };

    // Nine failures spread over 14 minutes, then one more at minute 16: the window has passed, so
    // this is a fresh attempt 1, not the locking 10th.
    for (let i = 0; i < 9; i += 1) await fail(at(i * 1.5));
    const late = await fail(at(16));
    expect(late.getStatus()).toBe(401);

    // Lock it, then come back after the lock: a fresh window again.
    for (let i = 0; i < 9; i += 1) await fail(at(17));
    const locked = await fail(at(17.5));
    expect(locked.getStatus()).toBe(429);
    const afterLock = await fail(at(17.5 + 15.1));
    expect(afterLock.getStatus()).toBe(401);

    // The stale-row purge removes idle counters (this one and whatever earlier tests left).
    expect(await service.purgeStaleSignInFailures(at(17.5 + 15.1 + 61))).toBeGreaterThanOrEqual(1);
    expect(
      await t.db.select().from(signInFailures).where(eq(signInFailures.email, email)),
    ).toHaveLength(0);
  });

  it('a successful sign-in clears the counter', async () => {
    const email = 'recovers@example.com';
    await http()
      .post('/api/v1/auth/sign-up')
      .send({ fullName: 'Recovers', email, password: validUser.password })
      .expect(201);
    for (let i = 0; i < 5; i++) await attempt(email, 'wrong password').expect(401);
    await attempt(email, validUser.password).expect(200);
    // Five more failures would have locked without the reset; now they are a fresh 1..5.
    for (let i = 0; i < 5; i++) await attempt(email, 'wrong password').expect(401);
  });
});

describe('Per-user rate limit (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({ env: { USER_RATE_LIMIT_PER_MINUTE: '4' } });
  });
  afterAll(() => t.close());

  it('returns 429 RATE_LIMITED once a signed-in user exceeds the per-minute budget across routes', async () => {
    const signUp = (email: string) =>
      request(t.app.getHttpServer())
        .post('/api/v1/auth/sign-up')
        .send({ fullName: 'Busy Bee', email, password: validUser.password })
        .expect(201)
        .then((res) => authSessionResponseSchema.parse(res.body).session.token);
    const a = await signUp('busy@example.com');
    const b = await signUp('calm@example.com');
    const get = (token: string, path: string) =>
      request(t.app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);
    // One budget per user, not per route: two routes, four calls in all.
    await get(a, '/api/v1/auth/me').expect(200);
    await get(a, '/api/v1/profiles/me').expect(200);
    await get(a, '/api/v1/auth/me').expect(200);
    await get(a, '/api/v1/profiles/me').expect(200);
    const limited = await get(a, '/api/v1/auth/me').expect(429);
    expect(apiErrorSchema.parse(limited.body).error.code).toBe('RATE_LIMITED');
    // Refused requests count too (the budget runs before RolesGuard)…
    // …and another user on the same address is not affected.
    await get(b, '/api/v1/auth/me').expect(200);
  });

  it('counts forbidden requests against the budget', async () => {
    const res = await request(t.app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ fullName: 'Nosy', email: 'nosy@example.com', password: validUser.password })
      .expect(201);
    const token = authSessionResponseSchema.parse(res.body).session.token;
    const admin = () =>
      request(t.app.getHttpServer())
        .get('/api/v1/admin/universities')
        .set('Authorization', `Bearer ${token}`);
    for (let i = 0; i < 4; i++) await admin().expect(403);
    await admin().expect(429);
  });

  it('does not count unauthenticated requests against the per-user budget', async () => {
    for (let i = 0; i < 6; i++) {
      await request(t.app.getHttpServer()).get('/api/v1/health').expect(200);
    }
  });
});
