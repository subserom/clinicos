import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
import { digest } from '../apps/api/src/security';

const password = 'testpass';
const suffix = crypto.randomUUID();
const username = (name: string) => `${name}-${suffix}`.toLowerCase();
let app: INestApplication;
let service: ClinicService;
let cookieA: string, cookieB: string, staffCookie: string;
let orgA: string,
  orgB: string,
  branchA: string,
  branchB: string,
  secondBranch: string,
  memberId: string;
let invitationToken: string, roleId: string;
let userA: string;
const mutation = (path: string, cookie?: string) => {
  const r = request(app.getHttpServer())
    .post(`/api/${path}`)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1');
  if (cookie) r.set('Cookie', cookie);
  return r;
};
const get = (path: string, cookie?: string) => {
  const r = request(app.getHttpServer()).get(`/api/${path}`);
  if (cookie) r.set('Cookie', cookie);
  return r;
};
const patch = (path: string, cookie: string) =>
  request(app.getHttpServer())
    .patch(`/api/${path}`)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1')
    .set('Cookie', cookie);
const cookieOf = (response: request.Response) =>
  (response.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
beforeAll(async () => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Set TEST_DATABASE_URL to an isolated database ending in _test');
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.APP_ORIGIN = 'http://localhost:3000';
  process.env.COOKIE_SECURE = 'false';
  app = await createApp();
  service = app.get(ClinicService);
});
afterAll(async () => {
  await app?.close();
});
describe.sequential('persisted foundation and access boundaries', () => {
  it('signs into two isolated fixture organizations with HttpOnly sessions', async () => {
    for (const name of ['ownerA', 'ownerB']) {
      await service.register({
        name,
        username: username(name),
        password,
        organizationName: `Organization ${name}`,
        branchName: 'Main',
      });
      const fixtureUser = await service.db.user.findUniqueOrThrow({
        where: { username: username(name) },
      });
      await service.db.organization.updateMany({
        where: { memberships: { some: { userId: fixtureUser.id } } },
        data: { system: 'ClinicOS+' },
      });
      const r = await mutation('auth/login')
        .send({ username: username(name), password })
        .expect(201);
      expect(r.headers['set-cookie'][0]).toContain('HttpOnly');
      expect(r.headers['set-cookie'][0]).toContain('SameSite=Lax');
      if (name === 'ownerA') cookieA = cookieOf(r);
      else cookieB = cookieOf(r);
    }
    const a = (await get('auth/me', cookieA).expect(200)).body;
    const b = (await get('auth/me', cookieB).expect(200)).body;
    orgA = a.workspaces[0].id;
    orgB = b.workspaces[0].id;
    branchA = a.workspaces[0].branches[0].id;
    branchB = b.workspaces[0].branches[0].id;
    userA = a.user.id;
    expect(orgA).not.toBe(orgB);
    expect(a.workspaces).toHaveLength(1);
    expect(a.user).not.toHaveProperty('passwordHash');
  });
  it('denies anonymous access and cross-origin/missing-CSRF mutations', async () => {
    await get(`organizations/${orgA}/branches`).expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: username('ownerA'), password })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .set('X-Clinicos-CSRF', '1')
      .send({ username: username('ownerA'), password })
      .expect(403);
  });
  it('rejects cross-tenant reads, writes, settings and role access', async () => {
    for (const route of ['branches', 'dashboard', 'roles', 'members', 'audit'])
      await get(`organizations/${orgB}/${route}`, cookieA).expect(403);
    await mutation(`organizations/${orgB}/branches`, cookieA)
      .send({ name: 'Intrusion' })
      .expect(403);
    await patch(`organizations/${orgB}/settings`, cookieA)
      .send({ name: 'Intrusion', timezone: 'Asia/Baghdad', currency: 'IQD', locale: 'ar' })
      .expect(403);
  });
  it('creates a branch and returns real persisted counts', async () => {
    const r = await mutation(`organizations/${orgA}/branches`, cookieA)
      .send({ name: 'Second', address: 'Synthetic address' })
      .expect(201);
    secondBranch = r.body.id;
    const dashboard = (await get(`organizations/${orgA}/dashboard`, cookieA).expect(200)).body;
    expect(dashboard).toMatchObject({
      branches: 2,
      members: 1,
      clinicalMetricsAvailable: false,
      financialMetricsAvailable: false,
    });
    await mutation(`organizations/${orgA}/branches`, cookieA).send({ name: 'Second' }).expect(409);
  });
  it('creates custom roles, rejects unknown permissions and protects owner invitations', async () => {
    await mutation(`organizations/${orgA}/roles`, cookieA)
      .send({ name: 'Invalid role', permissions: ['patient.view'] })
      .expect(400);
    const roles = (await get(`organizations/${orgA}/roles`, cookieA).expect(200)).body as {
      id: string;
      systemKey: string;
    }[];
    const owner = roles.find((r) => r.systemKey === 'owner')!;
    await mutation(`organizations/${orgA}/invitations`, cookieA)
      .send({ username: username('staff'), roleId: owner.id, organizationWide: true })
      .expect(403);
    roleId = (
      await mutation(`organizations/${orgA}/roles`, cookieA)
        .send({ name: 'Scoped reader', permissions: ['workspace.view'] })
        .expect(201)
    ).body.id;
  });
  it('rejects cross-tenant branch grants and leaves no invitation behind', async () => {
    const before = await service.db.invitation.count({ where: { organizationId: orgA } });
    await mutation(`organizations/${orgA}/invitations`, cookieA)
      .send({ username: username('staff'), roleId, organizationWide: false, branchIds: [branchB] })
      .expect(403);
    expect(await service.db.invitation.count({ where: { organizationId: orgA } })).toBe(before);
  });
  it('creates a token invitation storing only the digest, then binds it to the intended account', async () => {
    invitationToken = (
      await mutation(`organizations/${orgA}/invitations`, cookieA)
        .send({
          username: username('staff'),
          roleId,
          organizationWide: false,
          branchIds: [branchA],
        })
        .expect(201)
    ).body.token;
    expect(
      await service.db.invitation.findUnique({ where: { tokenHash: digest(invitationToken) } }),
    ).not.toBeNull();
    await mutation('invitations/accept', cookieB).send({ token: invitationToken }).expect(400);
    staffCookie = cookieOf(
      await mutation('auth/signup')
        .send({ name: 'Synthetic colleague', username: username('staff'), password })
        .expect(201),
    );
    await mutation('invitations/accept', staffCookie).send({ token: invitationToken }).expect(201);
    await mutation('invitations/accept', staffCookie).send({ token: invitationToken }).expect(400);
    const me = (await get('auth/me', staffCookie).expect(200)).body;
    expect(me.workspaces).toHaveLength(1);
    expect(me.workspaces[0].branches.map((b: { id: string }) => b.id)).toEqual([branchA]);
    memberId = (
      await service.db.membership.findUniqueOrThrow({
        where: { organizationId_userId: { organizationId: orgA, userId: me.user.id } },
      })
    ).id;
  });
  it('enforces branch scope and receptionist-like restrictions on the backend', async () => {
    expect(
      (await get(`organizations/${orgA}/branches`, staffCookie).expect(200)).body.map(
        (b: { id: string }) => b.id,
      ),
    ).toEqual([branchA]);
    await get(`organizations/${orgA}/dashboard?branchId=${secondBranch}`, staffCookie).expect(403);
    await get(`organizations/${orgB}/dashboard`, staffCookie).expect(403);
    await get(`organizations/${orgA}/members`, staffCookie).expect(403);
    await mutation(`organizations/${orgA}/branches`, staffCookie)
      .send({ name: 'Unauthorized' })
      .expect(403);
    await mutation(`organizations/${orgA}/roles`, staffCookie)
      .send({ name: 'Escalation', permissions: ['staff.manage'] })
      .expect(403);
  });
  it('suspends access immediately without deleting staff or audit history', async () => {
    await patch(`organizations/${orgA}/members/${memberId}`, cookieA)
      .send({ active: false })
      .expect(200);
    await get(`organizations/${orgA}/branches`, staffCookie).expect(403);
    await patch(`organizations/${orgA}/members/${memberId}`, cookieA)
      .send({ active: true })
      .expect(200);
    await get(`organizations/${orgA}/branches`, staffCookie).expect(200);
    const owner = await service.db.membership.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: orgA, userId: userA } },
    });
    await patch(`organizations/${orgA}/members/${owner.id}`, cookieA)
      .send({ active: false })
      .expect(403);
  });
  it('updates tenant settings and keeps administrative audit append-only', async () => {
    await patch(`organizations/${orgA}/settings`, cookieA)
      .send({
        name: 'Updated organization',
        timezone: 'Asia/Baghdad',
        currency: 'IQD',
        locale: 'ar',
      })
      .expect(200);
    const logs = (await get(`organizations/${orgA}/audit`, cookieA).expect(200)).body;
    expect(logs.some((l: { action: string }) => l.action === 'settings.updated')).toBe(true);
    await expect(
      service.db.auditLog.update({ where: { id: logs[0].id }, data: { action: 'tampered' } }),
    ).rejects.toThrow();
    await expect(service.db.auditLog.delete({ where: { id: logs[0].id } })).rejects.toThrow();
  });
  it('enforces composite tenant foreign keys', async () => {
    const member = await service.db.membership.findUniqueOrThrow({ where: { id: memberId } });
    await expect(
      service.db.membershipBranch.create({
        data: { organizationId: orgA, membershipId: member.id, branchId: branchB },
      }),
    ).rejects.toThrow();
  });
  it('restricts platform administration to metadata and never grants tenant access', async () => {
    await get('platform/organizations', cookieB).expect(403);
    const b = (await get('auth/me', cookieB)).body.user;
    await service.db.user.update({ where: { id: b.id }, data: { platformAdmin: true } });
    const rows = (await get('platform/organizations', cookieB).expect(200)).body;
    expect(rows.some((r: { id: string }) => r.id === orgA)).toBe(true);
    expect(Object.keys(rows[0]).sort()).toEqual(['_count', 'createdAt', 'id', 'name'].sort());
    await get(`organizations/${orgA}/branches`, cookieB).expect(403);
  });
  it('rolls back failed multi-write transactions', async () => {
    const name = `Rollback ${suffix}`;
    await expect(
      service.db.$transaction(async (tx) => {
        await tx.branch.create({ data: { organizationId: orgA, name } });
        throw new Error('Simulated dependent write failure');
      }),
    ).rejects.toThrow('Simulated');
    expect(await service.db.branch.count({ where: { organizationId: orgA, name } })).toBe(0);
  });
  it('denies expired invitations and accepts only one concurrent consumption', async () => {
    const raw = (
      await mutation(`organizations/${orgA}/invitations`, cookieA)
        .send({ username: username('ownerB'), roleId, organizationWide: true })
        .expect(201)
    ).body.token;
    const results = await Promise.all([
      mutation('invitations/accept', cookieB).send({ token: raw }),
      mutation('invitations/accept', cookieB).send({ token: raw }),
    ]);
    expect(results.map((r) => r.status).filter((s) => s === 201)).toHaveLength(1);
    expect(
      await service.db.membership.count({
        where: { organizationId: orgA, user: { username: username('ownerB') } },
      }),
    ).toBe(1);
    const expired = (
      await mutation(`organizations/${orgA}/invitations`, cookieA)
        .send({ username: username('staff'), roleId, organizationWide: true })
        .expect(201)
    ).body.token;
    await service.db.invitation.update({
      where: { tokenHash: digest(expired) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await mutation('invitations/accept', staffCookie).send({ token: expired }).expect(400);
  });
  it('validates login, password storage, revocation and session expiration', async () => {
    await mutation('auth/login')
      .send({ username: username('ownerA'), password: 'wrongpass' })
      .expect(401);
    const login = await mutation('auth/login')
      .send({ username: username('ownerA'), password })
      .expect(201);
    const cookie = cookieOf(login);
    const user = await service.db.user.findUniqueOrThrow({ where: { id: userA } });
    expect(user.passwordHash).not.toContain(password);
    await mutation('auth/logout', cookie).send({}).expect(201);
    await get('auth/me', cookie).expect(401);
    const raw = cookieA.split('=')[1];
    await service.db.session.update({
      where: { tokenHash: digest(raw) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await get('auth/me', cookieA).expect(401);
  });
});
