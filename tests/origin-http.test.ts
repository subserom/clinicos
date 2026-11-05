import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
let app: INestApplication;
const expected = 'https://clinic-demo-ab123-3000.app.github.dev';
beforeAll(async () => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Isolated TEST_DATABASE_URL required');
  for (const [key, value] of Object.entries({
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NODE_ENV: 'development',
    DEV_DEMO_ACCESS: 'true',
    DEV_DEMO_EMAIL: 'developer@demo.clinicos.test',
    APP_ORIGIN: 'https://old-codespace-3000.app.github.dev/',
    CODESPACES: 'true',
    CODESPACE_NAME: 'clinic-demo-ab123',
    GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: 'app.github.dev',
  }))
    vi.stubEnv(key, value);
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
it('provides the canonical browser origin for username login with developer access disabled', async () => {
  vi.stubEnv('DEV_DEMO_ACCESS', 'false');
  try {
    expect(
      (await request(app.getHttpServer()).get('/api/auth/browser-origin').expect(200)).body,
    ).toEqual({ configuredOrigin: expected });
    expect((await request(app.getHttpServer()).get('/api/auth/developer-access')).body).toEqual({
      enabled: false,
    });
  } finally {
    vi.stubEnv('DEV_DEMO_ACCESS', 'true');
  }
});
it('advertises only the canonical Codespaces address from trusted metadata', async () => {
  const result = await request(app.getHttpServer()).get('/api/auth/developer-access').expect(200);
  expect(result.body).toEqual({ enabled: true, configuredOrigin: expected });
});
it('accepts private-development browser aliases while retaining the CSRF header', async () => {
  await request(app.getHttpServer())
    .post('/api/auth/login')
    .set('Origin', expected)
    .set('X-Clinicos-CSRF', '1')
    .send({ username: 'absent', password: 'wrong' })
    .expect(401);
  for (const wrong of [
    'http://localhost:3000',
    'https://another-space-3000.app.github.dev',
    'null',
  ]) {
    const r = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Origin', wrong)
      .set('X-Clinicos-CSRF', '1')
      .set('X-Forwarded-Host', 'clinic-demo-ab123-3000.app.github.dev')
      .send({ username: 'absent', password: 'wrong' })
      .expect(401);
    expect(r.headers['set-cookie']).toBeUndefined();
  }
});
it('still rejects missing CSRF and non-JSON requests', async () => {
  await request(app.getHttpServer())
    .post('/api/auth/login')
    .set('X-Clinicos-CSRF', '1')
    .send({ username: 'absent', password: 'wrong' })
    .expect(401);
  await request(app.getHttpServer())
    .post('/api/auth/login')
    .set('Origin', expected)
    .send({})
    .expect(403);
  await request(app.getHttpServer())
    .post('/api/auth/login')
    .set('Origin', expected)
    .set('X-Clinicos-CSRF', '1')
    .type('form')
    .send('username=x')
    .expect(403);
});
