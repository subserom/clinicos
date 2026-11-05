import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
import { DEVELOPER_DEMO_KEY } from '../apps/api/src/developer-config';
import { digest, hashPassword } from '../apps/api/src/security';
let app: INestApplication, service: ClinicService, email: string;
const origin = 'http://localhost:3000';
const post = (path: string, cookie?: string) => {
  const r = request(app.getHttpServer())
    .post(`/api/${path}`)
    .set('Origin', origin)
    .set('X-Clinicos-CSRF', '1');
  if (cookie) r.set('Cookie', cookie);
  return r;
};
const get = (path: string, cookie?: string) => {
  const r = request(app.getHttpServer()).get(`/api/${path}`);
  if (cookie) r.set('Cookie', cookie);
  return r;
};
const cookieOf = (r: request.Response) =>
  (r.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
beforeEach(async () => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Isolated TEST_DATABASE_URL required');
  email = `developer-${crypto.randomUUID()}@demo.clinicos.test`;
  for (const [key, value] of Object.entries({
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NODE_ENV: 'development',
    APP_ORIGIN: origin,
    CODESPACES: 'false',
    COOKIE_SECURE: 'false',
    DEV_DEMO_ACCESS: 'true',
    DEV_DEMO_EMAIL: email,
  }))
    vi.stubEnv(key, value);
  app = await createApp();
  service = app.get(ClinicService);
});
afterEach(async () => {
  if (service) {
    await service.db.session.deleteMany({ where: { developerDemo: true } });
    await service.db.user.deleteMany({ where: { developerDemoKey: DEVELOPER_DEMO_KEY } });
  }
  await app?.close();
  vi.unstubAllEnvs();
});
it('creates only the configured synthetic admin with a hashed, revocable normal cookie session', async () => {
  expect((await get('auth/developer-access').expect(200)).body).toEqual({ enabled: true });
  const r = await post('auth/developer-login').send({}).expect(201);
  const cookie = cookieOf(r);
  expect(r.body).toEqual({ ok: true });
  expect(r.headers['set-cookie'][0]).toContain('HttpOnly');
  expect(r.headers['set-cookie'][0]).toContain('SameSite=Lax');
  const me = (await get('auth/me', cookie).expect(200)).body;
  expect(me.user.email).toBe(email);
  expect(me.user.platformAdmin).toBe(true);
  expect(me.workspaces).toEqual([]);
  expect(me.user).not.toHaveProperty('passwordHash');
  const session = await service.db.session.findUniqueOrThrow({
    where: { tokenHash: digest(cookie.split('=')[1]) },
  });
  expect(session.developerDemo).toBe(true);
  expect(session.tokenHash).not.toBe(cookie.split('=')[1]);
  await get('platform/organizations', cookie).expect(200);
  await post('auth/logout', cookie).send({}).expect(201);
  await get('auth/me', cookie).expect(401);
});
it('does not grant tenant access, or bypass CSRF/JSON/origin checks', async () => {
  const normal = cookieOf(
    await post('auth/register')
      .send({
        name: 'Synthetic owner',
        email: `owner-${crypto.randomUUID()}@example.test`,
        password: 'test-password-long',
        organizationName: 'Synthetic tenant',
        branchName: 'Main branch',
      })
      .expect(201),
  );
  const org = (await get('auth/me', normal)).body.workspaces[0].id;
  const developer = cookieOf(await post('auth/developer-login').send({}).expect(201));
  await get(`organizations/${org}/branches`, developer).expect(403);
  await get('platform/organizations', normal).expect(403);
  await request(app.getHttpServer())
    .post('/api/auth/developer-login')
    .set('Origin', origin)
    .send({})
    .expect(403);
  await request(app.getHttpServer())
    .post('/api/auth/developer-login')
    .set('Origin', 'https://evil.example')
    .set('X-Clinicos-CSRF', '1')
    .send({})
    .expect(403);
  await request(app.getHttpServer())
    .post('/api/auth/developer-login')
    .set('Origin', origin)
    .set('X-Clinicos-CSRF', '1')
    .type('form')
    .send('x=1')
    .expect(403);
});
it('rejects requested accounts/privilege injection and never promotes an ordinary collision', async () => {
  for (const body of [
    { email: 'other@example.test' },
    { userId: crypto.randomUUID() },
    { platformAdmin: true },
  ])
    await post('auth/developer-login').send(body).expect(400);
  const ordinary = await service.db.user.create({
    data: {
      name: 'Ordinary account',
      email,
      passwordHash: await hashPassword('ordinary-password-long'),
    },
  });
  await post('auth/developer-login').send({}).expect(409);
  const unchanged = await service.db.user.findUniqueOrThrow({ where: { id: ordinary.id } });
  expect(unchanged.platformAdmin).toBe(false);
  expect(unchanged.developerDemoKey).toBeNull();
});
it('fails closed when disabled or in production, invalidating developer sessions only', async () => {
  const developer = cookieOf(await post('auth/developer-login').send({}).expect(201));
  const ordinary = cookieOf(
    await post('auth/signup')
      .send({
        name: 'Ordinary user',
        email: `ordinary-${crypto.randomUUID()}@example.test`,
        password: 'ordinary-password-long',
      })
      .expect(201),
  );
  vi.stubEnv('DEV_DEMO_ACCESS', 'false');
  expect((await get('auth/developer-access')).body).toEqual({ enabled: false });
  await post('auth/developer-login').send({}).expect(404);
  await get('auth/me', developer).expect(401);
  await get('auth/me', ordinary).expect(200);
  vi.stubEnv('DEV_DEMO_ACCESS', 'true');
  await get('auth/me', developer).expect(401);
  vi.stubEnv('NODE_ENV', 'production');
  await post('auth/developer-login').send({}).expect(404);
  await get('auth/me', ordinary).expect(200);
});
it('never changes identity or restores revoked platform access', async () => {
  const developer = cookieOf(await post('auth/developer-login').send({}).expect(201));
  vi.stubEnv('DEV_DEMO_EMAIL', 'different@demo.clinicos.test');
  await post('auth/developer-login').send({}).expect(403);
  await get('auth/me', developer).expect(401);
  const row = await service.db.user.findUniqueOrThrow({
    where: { developerDemoKey: DEVELOPER_DEMO_KEY },
  });
  expect(row.email).toBe(email);
  vi.stubEnv('DEV_DEMO_EMAIL', email);
  await service.db.user.update({ where: { id: row.id }, data: { platformAdmin: false } });
  await post('auth/developer-login').send({}).expect(403);
  expect((await service.db.user.findUniqueOrThrow({ where: { id: row.id } })).platformAdmin).toBe(
    false,
  );
});
it('uses random non-login passwords, expires sessions, and rejects forged standard developer sessions', async () => {
  const developer = cookieOf(await post('auth/developer-login').send({}).expect(201));
  const row = await service.db.user.findUniqueOrThrow({
    where: { developerDemoKey: DEVELOPER_DEMO_KEY },
  });
  expect(row.passwordHash).toMatch(/^scrypt\$/);
  await post('auth/login').send({ email, password: 'some-password-long' }).expect(401);
  const raw = await service.newSession(row.id);
  await get('auth/me', `clinicos_session=${raw}`).expect(401);
  await service.db.session.update({
    where: { tokenHash: digest(developer.split('=')[1]) },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await get('auth/me', developer).expect(401);
});
it('reuses the marked identity but creates independent tokens and clears them on restart', async () => {
  const first = cookieOf(await post('auth/developer-login').send({}).expect(201));
  const second = cookieOf(await post('auth/developer-login').send({}).expect(201));
  expect(first).not.toBe(second);
  expect(await service.db.user.count({ where: { developerDemoKey: DEVELOPER_DEMO_KEY } })).toBe(1);
  await service.onModuleInit();
  await get('auth/me', first).expect(401);
  await get('auth/me', second).expect(401);
});
