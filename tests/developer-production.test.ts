import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
let app: INestApplication;
const origin = 'https://production.example.test';
beforeAll(async () => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Isolated TEST_DATABASE_URL required');
  for (const [key, value] of Object.entries({
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NODE_ENV: 'production',
    APP_ORIGIN: origin,
    COOKIE_SECURE: 'true',
    DEV_DEMO_ACCESS: 'false',
    DEV_DEMO_EMAIL: 'developer@demo.clinicos.test',
  }))
    vi.stubEnv(key, value);
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
it('keeps normal HTTPS authentication operational in production while the developer route is unavailable', async () => {
  expect(
    (await request(app.getHttpServer()).get('/api/auth/browser-origin').expect(200)).body,
  ).toEqual({});
  const endpoint = () =>
    request(app.getHttpServer())
      .post('/api/auth/developer-login')
      .set('Origin', origin)
      .set('X-Clinicos-CSRF', '1');
  expect((await request(app.getHttpServer()).get('/api/auth/developer-access')).body).toEqual({
    enabled: false,
  });
  await endpoint().send({}).expect(404);
  await request(app.getHttpServer())
    .post('/api/auth/login')
    .set('Origin', 'https://wrong.example.test')
    .set('X-Clinicos-CSRF', '1')
    .send({ username: 'hasn', password: 'testpass' })
    .expect(403);
  await request(app.getHttpServer())
    .post('/api/auth/login')
    .set('X-Clinicos-CSRF', '1')
    .send({ username: 'hasn', password: 'testpass' })
    .expect(403);
  const username = `production-${crypto.randomUUID()}`;
  await app.get(ClinicService).register({
    name: 'Production test',
    username,
    password: 'testpass',
    organizationName: 'Synthetic production test',
    branchName: 'Synthetic branch',
  });
  const normal = await request(app.getHttpServer())
    .post('/api/auth/login')
    .set('Origin', origin)
    .set('X-Clinicos-CSRF', '1')
    .send({ username, password: 'testpass' })
    .expect(201);
  expect(normal.headers['set-cookie'][0]).toContain('Secure');
  const cookie = normal.headers['set-cookie'][0].split(';')[0];
  const me = await request(app.getHttpServer())
    .get('/api/auth/me')
    .set('Cookie', cookie)
    .expect(200);
  expect(me.body.user.platformAdmin).toBe(false);
  await request(app.getHttpServer())
    .get('/api/platform/organizations')
    .set('Cookie', cookie)
    .expect(403);
});
