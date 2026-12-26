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

  it('serves health without the header, and nothing else — a 404 with the usual envelope', async () => {
    await request(t.app.getHttpServer()).get('/api/v1/health').expect(200);
    await request(t.app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    const res = await request(t.app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ fullName: 'Gate', email: 'gate@example.com', password: 'correct horse battery staple' })
      .expect(404);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND' });
    expect(res.headers['x-request-id']).toBeDefined();
    // Wrong or partial secrets are 404 too, never 401 (nothing to probe).
    await request(t.app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('x-wayfare-gateway', SECRET.slice(0, -1))
      .expect(404);
  });

  it('lets requests through with the header', async () => {
    await request(t.app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .set('x-wayfare-gateway', SECRET)
      .send({ fullName: 'Gate', email: 'gate@example.com', password: 'correct horse battery staple' })
      .expect(201);
  });
});
