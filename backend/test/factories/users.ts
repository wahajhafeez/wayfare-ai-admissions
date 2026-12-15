import { authSessionResponseSchema } from '@wayfare/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

let counter = 0;

/** Signs up a fresh student through the real API and returns an Authorization header. */
export async function signUpStudent(
  app: NestExpressApplication,
  overrides: { email?: string } = {},
) {
  counter += 1;
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/sign-up')
    .send({
      fullName: `Student ${counter}`,
      email: overrides.email ?? `student${counter}@example.com`,
      password: 'correct horse battery staple',
    })
    .expect(201);
  const body = authSessionResponseSchema.parse(res.body);
  return { user: body.user, auth: `Bearer ${body.session.token}` };
}
