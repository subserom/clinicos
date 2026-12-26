import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
import { ClinicService, createOrganization } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
import { requireTestDatabaseURL } from './test-database';
import { addDays, baghdadDay } from '../packages/config/src/clinic-time';
let app: INestApplication, s: ClinicService;
const today = baghdadDay();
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
async function fixture(
  kind = 'sale',
  lines: any[] = [{ name: 'Synthetic historical medicine', quantity: 3, price: 100 }],
  total = 300,
) {
  const user = await s.db.user.create({
    data: {
      name: 'Synthetic reconciliation owner',
      username: 'ph-rec-' + randomUUID(),
      passwordHash: await hashPassword('testpass'),
    },
  });
  const org = await s.db.$transaction((tx) =>
    createOrganization(tx, user.id, 'Synthetic pharmacy reconciliation', 'Synthetic branch'),
  );
  await s.db.organization.update({ where: { id: org.id }, data: { system: 'PharmaOS' } });
  const branch = await s.db.branch.findFirstOrThrow({ where: { organizationId: org.id } });
  const scope = { organizationId: org.id, branchId: branch.id };
  const product = await s.db.pharmacyProduct.create({
    data: { ...scope, name: 'Synthetic medicine', unit: 'حبة', price: 100, barcode: randomUUID() },
  });
  const batch = await s.db.pharmacyBatch.create({
    data: {
      ...scope,
      productId: product.id,
      batch: 'SYNTHETIC-ORIGINAL',
      expiresOn: '2020-01-01',
      quantity: 7,
      unitCost: 50,
    },
  });
  const invoice = await s.db.systemInvoice.create({
    data: {
      ...scope,
      kind,
      reference: 'SYNTHETIC-LEGACY-' + randomUUID(),
      total,
      day: today,
      lines,
      requestKey: randomUUID(),
    },
  });
  const cookie = 'clinicos_session=' + (await s.newSession(user.id));
  const call = (method: string, path: string, body?: unknown, targetBranch = branch.id) =>
    (request(app.getHttpServer()) as any)
      [method]('/api/specialist/PharmaOS/' + targetBranch + '/operations' + path)
      .set('Cookie', cookie)
      .set('Origin', 'http://localhost:3000')
      .set('X-Clinicos-CSRF', '1')
      .send(body);
  const mapping = {
    invoiceId: invoice.id,
    sourceReference: 'SYNTHETIC PAPER 42',
    reason: 'Synthetic owner manually verified original document',
    lines: [
      {
        position: 0,
        productId: product.id,
        unitLabel: 'حبة',
        factor: 1,
        allocations: [{ batchId: batch.id, quantity: lines[0].quantity }],
      },
    ],
  };
  const review = async (data: unknown = mapping) =>
    (await call('post', '/reconciliations/preview', data).expect(201)).body;
  const postBody = async () => ({
    ...mapping,
    requestKey: randomUUID(),
    previewHash: (await review()).previewHash,
    confirmed: true,
  });
  const summary = async () =>
    (
      await call(
        'get',
        '?' + new URLSearchParams({ from: today, to: today, method: 'all' }),
      ).expect(200)
    ).body.summary;
  return {
    user,
    org,
    branch,
    scope,
    product,
    batch,
    invoice,
    call,
    mapping,
    review,
    postBody,
    summary,
  };
}
it('reconciles a legacy sale without changing originals, receipts or stock, then supports an accurately costed partial return', async () => {
  const f = await fixture();
  await s.db.pharmacyBatch.update({
    where: { id: f.batch.id },
    data: { expiresOn: addDays(today, 30) },
  });
  await s.db.systemReceipt.create({
    data: {
      ...f.scope,
      invoiceId: f.invoice.id,
      amount: 150,
      day: today,
      requestKey: randomUUID(),
    },
  });
  const before = await s.db.systemInvoice.findUniqueOrThrow({
    where: { id: f.invoice.id },
    include: { receipts: true },
  });
  expect((await f.summary()).profit).toBeNull();
  const review = await f.review();
  expect(review).toMatchObject({ total: 300, cost: 150 });
  expect(await s.db.pharmacyInvoiceLine.count({ where: f.scope })).toBe(0);
  const posted = (
    await f
      .call('post', '/reconciliations', {
        ...f.mapping,
        previewHash: review.previewHash,
        requestKey: randomUUID(),
        confirmed: true,
      })
      .expect(201)
  ).body;
  expect(
    await s.db.systemInvoice.findUniqueOrThrow({
      where: { id: f.invoice.id },
      include: { receipts: true },
    }),
  ).toEqual(before);
  expect((await s.db.pharmacyBatch.findUniqueOrThrow({ where: { id: f.batch.id } })).quantity).toBe(
    7,
  );
  expect(await s.db.pharmacyMovement.count({ where: f.scope })).toBe(0);
  expect(await f.summary()).toMatchObject({
    profit: 150,
    costOfGoods: 150,
    unvaluedInvoices: 0,
    received: 150,
  });
  const line = await s.db.pharmacyInvoiceLine.findFirstOrThrow({
    where: { invoiceId: f.invoice.id },
  });
  await f
    .call('post', '/returns', {
      requestKey: randomUUID(),
      invoiceId: f.invoice.id,
      reason: 'Synthetic partial return',
      day: today,
      method: 'cash',
      refunded: 50,
      disposition: 'restock',
      lines: [{ lineId: line.id, quantity: 1 }],
    })
    .expect(201);
  expect((await s.db.pharmacyBatch.findUniqueOrThrow({ where: { id: f.batch.id } })).quantity).toBe(
    8,
  );
  expect(await f.summary()).toMatchObject({
    netSales: 200,
    costOfGoods: 100,
    profit: 100,
    refundOut: 50,
  });
  const log = await s.db.auditLog.findMany({
    where: { organizationId: f.org.id, action: 'pharmacy.invoice.reconciled' },
  });
  expect(log).toHaveLength(1);
  expect(log[0]).toMatchObject({
    actorId: f.user.id,
    branchId: f.branch.id,
    targetId: posted.id,
    outcome: 'success',
  });
  expect(JSON.stringify(log)).not.toContain(f.mapping.sourceReference);
  expect((await f.call('get', '/reconciliations').expect(200)).body[0]).toMatchObject({
    invoiceId: f.invoice.id,
    sourceReference: f.mapping.sourceReference,
  });
  await expect(
    s.db.pharmacyReconciliation.update({ where: { id: posted.id }, data: { reason: 'changed' } }),
  ).rejects.toThrow(/immutable/i);
  await expect(s.db.pharmacyReconciliation.delete({ where: { id: posted.id } })).rejects.toThrow(
    /immutable/i,
  );
  await expect(
    s.db.pharmacyInvoiceLine.update({ where: { id: line.id }, data: { cost: 0 } }),
  ).rejects.toThrow(/immutable/i);
});
it('supports explicit historical unit conversions and multiple batches, including exhausted and expired batches', async () => {
  const f = await fixture(
    'sale',
    [{ name: 'Synthetic historical strip', quantity: 2, price: 900 }],
    1800,
  );
  await s.db.pharmacyBatch.update({ where: { id: f.batch.id }, data: { quantity: 0 } });
  const second = await s.db.pharmacyBatch.create({
    data: {
      ...f.scope,
      productId: f.product.id,
      batch: 'SYNTHETIC-SECOND',
      expiresOn: '2020-01-01',
      quantity: 0,
      unitCost: 60,
    },
  });
  f.mapping.lines[0] = {
    ...f.mapping.lines[0],
    unitLabel: 'شريط',
    factor: 10,
    allocations: [
      { batchId: f.batch.id, quantity: 10 },
      { batchId: second.id, quantity: 10 },
    ],
  };
  await f.call('post', '/reconciliations', await f.postBody()).expect(201);
  expect(await f.summary()).toMatchObject({ profit: 700, costOfGoods: 1100 });
  expect(await s.db.pharmacyBatch.findMany({ where: f.scope })).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ quantity: 0 }),
      expect.objectContaining({ quantity: 0 }),
    ]),
  );
});
it('requires original purchase batch and actual batch cost to agree, without receiving the stock a second time', async () => {
  const f = await fixture(
    'purchase',
    [{ name: 'Synthetic purchase', quantity: 2, price: 500, batch: 'SYNTHETIC-ORIGINAL' }],
    1000,
  );
  f.mapping.lines[0].factor = 10;
  f.mapping.lines[0].unitLabel = 'شريط';
  f.mapping.lines[0].allocations[0].quantity = 20;
  await s.db.pharmacyBatch.update({ where: { id: f.batch.id }, data: { quantity: 20 } });
  const body = await f.postBody();
  await f.call('post', '/reconciliations', body).expect(201);
  expect((await s.db.pharmacyBatch.findUniqueOrThrow({ where: { id: f.batch.id } })).quantity).toBe(
    20,
  );
  const line = await s.db.pharmacyInvoiceLine.findFirstOrThrow({
    where: { invoiceId: f.invoice.id },
  });
  await f
    .call('post', '/returns', {
      requestKey: randomUUID(),
      invoiceId: f.invoice.id,
      reason: 'Synthetic supplier return',
      day: today,
      method: 'cash',
      refunded: 0,
      lines: [{ lineId: line.id, quantity: 1 }],
    })
    .expect(201);
  expect((await s.db.pharmacyBatch.findUniqueOrThrow({ where: { id: f.batch.id } })).quantity).toBe(
    10,
  );
  const bad = await fixture(
    'purchase',
    [{ name: 'Synthetic bad cost', quantity: 3, price: 70 }],
    210,
  );
  await bad.call('post', '/reconciliations/preview', bad.mapping).expect(400);
});
it('makes simultaneous identical submissions idempotent and rejects reuse for changed or previously reconciled invoices', async () => {
  const f = await fixture(),
    body = await f.postBody();
  const [a, b] = await Promise.all([
    f.call('post', '/reconciliations', body),
    f.call('post', '/reconciliations', body),
  ]);
  expect(a.status).toBe(201);
  expect(b.status).toBe(201);
  expect(a.body.id).toBe(b.body.id);
  expect(await s.db.pharmacyInvoiceLine.count({ where: f.scope })).toBe(1);
  expect(await s.db.pharmacyReconciliation.count({ where: f.scope })).toBe(1);
  await f
    .call('post', '/reconciliations', { ...body, reason: 'Synthetic different evidence' })
    .expect(409);
  await f.call('post', '/reconciliations', { ...body, requestKey: randomUUID() }).expect(409);
  await f.call('post', '/reconciliations/preview', f.mapping).expect(409);
});
it('rejects stale previews and invalid or incomplete mappings atomically', async () => {
  const f = await fixture(),
    body = await f.postBody();
  await f.call('post', '/reconciliations', { ...body, previewHash: '0'.repeat(64) }).expect(409);
  await f.call('post', '/reconciliations', { ...body, confirmed: false }).expect(400);
  await s.db.pharmacyBatch.update({ where: { id: f.batch.id }, data: { unitCost: 51 } });
  await f.call('post', '/reconciliations', body).expect(409);
  for (const lines of [
    [],
    [f.mapping.lines[0], f.mapping.lines[0]],
    [{ ...f.mapping.lines[0], position: 1 }],
    [{ ...f.mapping.lines[0], factor: 0 }],
    [{ ...f.mapping.lines[0], allocations: [{ batchId: f.batch.id, quantity: 2 }] }],
    [
      {
        ...f.mapping.lines[0],
        allocations: [f.mapping.lines[0].allocations[0], f.mapping.lines[0].allocations[0]],
      },
    ],
  ])
    await f.call('post', '/reconciliations/preview', { ...f.mapping, lines }).expect(400);
  expect(await s.db.pharmacyReconciliation.count({ where: f.scope })).toBe(0);
  expect(await s.db.pharmacyInvoiceLine.count({ where: f.scope })).toBe(0);
  for (const [lines, total] of [
    [[{ name: 'Synthetic incomplete', quantity: 3, price: 100 }], 301],
    [[{ name: 'Synthetic malformed', quantity: -1, price: 100 }], 0],
    [
      [
        { name: 'Synthetic first', quantity: 3, price: 100 },
        { name: 'Synthetic second', quantity: 1, price: 100 },
      ],
      400,
    ],
  ] as [any[], number][]) {
    const bad = await fixture('sale', lines, total);
    await bad.call('post', '/reconciliations/preview', bad.mapping).expect(400);
  }
});
it('denies other tenants, branches, platform admins and non-owner roles even when they hold stock and finance permissions', async () => {
  const f = await fixture(),
    other = await fixture(),
    body = await f.postBody();
  await other.call('post', '/reconciliations', body, f.branch.id).expect(403);
  await f
    .call('post', '/reconciliations/preview', { ...f.mapping, invoiceId: other.invoice.id })
    .expect(404);
  await f
    .call('post', '/reconciliations/preview', {
      ...f.mapping,
      lines: [{ ...f.mapping.lines[0], productId: other.product.id }],
    })
    .expect(404);
  await f
    .call('post', '/reconciliations/preview', {
      ...f.mapping,
      lines: [{ ...f.mapping.lines[0], allocations: [{ batchId: other.batch.id, quantity: 3 }] }],
    })
    .expect(404);
  const second = await s.db.branch.create({
    data: { organizationId: f.org.id, name: 'Synthetic restricted branch' },
  });
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: f.org.id, userId: f.user.id } },
    data: { organizationWide: false },
  });
  await f.call('post', '/reconciliations', body, second.id).expect(403);
  await f.call('get', '/reconciliations', undefined, second.id).expect(403);
  const owner = await s.db.role.findFirstOrThrow({
    where: { organizationId: f.org.id, systemKey: 'owner' },
  });
  const role = await s.db.role.create({
    data: {
      organizationId: f.org.id,
      name: 'Synthetic privileged employee',
      permissions: owner.permissions,
    },
  });
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: f.org.id, userId: f.user.id } },
    data: { roleId: role.id },
  });
  await f.call('post', '/reconciliations/preview', f.mapping).expect(403);
  await f.call('post', '/reconciliations', body).expect(403);
  await f.call('get', '/reconciliations').expect(403);
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: f.org.id, userId: f.user.id } },
    data: { roleId: owner.id },
  });
  await s.db.user.update({ where: { id: f.user.id }, data: { platformAdmin: true } });
  await f.call('post', '/reconciliations', body).expect(403);
  expect(await s.db.pharmacyInvoiceLine.count({ where: f.scope })).toBe(0);
});
