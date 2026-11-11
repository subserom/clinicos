import { beforeAll, afterAll, beforeEach, afterEach, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
import { ClinicService, createOrganization } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
import { baghdadDay } from '../packages/config/src/clinic-time';
let app: INestApplication, s: ClinicService;
const call = (method: string, path: string, cookie = '', body?: unknown) =>
  (request(app.getHttpServer()) as any)
    [method]('/api/' + path)
    .set('Cookie', cookie)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1')
    .send(body);
beforeAll(async () => {
  if (!process.env.TEST_DATABASE_URL?.endsWith('_test')) throw Error('Isolated test DB required');
  vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL);
  vi.stubEnv('APP_ORIGIN', 'http://localhost:3000');
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('COOKIE_SECURE', 'false');
  vi.stubEnv('DEV_DEMO_ACCESS', 'false');
});
beforeEach(async () => {
  app = await createApp();
  s = app.get(ClinicService);
});
afterEach(async () => {
  await app?.close();
});
afterAll(() => {
  vi.unstubAllEnvs();
});
async function owner(system = 'ClinicOS') {
  const u = await s.db.user.create({
    data: {
      name: 'Synthetic owner',
      username: 'export-' + randomUUID(),
      passwordHash: await hashPassword('testpass'),
    },
  });
  const org = await s.db.$transaction((tx) =>
    createOrganization(tx, u.id, 'Synthetic ' + system, 'Main site'),
  );
  await s.db.organization.update({ where: { id: org.id }, data: { system } });
  const branch = await s.db.branch.findFirstOrThrow({ where: { organizationId: org.id } });
  return {
    org: org.id,
    branch: branch.id,
    user: u.id,
    cookie: 'clinicos_session=' + (await s.newSession(u.id)),
  };
}
async function person(a: Awaited<ReturnType<typeof owner>>, file = 1, branch = a.branch) {
  return s.db.patient.create({
    data: {
      organizationId: a.org,
      branchId: branch,
      fileNumber: file,
      name: 'Synthetic visitor ' + file,
    },
  });
}
it('exports only the owner tenant, preserves records and attachments, omits authentication secrets and audits the download', async () => {
  const a = await owner(),
    b = await owner(),
    p = await person(a),
    other = await person(b);
  const file = await s.db.clinicalAttachment.create({
    data: {
      organizationId: a.org,
      branchId: a.branch,
      patientId: p.id,
      filename: 'synthetic.txt',
      mime: 'text/plain',
      contentBase64: 'c3ludGhldGlj',
      uploadedBy: a.user,
    },
  });
  const queue = await s.db.queueEntry.create({
    data: {
      organizationId: a.org,
      branchId: a.branch,
      patientId: p.id,
      day: baghdadDay(),
      number: 1,
      status: 'completed',
    },
  });
  const visit = await s.db.visit.create({
    data: {
      organizationId: a.org,
      branchId: a.branch,
      patientId: p.id,
      queueId: queue.id,
      doctorId: a.user,
      doctorName: 'Synthetic doctor',
    },
  });
  const item = await s.db.inventoryItem.create({
    data: {
      organizationId: a.org,
      branchId: a.branch,
      name: 'Synthetic material',
      quantity: 5,
      unitCost: 100,
    },
  });
  const material = await s.db.visitMaterial.create({
    data: { visitId: visit.id, branchId: a.branch, itemId: item.id, quantity: 1, unitCost: 100 },
  });
  const correction = await s.db.visitCorrection.create({
    data: {
      visitId: visit.id,
      doctorId: a.user,
      doctorName: 'Synthetic doctor',
      text: 'Synthetic correction',
    },
  });
  await call('post', 'organizations/' + a.org + '/export', '', {}).expect(401);
  await call('post', 'organizations/' + a.org + '/export', b.cookie, {}).expect(403);
  const r = await call('post', 'organizations/' + a.org + '/export', a.cookie, {}).expect(201);
  expect(r.body.tables.visitMaterial[0].id).toBe(material.id);
  expect(r.body.tables.visitCorrection[0].id).toBe(correction.id);
  expect(r.headers['content-disposition']).toContain('attachment;');
  expect(r.headers['cache-control']).toBe('no-store');
  expect(r.body.tables.patient.map((p: any) => p.id)).toEqual([p.id]);
  expect(JSON.stringify(r.body)).not.toContain(other.id);
  expect(r.body.tables.clinicalAttachment[0].id).toBe(file.id);
  expect(r.body.tables.clinicalAttachment[0].contentBase64).toBe('c3ludGhldGlj');
  expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|tokenHash|developerDemoKey/);
  expect(
    await s.db.auditLog.count({ where: { organizationId: a.org, action: 'data.exported' } }),
  ).toBe(1);
  const role = await s.db.role.findFirstOrThrow({
    where: { organizationId: a.org, systemKey: 'doctor' },
  });
  await s.db.membership.create({
    data: { organizationId: a.org, userId: b.user, roleId: role.id, organizationWide: true },
  });
  await call('post', 'organizations/' + a.org + '/export', b.cookie, {}).expect(403);
  await s.db.organization.update({ where: { id: a.org }, data: { accessEnabled: false } });
  await call('post', 'organizations/' + a.org + '/export', a.cookie, {}).expect(403);
});
it('keeps platform downloads administrative and never grants platform owners medical export access', async () => {
  const a = await owner(),
    p = await person(a),
    u = await s.db.user.create({
      data: {
        name: 'Synthetic platform owner',
        passwordHash: await hashPassword('testpass'),
        platformAdmin: true,
      },
    }),
    cookie = 'clinicos_session=' + (await s.newSession(u.id));
  const r = await call('post', 'platform/export', cookie, {}).expect(201);
  expect(r.body.format).toBe('ClinicOS-platform-export');
  expect(JSON.stringify(r.body)).not.toContain(p.id);
  expect(r.body).not.toHaveProperty('patient');
  expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|tokenHash/);
  await call('post', 'platform/export', a.cookie, {}).expect(403);
  await call('post', 'organizations/' + a.org + '/export', cookie, {}).expect(403);
});
it('limits waiting displays to current permitted queues and returns no clinical details', async () => {
  const a = await owner(),
    b = await owner(),
    p = await person(a);
  const second = await s.db.branch.create({
    data: { organizationId: a.org, name: 'Main site', address: 'Second address' },
  });
  await s.db.queueEntry.create({
    data: {
      organizationId: a.org,
      branchId: a.branch,
      patientId: p.id,
      day: baghdadDay(),
      number: 1,
      status: 'in_progress',
    },
  });
  await s.db.queueEntry.create({
    data: {
      organizationId: a.org,
      branchId: a.branch,
      patientId: p.id,
      day: '2020-01-01',
      number: 1,
      status: 'arrived',
    },
  });
  await call('get', 'organizations/' + a.org + '/waiting-display').expect(401);
  await call('get', 'organizations/' + a.org + '/waiting-display', b.cookie).expect(403);
  await s.db.organization.update({ where: { id: a.org }, data: { specialty: 'cardiology' } });
  const d = (
    await call(
      'get',
      'organizations/' + a.org + '/waiting-display?branch=' + a.branch,
      a.cookie,
    ).expect(200)
  ).body;
  expect(d.rows).toHaveLength(1);
  expect(d.specialty).toBeTruthy();
  expect(d.specialty).not.toBe('cardiology');
  expect(d.rows[0].current).toBe(true);
  expect(d.rows[0].name).toBe(p.name);
  expect(d.rows[0]).not.toHaveProperty('diagnosis');
  expect(d.rows[0]).not.toHaveProperty('phone');
  const role = await s.db.role.findFirstOrThrow({
      where: { organizationId: a.org, systemKey: 'doctor' },
    }),
    m = await s.db.membership.create({
      data: { organizationId: a.org, userId: b.user, roleId: role.id, organizationWide: false },
    });
  await s.db.membershipBranch.create({
    data: { organizationId: a.org, membershipId: m.id, branchId: a.branch },
  });
  await call(
    'get',
    'organizations/' + a.org + '/waiting-display?branch=' + second.id,
    b.cookie,
  ).expect(403);
  expect(
    (await call('get', 'organizations/' + a.org + '/waiting-display', b.cookie)).body.rows,
  ).toHaveLength(1);
  const portfolio = (await call('get', 'clinic-portfolio', a.cookie).expect(200)).body;
  expect(portfolio.rows.map((r: any) => r.id)).toContain(second.id);
  expect(portfolio.rows.find((r: any) => r.id === a.branch).patients).toBe(1);
  await expect(
    s.db.branch.create({
      data: { organizationId: a.org, name: 'Main site', address: 'Second address' },
    }),
  ).rejects.toMatchObject({ code: 'P2002' });
});

it('offers a combined complex TV queue with each destination while preserving independent doctor numbers', async () => {
  const a = await owner('ClinicOS+'),
    second = await s.db.branch.create({
      data: { organizationId: a.org, name: 'Second doctor', address: 'Room 2' },
    });
  await s.db.complexDestination.create({
    data: {
      organizationId: a.org,
      branchId: a.branch,
      name: 'First doctor',
      kind: 'doctor',
      room: 'Room 1',
    },
  });
  await s.db.complexDestination.create({
    data: {
      organizationId: a.org,
      branchId: second.id,
      name: 'Second doctor',
      kind: 'doctor',
      room: 'Room 2',
    },
  });
  const first = await person(a),
    other = await person(a, 1, second.id);
  for (const [branch, patient] of [
    [a.branch, first.id],
    [second.id, other.id],
  ])
    await s.db.queueEntry.create({
      data: {
        organizationId: a.org,
        branchId: branch,
        patientId: patient,
        day: baghdadDay(),
        number: 1,
        status: 'arrived',
      },
    });
  const combined = (
    await call('get', 'organizations/' + a.org + '/waiting-display', a.cookie).expect(200)
  ).body;
  expect(combined.system).toBe('ClinicOS+');
  expect(combined.rows).toHaveLength(2);
  expect(combined.rows.map((r: any) => r.number)).toEqual([1, 1]);
  expect(new Set(combined.rows.map((r: any) => r.destination)).size).toBe(2);
  expect(
    (await call('get', 'organizations/' + a.org + '/waiting-display?branch=' + second.id, a.cookie))
      .body.rows,
  ).toHaveLength(1);
});
