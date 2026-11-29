import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
let app: INestApplication, service: ClinicService;
const body = {
  name: 'Synthetic closed registration',
  username: `closed-${randomUUID()}`,
  password: 'testpass',
  organizationName: 'Synthetic closed clinic',
  branchName: 'Main',
};
const post = (path: string, cookie?: string) => {
  const r = request(app.getHttpServer())
    .post('/api/' + path)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1');
  return cookie ? r.set('Cookie', cookie) : r;
};
beforeAll(async () => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Isolated test database required');
  for (const [k, v] of Object.entries({
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NODE_ENV: 'test',
    APP_ORIGIN: 'http://localhost:3000',
    COOKIE_SECURE: 'false',
    DEV_DEMO_ACCESS: 'false',
  }))
    vi.stubEnv(k, v);
  app = await createApp();
  service = app.get(ClinicService);
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
it('rejects public customer self-registration without creating users or organizations', async () => {
  const before = await Promise.all([service.db.user.count(), service.db.organization.count()]);
  const result = await post('auth/register').send(body).expect(403);
  expect(result.body.code).toBe('SELF_REGISTRATION_DISABLED');
  expect(result.headers['set-cookie']).toBeUndefined();
  expect(await Promise.all([service.db.user.count(), service.db.organization.count()])).toEqual(
    before,
  );
});
it('does not let a bare staff account or clinic owner bypass admin onboarding through organizations', async () => {
  const staff = await service.signup({
    name: 'Synthetic staff',
    username: `staff-${randomUUID()}`,
    password: 'testpass',
  });
  await post('organizations', `clinicos_session=${staff}`)
    .send({ name: 'Bypass', branchName: 'Main' })
    .expect(403);
  const owner = await service.register({ ...body, username: `owner-${randomUUID()}` });
  await post('organizations', `clinicos_session=${owner}`)
    .send({ name: 'Bypass', branchName: 'Main' })
    .expect(403);
  await post('organizations').send({ name: 'Bypass', branchName: 'Main' }).expect(401);
});
it('retains explicit platform provisioning and normal client authentication', async () => {
  const admin = await service.db.user.create({
    data: {
      name: 'Synthetic platform policy',
      platformAdmin: true,
      passwordHash: await hashPassword('testpass'),
    },
  });
  const raw = await service.newSession(admin.id),
    cookie = `clinicos_session=${raw}`,
    username = `client-${randomUUID()}`;
  await post('auth/register', cookie).send(body).expect(403);
  const created = await post('platform/clients', cookie)
    .send({
      clientType: 'doctor',
      organizationName: 'Synthetic managed clinic',
      accountName: 'Synthetic doctor',
      username,
      password: 'testpass',
      branchName: 'Main',
      specialty: 'generalMedicine',
    })
    .expect(201);
  const login = await post('auth/login').send({ username, password: 'testpass' }).expect(201);
  expect(login.headers['set-cookie'][0]).toContain('HttpOnly');
  expect(created.body.username).toBe(username);
  const user = await service.db.user.findUniqueOrThrow({ where: { username } });
  expect(user.platformAdmin).toBe(false);
  await post('organizations', cookie)
    .send({ name: 'Administrator review workspace', branchName: 'Main' })
    .expect(201);
});
