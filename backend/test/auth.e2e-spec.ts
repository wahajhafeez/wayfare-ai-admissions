import { Controller, Get } from '@nestjs/common';
import {
  apiErrorSchema,
  authSessionResponseSchema,
  meResponseSchema,
} from '@wayfare/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { Roles } from '../src/common/decorators/auth.decorators.js';
import { auditLogs, sessions, users } from '../src/database/schema/index.js';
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
