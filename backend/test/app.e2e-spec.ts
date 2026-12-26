import request from 'supertest';
import { createTestApp, type TestApp } from './helpers/test-app.js';

describe('API (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());

  it('GET /api/v1/health is public', async () => {
    const res = await request(t.app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('GET /api/v1/health/ready checks the database', async () => {
    const res = await request(t.app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200);
    expect(res.body).toEqual({ status: 'ok', database: 'ok' });
  });

  it('unknown routes return the error envelope', async () => {
    const res = await request(t.app.getHttpServer())
      .get('/api/v1/nope')
      .expect(404);
    expect(res.body.error).toMatchObject({
      code: 'NOT_FOUND',
      requestId: expect.any(String),
    });
  });
});

describe('API gateway secret (e2e)', () => {
  const SECRET = 'g'.repeat(40);
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({ env: { API_GATEWAY_SECRET: SECRET } });
  });
  afterAll(() => t.close());

  it('serves liveness without the header, and nothing else — a 404 with the usual envelope and headers', async () => {
    await request(t.app.getHttpServer()).get('/api/v1/health').expect(200);
    // Exactly that path: even a trailing slash is not exempt.
    await request(t.app.getHttpServer()).get('/api/v1/health/').expect(404);
    // Readiness runs a query, so it is behind the secret like everything else.
    await request(t.app.getHttpServer()).get('/api/v1/health/ready').expect(404);
    const res = await request(t.app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ fullName: 'Gate', email: 'gate@example.com', password: 'correct horse battery staple' })
      .expect(404);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND' });
    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    // Look-alike paths and wrong secrets (same length too) are 404, never 401 — nothing to probe.
    for (const path of ['/api/v1/healthz', '/api/v1/HEALTH', '//api/v1/health', '/api/v1/health/../auth/me']) {
      await request(t.app.getHttpServer()).get(path).expect(404);
    }
    await request(t.app.getHttpServer()).head('/api/v1/auth/me').expect(404);
    await request(t.app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('x-wayfare-gateway', SECRET.slice(0, -1) + 'h')
      .expect(404);
    await request(t.app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('x-wayfare-gateway', SECRET.slice(0, -1))
      .expect(404);
  });

  it('takes the student IP from the BFF header only once the secret matched', async () => {
    const { auditLogs } = await import('../src/database/schema/index.js');
    const { eq } = await import('drizzle-orm');
    const signUp = (email: string, ip?: string, secret = SECRET) => {
      const r = request(t.app.getHttpServer())
        .post('/api/v1/auth/sign-up')
        .set('x-wayfare-gateway', secret)
        .send({ fullName: 'Gate', email, password: 'correct horse battery staple' });
      return ip ? r.set('x-wayfare-client-ip', ip) : r;
    };
    await signUp('ip1@example.com', '203.0.113.9').expect(201);
    await signUp('ip2@example.com', 'not-an-ip').expect(201);
    await signUp('ip3@example.com', '203.0.113.10', SECRET.slice(0, -1)).expect(404);
    const rows = await t.db.select().from(auditLogs).where(eq(auditLogs.action, 'auth.sign_up'));
    const ips = rows.map((r) => r.ip);
    expect(ips).toContain('203.0.113.9');
    expect(ips).not.toContain('not-an-ip');
    expect(ips).not.toContain('203.0.113.10');
  });

  it('lets requests through with the header', async () => {
    await request(t.app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .set('x-wayfare-gateway', SECRET)
      .send({ fullName: 'Gate', email: 'gate@example.com', password: 'correct horse battery staple' })
      .expect(201);
  });
});
