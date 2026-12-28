import { requireTestDatabaseURL } from './test-database';
import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createApp } from '../apps/api/src/app';
import { ClinicService, createOrganization } from '../apps/api/src/service';
import { hostedSessionGet } from '../apps/api/src/vercel';
import { hashPassword } from '../apps/api/src/security';
import { baghdadDay, addDays } from '../packages/config/src/clinic-time';
let app: INestApplication, s: ClinicService;
const today = baghdadDay();
const call = (method: string, path: string, cookie: string, body?: unknown) =>
  (request(app.getHttpServer()) as any)
    [method]('/api/specialist/' + path)
    .set('Cookie', cookie)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1')
    .send(body);
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', requireTestDatabaseURL());
  vi.stubEnv('APP_ORIGIN', 'http://localhost:3000');
  vi.stubEnv('COOKIE_SECURE', 'false');
  vi.stubEnv('NODE_ENV', 'test');
  app = await createApp();
  s = app.get(ClinicService);
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
async function account(system = 'PharmaOS') {
  const user = await s.db.user.create({
    data: {
      name: 'Synthetic specialist',
      username: 'spec-' + randomUUID(),
      passwordHash: await hashPassword('testpass'),
    },
  });
  const org = await s.db.$transaction((tx) =>
    createOrganization(tx, user.id, 'Synthetic ' + system, 'Synthetic site'),
  );
  await s.db.organization.update({
    where: { id: org.id },
    data: {
      system,
      labSpecialties: system === 'LabOS' ? ['pathology', 'radiology', 'dental', 'optics'] : [],
    },
  });
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
    data: { labScopes: ['pathology', 'radiology', 'dental', 'optics'] },
  });
  const branch = await s.db.branch.findFirstOrThrow({ where: { organizationId: org.id } });
  return {
    org: org.id,
    user: user.id,
    branch: branch.id,
    cookie: 'clinicos_session=' + (await s.newSession(user.id)),
  };
}
it('keeps hosted reads scoped to the current session and consistent with the JSON API', async () => {
  const pharmacy = await account(),
    other = await account();
  const token = pharmacy.cookie.split('=')[1];
  const path = '/api/specialist/PharmaOS/' + pharmacy.branch;
  const access = '/api/auth/access?system=PharmaOS';
  const response = await call('get', 'PharmaOS/' + pharmacy.branch, pharmacy.cookie).expect(200);
  expect(await hostedSessionGet(token, access)).toMatchObject({
    ok: true,
    data: { system: 'PharmaOS', ready: true },
  });
  expect(await hostedSessionGet(token, path)).toEqual({ ok: true, data: response.body });
  expect(await hostedSessionGet(other.cookie.split('=')[1], path)).toEqual({
    ok: false,
    status: 403,
  });
  expect(await hostedSessionGet(token, '/api/auth/access?system=ClinicOS')).toEqual({
    ok: false,
    status: 403,
  });
  expect(await hostedSessionGet(token, '/api/auth/logout')).toEqual({ ok: false, status: 404 });
  await s.db.organization.update({ where: { id: pharmacy.org }, data: { accessEnabled: false } });
  for (const route of [path, access])
    expect(await hostedSessionGet(token, route)).toEqual({ ok: false, status: 403 });
  await s.db.session.deleteMany({ where: { userId: pharmacy.user } });
  for (const route of [path, access, '/api/auth/me'])
    expect(await hostedSessionGet(token, route)).toEqual({ ok: false, status: 401 });
});

it('validates the lab specialty on hosted workspace entry and data reads', async () => {
  const lab = await account('LabOS'),
    token = lab.cookie.split('=')[1];
  await s.db.membership.updateMany({
    where: { userId: lab.user },
    data: { labScopes: ['pathology'] },
  });
  for (const path of [
    '/api/auth/access?system=LabOS&',
    '/api/specialist/LabOS/' + lab.branch + '?',
  ]) {
    expect(await hostedSessionGet(token, path + 'specialty=pathology')).toMatchObject({ ok: true });
    expect(await hostedSessionGet(token, path + 'specialty=radiology')).toEqual({
      ok: false,
      status: 403,
    });
  }
});

async function product(a: Awaited<ReturnType<typeof account>>) {
  return (
    await call('post', 'PharmaOS/' + a.branch + '/products', a.cookie, {
      name: 'Synthetic medicine',
      scientificName: 'Test generic',
      strength: '500 mg',
      barcode: randomUUID(),
      unit: 'علبة',
      price: 1000,
      lowThreshold: 2,
    }).expect(201)
  ).body;
}
async function purchase(
  a: Awaited<ReturnType<typeof account>>,
  p: string,
  quantity = 10,
  expiresOn = addDays(today, 30),
) {
  const c = (
    await call('post', 'PharmaOS/' + a.branch + '/contacts', a.cookie, {
      name: 'Synthetic supplier',
      kind: 'supplier',
    }).expect(201)
  ).body;
  const body = {
    contactId: c.id,
    day: today,
    paid: 0,
    requestKey: randomUUID(),
    lines: [{ productId: p, batch: 'BATCH-TEST', expiresOn, quantity, unitCost: 500 }],
  };
  return {
    body,
    result: await call('post', 'PharmaOS/' + a.branch + '/purchases', a.cookie, body).expect(201),
  };
}
it('records purchases and cash/credit sales, uses earliest valid stock, and keeps retry and payment effects idempotent', async () => {
  const a = await account(),
    p = await product(a);
  const buying = await purchase(a, p.id);
  await call('post', 'PharmaOS/' + a.branch + '/purchases', a.cookie, buying.body).expect(201);
  await call('post', 'PharmaOS/' + a.branch + '/purchases', a.cookie, {
    ...buying.body,
    paid: 1,
  }).expect(409);
  expect(await s.db.pharmacyBatch.count({ where: { branchId: a.branch } })).toBe(1);
  await s.db.pharmacyBatch.createMany({
    data: [
      {
        organizationId: a.org,
        branchId: a.branch,
        productId: p.id,
        batch: 'EXPIRED',
        expiresOn: addDays(today, -1),
        quantity: 5,
        unitCost: 500,
      },
      {
        organizationId: a.org,
        branchId: a.branch,
        productId: p.id,
        batch: 'FIRST',
        expiresOn: addDays(today, 1),
        quantity: 2,
        unitCost: 500,
      },
    ],
  });
  const customer = (
    await call('post', 'PharmaOS/' + a.branch + '/contacts', a.cookie, {
      name: 'Synthetic customer',
      kind: 'customer',
    }).expect(201)
  ).body;
  const body = {
    contactId: customer.id,
    requestKey: randomUUID(),
    paid: 1000,
    lines: [{ productId: p.id, quantity: 3 }],
  };
  const sold = (await call('post', 'PharmaOS/' + a.branch + '/sales', a.cookie, body).expect(201))
    .body;
  await call('post', 'PharmaOS/' + a.branch + '/sales', a.cookie, body).expect(201);
  await call('post', 'PharmaOS/' + a.branch + '/sales', a.cookie, { ...body, paid: 2000 }).expect(
    409,
  );
  const batches = await s.db.pharmacyBatch.findMany({ where: { branchId: a.branch } });
  expect(batches.find((b) => b.batch === 'EXPIRED')?.quantity).toBe(5);
  expect(batches.find((b) => b.batch === 'FIRST')?.quantity).toBe(0);
  expect(batches.find((b) => b.batch === 'BATCH-TEST')?.quantity).toBe(9);
  expect(sold.total).toBe(3000);
  const receipt = { amount: 2000, day: today, requestKey: randomUUID() };
  await call(
    'post',
    'PharmaOS/' + a.branch + '/invoices/' + sold.id + '/receipts',
    a.cookie,
    receipt,
  ).expect(201);
  await call(
    'post',
    'PharmaOS/' + a.branch + '/invoices/' + sold.id + '/receipts',
    a.cookie,
    receipt,
  ).expect(201);
  expect(await s.db.systemReceipt.count({ where: { invoiceId: sold.id } })).toBe(2);
  await call('post', 'PharmaOS/' + a.branch + '/invoices/' + sold.id + '/receipts', a.cookie, {
    ...receipt,
    requestKey: randomUUID(),
    amount: 1,
  }).expect(400);
});
it('rejects overselling and unnamed credit sales atomically, including two simultaneous checkouts', async () => {
  const a = await account(),
    p = await product(a);
  await purchase(a, p.id, 2);
  const sale = { requestKey: randomUUID(), paid: 0, lines: [{ productId: p.id, quantity: 1 }] };
  await call('post', 'PharmaOS/' + a.branch + '/sales', a.cookie, sale).expect(400);
  expect(
    (await s.db.pharmacyBatch.findFirstOrThrow({ where: { branchId: a.branch } })).quantity,
  ).toBe(2);
  const outcomes = await Promise.all(
    [1, 2].map(() =>
      call('post', 'PharmaOS/' + a.branch + '/sales', a.cookie, {
        ...sale,
        requestKey: randomUUID(),
        paid: 2000,
        lines: [{ productId: p.id, quantity: 2 }],
      }),
    ),
  );
  expect(outcomes.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(
    (await s.db.pharmacyBatch.findFirstOrThrow({ where: { branchId: a.branch } })).quantity,
  ).toBe(0);
});
it('enforces tenant, site, system and role permissions and redacts purchase costs for pharmacy sales staff', async () => {
  const a = await account(),
    other = await account(),
    p = await product(a);
  await purchase(a, p.id);
  await call('get', 'PharmaOS/' + a.branch, other.cookie).expect(403);
  await call('get', 'PharmaOS/' + a.branch, '').expect(401);
  await call('get', 'LabOS/' + a.branch + '?specialty=pathology', a.cookie).expect(403);
  const member = await s.db.membership.findUniqueOrThrow({
    where: { organizationId_userId: { organizationId: a.org, userId: a.user } },
  });
  const role = await s.db.role.create({
    data: {
      organizationId: a.org,
      name: 'Synthetic cashier ' + randomUUID(),
      permissions: ['workspace.view', 'pharmacy.sell'],
    },
  });
  await s.db.membership.update({
    where: { id: member.id },
    data: { roleId: role.id, organizationWide: false },
  });
  await s.db.membershipBranch.create({
    data: { organizationId: a.org, membershipId: member.id, branchId: a.branch },
  });
  const data = (await call('get', 'PharmaOS/' + a.branch, a.cookie).expect(200)).body;
  expect(data.products[0].batches[0]).not.toHaveProperty('unitCost');
  expect(data.invoices).toHaveLength(0);
  expect(data.contacts).toHaveLength(0);
  await call('post', 'PharmaOS/' + a.branch + '/products', a.cookie, { name: 'Forbidden' }).expect(
    403,
  );
  const branch = await s.db.branch.create({ data: { organizationId: a.org, name: 'Other site' } });
  await call('get', 'PharmaOS/' + branch.id, a.cookie).expect(403);
  await s.db.organization.update({ where: { id: a.org }, data: { accessEnabled: false } });
  await call('get', 'PharmaOS/' + a.branch, a.cookie).expect(403);
});
for (const specialty of ['pathology', 'radiology', 'dental', 'optics'])
  it(
    'persists ' +
      specialty +
      ' workflow with version checks, approval lock, receipts and tenant-scoped fields',
    async () => {
      const a = await account('LabOS'),
        path = 'LabOS/' + a.branch;
      const input = {
        reference: 'SYNTHETIC-001',
        service: 'Synthetic service',
        price: 20000,
        paid: 5000,
        requestKey: randomUUID(),
      };
      const created = (
        await call('post', path + '/requests?specialty=' + specialty, a.cookie, input).expect(201)
      ).body;
      await call('post', path + '/requests?specialty=' + specialty, a.cookie, input).expect(201);
      await call('post', path + '/requests?specialty=' + specialty, a.cookie, {
        ...input,
        service: 'Changed service',
      }).expect(409);
      expect(await s.db.labRequest.count({ where: { branchId: a.branch } })).toBe(1);
      const fields: Record<string, string> = {
          pathology: 'tests',
          radiology: 'description',
          dental: 'work',
          optics: 'od',
        },
        details = { [fields[specialty]]: 'Synthetic draft only' };
      const update = (body: unknown) =>
        call('patch', path + '/requests/' + created.id + '?specialty=' + specialty, a.cookie, body);
      await update({ version: 0, status: 'approved', details }).expect(409);
      await update({ version: 0, status: 'in_progress', details }).expect(200);
      await update({ version: 0, status: 'review', details }).expect(409);
      await update({ version: 1, status: 'review', details }).expect(200);
      await update({
        version: 2,
        status: 'approved',
        details: { ...details, notes: 'Injected changed report' },
      }).expect(specialty === 'pathology' || specialty === 'dental' ? 409 : 400);
      await update({ version: 2, status: 'approved', details }).expect(200);
      await update({ version: 3, status: 'in_progress', details }).expect(409);
      await update({ version: 3, status: 'delivered', details: {} }).expect(200);
      const row = await s.db.labRequest.findUniqueOrThrow({ where: { id: created.id } });
      expect(row.details).toEqual(details);
      expect(row.approvedBy).toBe(a.user);
      expect(row.status).toBe('delivered');
      const receipt = { amount: 15000, day: today, requestKey: randomUUID() };
      await call(
        'post',
        path + '/invoices/' + row.invoiceId + '/receipts?specialty=' + specialty,
        a.cookie,
        receipt,
      ).expect(201);
      await call(
        'post',
        path + '/invoices/' + row.invoiceId + '/receipts?specialty=' + specialty,
        a.cookie,
        receipt,
      ).expect(201);
      expect(await s.db.systemReceipt.count({ where: { invoiceId: row.invoiceId } })).toBe(2);
    },
  );
it('rejects unauthorized lab specialties and approval, and does not return results to reception staff', async () => {
  const a = await account('LabOS'),
    path = 'LabOS/' + a.branch;
  const created = (
    await call('post', path + '/requests?specialty=pathology', a.cookie, {
      reference: 'SYNTHETIC-002',
      service: 'Synthetic CBC',
      price: 0,
      paid: 0,
      requestKey: randomUUID(),
    }).expect(201)
  ).body;
  await call('patch', path + '/requests/' + created.id + '?specialty=pathology', a.cookie, {
    version: 0,
    status: 'in_progress',
    details: { tests: 'Private synthetic draft' },
  }).expect(200);
  const member = await s.db.membership.findUniqueOrThrow({
    where: { organizationId_userId: { organizationId: a.org, userId: a.user } },
  });
  const role = await s.db.role.create({
    data: {
      organizationId: a.org,
      name: 'Synthetic reception ' + randomUUID(),
      permissions: ['workspace.view', 'lab.requests'],
    },
  });
  await s.db.membership.update({
    where: { id: member.id },
    data: { roleId: role.id, labScopes: ['pathology'] },
  });
  await call('get', path + '?specialty=radiology', a.cookie).expect(403);
  const data = (await call('get', path + '?specialty=pathology', a.cookie).expect(200)).body;
  expect(data.requests[0].details).toEqual({});
  await call('patch', path + '/requests/' + created.id + '?specialty=pathology', a.cookie, {
    version: 1,
    status: 'review',
    details: { tests: 'Private synthetic draft' },
  }).expect(403);
  await s.db.role.update({
    where: { id: role.id },
    data: { permissions: ['workspace.view', 'lab.results'] },
  });
  await call('patch', path + '/requests/' + created.id + '?specialty=pathology', a.cookie, {
    version: 1,
    status: 'review',
    details: { tests: 'Private synthetic draft' },
  }).expect(200);
  await call('patch', path + '/requests/' + created.id + '?specialty=pathology', a.cookie, {
    version: 2,
    status: 'approved',
    details: { tests: 'Private synthetic draft' },
  }).expect(403);
});
it('limits inventory staff to purchase invoices, hides lab requests from workspace-only roles, and preserves CSRF enforcement', async () => {
  const a = await account(),
    p = await product(a);
  await purchase(a, p.id);
  await call('post', 'PharmaOS/' + a.branch + '/sales', a.cookie, {
    requestKey: randomUUID(),
    paid: 1000,
    lines: [{ productId: p.id, quantity: 1 }],
  }).expect(201);
  const role = await s.db.role.create({
    data: {
      organizationId: a.org,
      name: 'Stock only ' + randomUUID(),
      permissions: ['workspace.view', 'pharmacy.manage'],
    },
  });
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: a.org, userId: a.user } },
    data: { roleId: role.id },
  });
  const stockData = (await call('get', 'PharmaOS/' + a.branch, a.cookie).expect(200)).body;
  expect(stockData.invoices.map((i: any) => i.kind)).toEqual(['purchase']);
  await request(app.getHttpServer())
    .post('/api/specialist/PharmaOS/' + a.branch + '/products')
    .set('Cookie', a.cookie)
    .set('Origin', 'http://localhost:3000')
    .send({})
    .expect(403);
  await request(app.getHttpServer())
    .post('/api/specialist/PharmaOS/' + a.branch + '/products')
    .set('Cookie', a.cookie)
    .set('Origin', 'https://evil.example')
    .set('X-Clinicos-CSRF', '1')
    .send({})
    .expect(403);
  const lab = await account('LabOS');
  await call('post', 'LabOS/' + lab.branch + '/requests?specialty=pathology', lab.cookie, {
    reference: 'Synthetic reference',
    service: 'Synthetic service',
    price: 0,
    paid: 0,
    requestKey: randomUUID(),
  }).expect(201);
  const viewer = await s.db.role.create({
    data: {
      organizationId: lab.org,
      name: 'Workspace only ' + randomUUID(),
      permissions: ['workspace.view'],
    },
  });
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: lab.org, userId: lab.user } },
    data: { roleId: viewer.id },
  });
  const labData = (
    await call('get', 'LabOS/' + lab.branch + '?specialty=pathology', lab.cookie).expect(200)
  ).body;
  expect(labData.requests).toEqual([]);
  expect(labData.invoices).toEqual([]);
});
it('reception delivery and replayed request creation never expose an approved report', async () => {
  const a = await account('LabOS'),
    path = 'LabOS/' + a.branch,
    input = {
      reference: 'Synthetic reception case',
      service: 'Synthetic service',
      price: 0,
      paid: 0,
      requestKey: randomUUID(),
    };
  const row = (
    await call('post', path + '/requests?specialty=pathology', a.cookie, input).expect(201)
  ).body;
  const details = { tests: 'Private synthetic results' };
  for (const [version, status] of [
    [0, 'in_progress'],
    [1, 'review'],
    [2, 'approved'],
  ] as const)
    await call('patch', path + '/requests/' + row.id + '?specialty=pathology', a.cookie, {
      version,
      status,
      details,
    }).expect(200);
  const role = await s.db.role.create({
    data: {
      organizationId: a.org,
      name: 'Reception delivery ' + randomUUID(),
      permissions: ['workspace.view', 'lab.requests'],
    },
  });
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: a.org, userId: a.user } },
    data: { roleId: role.id },
  });
  const replay = await call('post', path + '/requests?specialty=pathology', a.cookie, input).expect(
    201,
  );
  expect(replay.body.details).toEqual({});
  const delivered = await call(
    'patch',
    path + '/requests/' + row.id + '?specialty=pathology',
    a.cookie,
    { version: 3, status: 'delivered', details: {} },
  ).expect(200);
  expect(delivered.body.details).toEqual({});
  expect((await s.db.labRequest.findUniqueOrThrow({ where: { id: row.id } })).details).toEqual(
    details,
  );
});
