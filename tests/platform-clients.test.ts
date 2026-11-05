import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
import { hashPassword, verifyPassword } from '../apps/api/src/security';

let app: INestApplication, service: ClinicService;
let adminCookie: string, ordinaryCookie: string, doctorCookie: string, complexCookie: string;
let adminId: string, ordinaryId: string, doctorId: string, complexId: string;
const suffix = randomUUID();
const password = randomBytes(2).toString('hex'); // Exercise the supported four-character minimum.
const username = `doctor-${suffix}`;
const input = {
  clientType: 'doctor',
  organizationName: `Synthetic practice ${suffix}`,
  accountName: 'Synthetic doctor',
  username,
  password,
  branchName: 'Main',
  specialty: 'cardiology',
};
const post = (path: string, cookie?: string) => {
  const r = request(app.getHttpServer())
    .post(`/api/${path}`)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1');
  return cookie ? r.set('Cookie', cookie) : r;
};
const get = (path: string, cookie?: string) => {
  const r = request(app.getHttpServer()).get(`/api/${path}`);
  return cookie ? r.set('Cookie', cookie) : r;
};
const cookieOf = (r: request.Response) =>
  (r.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
beforeAll(async () => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Isolated TEST_DATABASE_URL ending in _test required');
  for (const [key, value] of Object.entries({
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NODE_ENV: 'test',
    DEV_DEMO_ACCESS: 'false',
    APP_ORIGIN: 'http://localhost:3000',
    COOKIE_SECURE: 'false',
  }))
    vi.stubEnv(key, value);
  app = await createApp();
  service = app.get(ClinicService);
  const admin = await service.db.user.create({
    data: {
      name: 'Synthetic platform tester',
      username: `admin-${suffix}`,
      platformAdmin: true,
      passwordHash: await hashPassword(password),
    },
  });
  adminId = admin.id;
  adminCookie = `clinicos_session=${await service.newSession(admin.id)}`;
  ordinaryCookie = cookieOf(
    await post('auth/register')
      .send({
        name: 'Existing ordinary owner',
        username: `ordinary-${suffix}`,
        password,
        organizationName: 'Existing synthetic tenant',
        branchName: 'Main',
      })
      .expect(201),
  );
  ordinaryId = (await get('auth/me', ordinaryCookie)).body.user.id;
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});

describe.sequential('platform client provisioning', () => {
  it('requires authenticated platform administration and retains CSRF enforcement', async () => {
    await get('platform/clients').expect(401);
    await post('platform/clients').send(input).expect(401);
    await get('platform/clients', ordinaryCookie).expect(403);
    await post('platform/clients', ordinaryCookie).send(input).expect(403);
    await request(app.getHttpServer())
      .post('/api/platform/clients')
      .set('Cookie', adminCookie)
      .set('Origin', 'http://localhost:3000')
      .send(input)
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/platform/clients')
      .set('Cookie', adminCookie)
      .set('Origin', 'https://evil.example')
      .set('X-Clinicos-CSRF', '1')
      .send(input)
      .expect(403);
  });
  it('validates type, specialty, usernames, password bounds and privilege injection', async () => {
    for (const overrides of [
      { specialty: undefined },
      { specialty: ' ' },
      { clientType: 'medical_complex', specialty: 'cardiology' },
      { clientType: 'invalid' },
      { password: 'abc' },
      { password: 'a'.repeat(13) },
      { username: 'bad username' },
      { platformAdmin: true },
      { ownerAccountId: ordinaryId },
    ])
      await post('platform/clients', adminCookie)
        .send({ ...input, ...overrides })
        .expect(400);
  });
  it('creates a doctor, initial branch and owner with a hashed password while preserving the admin session', async () => {
    const r = await post('platform/clients', adminCookie)
      .send({ ...input, username: username.toUpperCase() })
      .expect(201);
    doctorId = r.body.id;
    expect(r.headers['set-cookie']).toBeUndefined();
    expect(r.body).toEqual({
      id: doctorId,
      name: input.organizationName,
      clientType: 'doctor',
      specialty: 'cardiology',
      username,
    });
    const user = await service.db.user.findUniqueOrThrow({ where: { username } });
    expect(user.platformAdmin).toBe(false);
    expect(user.passwordHash).toMatch(/^scrypt\$/);
    expect(await verifyPassword(password, user.passwordHash)).toBe(true);
    expect(
      (await service.db.organization.findUniqueOrThrow({ where: { id: doctorId } })).ownerAccountId,
    ).toBe(user.id);
    const me = (await get('auth/me', adminCookie).expect(200)).body;
    expect(me.user.id).toBe(adminId);
    expect(me.workspaces).toEqual([]);
    const events = await service.db.auditLog.findMany({ where: { organizationId: doctorId } });
    expect(events.map((e) => e.action).sort()).toEqual([
      'client.provisioned',
      'organization.created',
    ]);
    expect(events.every((e) => e.actorId === adminId)).toBe(true);
  });
  it('lets the supplied doctor credentials sign into only their own organization', async () => {
    doctorCookie = cookieOf(await post('auth/login').send({ username, password }).expect(201));
    const me = (await get('auth/me', doctorCookie).expect(200)).body;
    expect(me.user.platformAdmin).toBe(false);
    expect(me.workspaces).toHaveLength(1);
    expect(me.workspaces[0]).toMatchObject({
      id: doctorId,
      roleName: 'Owner',
      organizationWide: true,
    });
    expect(me.workspaces[0].branches).toHaveLength(1);
    expect(me.workspaces[0].branches[0].name).toBe('Main');
    await get(`organizations/${doctorId}/dashboard`, doctorCookie).expect(200);
    await get('platform/clients', doctorCookie).expect(403);
    await post('platform/clients', doctorCookie).send(input).expect(403);
    await get(`organizations/${doctorId}/dashboard`, adminCookie).expect(403);
  });
  it('creates a medical complex without doctor specialty and accepts a twelve-character password', async () => {
    const complexUsername = `complex-${suffix}`,
      complexPassword = randomBytes(6).toString('hex');
    const { specialty: _, ...complexInput } = input;
    const r = await post('platform/clients', adminCookie)
      .send({
        ...complexInput,
        clientType: 'medical_complex',
        username: complexUsername,
        password: complexPassword,
      })
      .expect(201);
    complexId = r.body.id;
    expect(r.body.specialty).toBeNull();
    complexCookie = cookieOf(
      await post('auth/login')
        .send({ username: complexUsername, password: complexPassword })
        .expect(201),
    );
    expect((await get('auth/me', complexCookie)).body.workspaces[0].id).toBe(complexId);
    await get(`organizations/${complexId}/branches`, doctorCookie).expect(403);
    await get(`organizations/${doctorId}/branches`, complexCookie).expect(403);
    await get('platform/clients', complexCookie).expect(403);
  });
  it('rejects duplicate usernames atomically and never reuses or promotes existing accounts', async () => {
    const counts = () =>
      Promise.all([
        service.db.organization.count(),
        service.db.user.count(),
        service.db.branch.count(),
        service.db.membership.count(),
        service.db.auditLog.count(),
      ]);
    const before = await counts();
    for (const name of [username, `ordinary-${suffix}`])
      await post('platform/clients', adminCookie)
        .send({ ...input, username: name.toUpperCase() })
        .expect(409);
    expect(await counts()).toEqual(before);
    expect(
      (await service.db.user.findUniqueOrThrow({ where: { id: ordinaryId } })).platformAdmin,
    ).toBe(false);
    expect((await get('auth/me', ordinaryCookie)).body.workspaces).toHaveLength(1);
  });
  it('lists paginated administrative metadata without credentials and permits custom specialty', async () => {
    const custom = (
      await post('platform/clients', adminCookie)
        .send({
          ...input,
          username: `custom-${suffix}`,
          specialty: 'اختصاص تجريبي مخصص',
        })
        .expect(201)
    ).body;
    const rows = (await get('platform/clients', adminCookie).expect(200)).body;
    expect(rows.length).toBeLessThanOrEqual(50);
    expect(rows.find((r: { id: string }) => r.id === doctorId)).toMatchObject({
      clientType: 'doctor',
      specialty: 'cardiology',
      ownerAccount: { name: input.accountName, username },
      _count: { branches: 1, memberships: 1 },
    });
    expect(rows.find((r: { id: string }) => r.id === custom.id).specialty).toBe(
      'اختصاص تجريبي مخصص',
    );
    expect(rows.find((r: { id: string }) => r.id === complexId).specialty).toBeNull();
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual([
        '_count',
        'clientType',
        'createdAt',
        'id',
        'name',
        'ownerAccount',
        'specialty',
      ]);
      if (row.ownerAccount)
        expect(Object.keys(row.ownerAccount).sort()).toEqual(['name', 'username']);
    }
    await get('platform/clients?page=0', adminCookie).expect(400);
  });
});
