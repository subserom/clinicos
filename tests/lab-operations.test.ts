import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
import { ClinicService, createOrganization } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
import { LocalAttachmentStorage } from '../apps/api/src/storage/local';
import { requireTestDatabaseURL } from './test-database';
import { baghdadDay, addDays } from '../packages/config/src/clinic-time';
import { scheduleSchema, scheduleSlots } from '../packages/contracts/src/schedules';
let app: INestApplication, s: ClinicService;
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', requireTestDatabaseURL());
  vi.stubEnv('APP_ORIGIN', 'http://localhost:3000');
  vi.stubEnv('COOKIE_SECURE', 'false');
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('ATTACHMENT_STORAGE', 'local');
  vi.stubEnv('ATTACHMENT_LOCAL_ROOT', '/tmp/clinicos-lab-files-test');
  app = await createApp();
  s = app.get(ClinicService);
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
async function fixture(specialty = 'pathology') {
  const user = await s.db.user.create({
      data: {
        name: 'Synthetic lab operator',
        username: 'lab-ops-' + randomUUID(),
        passwordHash: await hashPassword('testpass'),
      },
    }),
    org = await s.db.$transaction((tx) =>
      createOrganization(tx, user.id, 'Synthetic laboratory', 'Synthetic site'),
    );
  await s.db.organization.update({
    where: { id: org.id },
    data: { system: 'LabOS', labSpecialties: ['pathology', 'radiology', 'dental', 'optics'] },
  });
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
    data: { labScopes: ['pathology', 'radiology', 'dental', 'optics'] },
  });
  const branch = await s.db.branch.findFirstOrThrow({ where: { organizationId: org.id } }),
    cookie = 'clinicos_session=' + (await s.newSession(user.id));
  const call = (
    method: string,
    path: string,
    body?: unknown,
    target = branch.id,
    scope = specialty,
  ) =>
    (request(app.getHttpServer()) as any)
      [method]('/api/specialist/LabOS/' + target + path + '?specialty=' + scope)
      .set('Cookie', cookie)
      .set('Origin', 'http://localhost:3000')
      .set('X-Clinicos-CSRF', '1')
      .send(body);
  const definition = {
    schemaVersion: 1,
    title: 'Synthetic report',
    fields: [
      {
        id: 'measured',
        label: 'قياس صناعي',
        type: 'measurement',
        units: ['test-unit'],
        required: true,
        description: 'Synthetic reference text only',
      },
      { id: 'notes', label: 'ملاحظات صناعية', type: 'long_text', required: false },
    ],
  };
  const service = { code: 'SYNTHETIC_TEST', name: 'Synthetic service', price: 1000, definition };
  const published = (await call('post', '/operations/catalog', service).expect(201)).body;
  const create = async (extra = {}) =>
    (
      await call('post', '/requests', {
        reference: 'SYNTHETIC-REFERENCE',
        service: 'Synthetic service',
        price: 1000,
        paid: 0,
        method: 'cash',
        serviceVersionId: published.versionId,
        requestKey: randomUUID(),
        ...extra,
      }).expect(201)
    ).body;
  return { user, org, branch, cookie, call, published, definition, service, create };
}
for (const specialty of ['pathology', 'radiology', 'dental', 'optics'])
  it(
    'versions ' +
      specialty +
      ' templates and validates manual results without changing prior snapshots',
    async () => {
      const f = await fixture(specialty),
        row = await f.create();
      expect(row.templateSnapshot.number).toBe(1);
      await f
        .call('post', '/operations/catalog/' + f.published.id + '/versions', {
          ...f.service,
          expectedVersion: 0,
          definition: {
            ...f.definition,
            fields: [
              ...f.definition.fields,
              { id: 'new_field', label: 'حقل إصدار ثانٍ', type: 'short_text', required: true },
            ],
          },
        })
        .expect(201);
      await f
        .call('patch', '/requests/' + row.id, {
          version: 0,
          status: 'in_progress',
          details: {},
          values: { measured: { value: 3, unit: 'wrong' } },
        })
        .expect(400);
      await f
        .call('patch', '/requests/' + row.id, {
          version: 0,
          status: 'in_progress',
          details: {},
          values: { injected: 'bad' },
        })
        .expect(400);
      await f
        .call('patch', '/requests/' + row.id, {
          version: 0,
          status: 'in_progress',
          details: {},
          values: {},
        })
        .expect(200);
      await f
        .call('patch', '/requests/' + row.id, {
          version: 1,
          status: 'review',
          details: {},
          values: {},
        })
        .expect(400);
      const values = {
        measured: { value: 12, unit: 'test-unit' },
        notes: 'SYNTHETIC PRIVATE RESULT',
      };
      await f
        .call('patch', '/requests/' + row.id, { version: 1, status: 'review', details: {}, values })
        .expect(200);
      await f
        .call('patch', '/requests/' + row.id, {
          version: 2,
          status: 'approved',
          details: {},
          values: { ...values, notes: 'changed' },
        })
        .expect(409);
      await f
        .call('patch', '/requests/' + row.id, {
          version: 2,
          status: 'approved',
          details: {},
          values,
        })
        .expect(200);
      await f
        .call('patch', '/requests/' + row.id, {
          version: 3,
          status: 'delivered',
          details: {},
          values,
        })
        .expect(200);
      const old = (await f.call('get', '').expect(200)).body.requests.find(
        (r: any) => r.id === row.id,
      );
      expect(old.resultValues).toEqual(values);
      expect(old.templateSnapshot.number).toBe(1);
      expect(old.templateSnapshot.definition.fields).toHaveLength(2);
      await expect(
        s.db.labServiceVersion.update({ where: { id: f.published.versionId }, data: { price: 2 } }),
      ).rejects.toThrow();
      await expect(
        s.db.labRequest.update({ where: { id: row.id }, data: { resultValues: { measured: 1 } } }),
      ).rejects.toThrow();
    },
  );
it('enforces specialty, branch, tenant and reception redaction on snapshots, results, approval and files', async () => {
  const f = await fixture(),
    other = await fixture(),
    row = await f.create();
  await other.call('get', '', undefined, f.branch.id).expect(403);
  const role = await s.db.role.create({
    data: {
      organizationId: f.org.id,
      name: 'Synthetic reception',
      permissions: ['workspace.view', 'lab.requests'],
    },
  });
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: f.org.id, userId: f.user.id } },
    data: { roleId: role.id, labScopes: ['pathology'], organizationWide: false },
  });
  await s.db.membershipBranch.create({
    data: {
      organizationId: f.org.id,
      membershipId: (
        await s.db.membership.findUniqueOrThrow({
          where: { organizationId_userId: { organizationId: f.org.id, userId: f.user.id } },
        })
      ).id,
      branchId: f.branch.id,
    },
  });
  const data = (await f.call('get', '').expect(200)).body;
  expect(data.requests[0]).toMatchObject({ details: {}, resultValues: {}, templateSnapshot: null });
  await f.call('get', '/requests/' + row.id + '/files').expect(403);
  await f
    .call('patch', '/requests/' + row.id, { version: 0, status: 'in_progress', details: {} })
    .expect(403);
  await f.call('get', '/operations', undefined, f.branch.id, 'radiology').expect(403);
  await f.call('post', '/operations/catalog', f.service).expect(403);
  const sibling = await s.db.branch.create({
    data: { organizationId: f.org.id, name: 'Synthetic sibling' },
  });
  await f.call('get', '/operations', undefined, sibling.id).expect(403);
});
it('verifies private files, safe retry cleanup, report lock and exact request binding', async () => {
  const f = await fixture(),
    row = await f.create(),
    other = await f.create(),
    file = {
      filename: 'synthetic.png',
      mime: 'image/png',
      requestKey: randomUUID(),
      contentBase64: Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        Buffer.alloc(64000),
      ]).toString('base64'),
    },
    path = '/requests/' + row.id + '/files';
  vi.spyOn(LocalAttachmentStorage.prototype, 'put').mockRejectedValueOnce(
    Error('Synthetic unavailable storage'),
  );
  await f.call('post', path, file).expect(503);
  vi.restoreAllMocks();
  expect(await s.db.labAttachment.count({ where: { requestId: row.id } })).toBe(0);
  const uploaded = (await f.call('post', path, file).expect(201)).body;
  await f.call('post', path, file).expect(201);
  expect(await s.db.labAttachment.count({ where: { requestId: row.id } })).toBe(1);
  expect(uploaded).not.toHaveProperty('storageKey');
  const downloaded = (await f.call('get', path + '/' + uploaded.id).expect(200)).body;
  expect(downloaded.contentBase64).toBe(file.contentBase64);
  const portable = (
    await request(app.getHttpServer())
      .post('/api/organizations/' + f.org.id + '/export')
      .set('Cookie', f.cookie)
      .set('Origin', 'http://localhost:3000')
      .set('X-Clinicos-CSRF', '1')
      .send({})
      .expect(201)
  ).body;
  expect(portable.tables.labAttachment.find((v: any) => v.id === uploaded.id).contentBase64).toBe(
    file.contentBase64,
  );
  expect(portable.tables.labServiceVersion).toHaveLength(1);

  await f.call('get', '/requests/' + other.id + '/files/' + uploaded.id).expect(404);
  await f
    .call('post', path, { ...file, requestKey: randomUUID(), filename: '../unsafe.png' })
    .expect(400);
  await f
    .call('patch', '/requests/' + row.id, {
      version: 0,
      status: 'in_progress',
      details: {},
      values: {},
    })
    .expect(200);
  await f
    .call('patch', '/requests/' + row.id, {
      version: 1,
      status: 'review',
      details: {},
      values: { measured: { value: 2, unit: 'test-unit' } },
    })
    .expect(200);
  await f.call('post', path, { ...file, requestKey: randomUUID() }).expect(409);
  const events = await s.db.auditLog.findMany({
    where: { organizationId: f.org.id, action: { startsWith: 'lab.attachment' } },
  });
  expect(events.length).toBeGreaterThan(2);
  expect(JSON.stringify(events)).not.toContain(file.filename);
});
it('serializes appointment capacity, rejects past/outside slots and links one request without duplicate billing', async () => {
  const f = await fixture(),
    day = addDays(baghdadDay(), 1),
    weekday = new Date(day + 'T12:00:00+03:00').getUTCDay(),
    schedule = {
      slotMinutes: 30,
      capacity: 1,
      windows: [{ weekday, start: '09:00', end: '10:00' }],
    };
  await f.call('patch', '/operations/schedule', { version: 0, schedule }).expect(200);
  const booking = {
    requestKey: randomUUID(),
    reference: 'SYNTHETIC-REFERENCE',
    phone: '000',
    serviceVersionId: f.published.versionId,
    day,
    time: '09:00',
  };
  await f.call('post', '/operations/appointments', { ...booking, time: '10:00' }).expect(400);
  const results = await Promise.all([
    f.call('post', '/operations/appointments', booking),
    f.call('post', '/operations/appointments', { ...booking, requestKey: randomUUID() }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  const a = results.find((r) => r.status === 201)!.body;
  await f
    .call('post', '/operations/appointments', { ...booking, requestKey: a.requestKey })
    .expect(201);
  await f
    .call('patch', '/operations/schedule', {
      version: 1,
      schedule: { ...schedule, windows: [{ weekday, start: '10:00', end: '11:00' }] },
    })
    .expect(409);
  await f.create({ appointmentId: a.id });
  await f
    .call('post', '/requests', {
      reference: booking.reference,
      service: 'Synthetic service',
      price: 1000,
      paid: 0,
      serviceVersionId: f.published.versionId,
      appointmentId: a.id,
      requestKey: randomUUID(),
    })
    .expect(409);
  expect(await s.db.labRequest.count({ where: { branchId: f.branch.id } })).toBe(1);
  const state = (await f.call('get', '/operations').expect(200)).body.appointments[0];
  expect(state.requestId).toBeTruthy();
  expect(state.status).toBe('arrived');
});
it('rejects executable or mismatched schemas and overlapping work windows', async () => {
  const f = await fixture();
  await f
    .call('post', '/operations/catalog', {
      ...f.service,
      code: 'OTHER',
      definition: { ...f.definition, script: 'alert(1)' },
    })
    .expect(400);
  await f
    .call('post', '/operations/catalog', {
      ...f.service,
      code: 'OTHER',
      definition: {
        ...f.definition,
        fields: [{ id: 'code', label: 'Unsafe', type: 'custom', widget: 'javascript' }],
      },
    })
    .expect(400);
  const bad = {
    slotMinutes: 30,
    capacity: 1,
    windows: [
      { weekday: 0, start: '09:00', end: '11:00' },
      { weekday: 0, start: '10:00', end: '12:00' },
    ],
  };
  expect(scheduleSchema.safeParse(bad).success).toBe(false);
  expect(
    scheduleSlots(
      { slotMinutes: 30, capacity: 1, windows: [{ weekday: 0, start: '09:00', end: '10:00' }] },
      '2026-11-15',
    ),
  ).toEqual(['09:00', '09:30']);
});
