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
