import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
import { ClinicService, createOrganization } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
import { requireTestDatabaseURL } from './test-database';
import { baghdadDay, addDays } from '../packages/config/src/clinic-time';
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
async function fixture() {
  const user = await s.db.user.create({
      data: {
        name: 'Synthetic pharmacy operator',
        username: 'ph-ops-' + randomUUID(),
        passwordHash: await hashPassword('testpass'),
      },
    }),
    org = await s.db.$transaction((tx) =>
      createOrganization(tx, user.id, 'Synthetic pharmacy', 'Synthetic branch'),
    );
  await s.db.organization.update({ where: { id: org.id }, data: { system: 'PharmaOS' } });
  const branch = await s.db.branch.findFirstOrThrow({ where: { organizationId: org.id } }),
    cookie = 'clinicos_session=' + (await s.newSession(user.id));
  const call = (method: string, path: string, body?: unknown, targetBranch = branch.id) =>
    (request(app.getHttpServer()) as any)
      [method]('/api/specialist/PharmaOS/' + targetBranch + path)
      .set('Cookie', cookie)
      .set('Origin', 'http://localhost:3000')
      .set('X-Clinicos-CSRF', '1')
      .send(body);
  const p = (
    await call('post', '/products', {
      name: 'Synthetic medicine',
      barcode: randomUUID(),
      unit: 'حبة',
      price: 100,
      units: [{ label: 'شريط', factor: 10, price: 900 }],
      lowThreshold: 5,
    }).expect(201)
  ).body;
  const supplier = (
      await call('post', '/contacts', { name: 'Synthetic supplier', kind: 'supplier' }).expect(201)
    ).body,
    customer = (
      await call('post', '/contacts', { name: 'Synthetic customer', kind: 'customer' }).expect(201)
    ).body;
  const buying = {
    contactId: supplier.id,
    day: today,
    paid: 0,
    method: 'cash',
    requestKey: randomUUID(),
    lines: [
      {
        productId: p.id,
        unit: 'شريط',
        version: 0,
        batch: 'SYNTHETIC-01',
        expiresOn: addDays(today, 40),
        quantity: 10,
        unitCost: 50,
      },
    ],
  };
  const purchased = (await call('post', '/purchases', buying).expect(201)).body;
  const sale = async (quantity = 2, paid = 1800) =>
    (
      await call('post', '/sales', {
        contactId: customer.id,
        requestKey: randomUUID(),
        paid,
        method: 'cash',
        lines: [{ productId: p.id, version: 0, unit: 'شريط', quantity }],
      }).expect(201)
    ).body;
  const ops = async () =>
    (
      await call(
        'get',
        '/operations?' + new URLSearchParams({ from: today, to: today, method: 'all' }),
      ).expect(200)
    ).body;
  return { user, org, branch, call, p, buying, purchased, sale, ops };
}
it('persists held baskets without selling stock and consumes one on checkout exactly once', async () => {
  const f = await fixture();
  const payload = {
    contactId: null,
    lines: [{ productId: f.p.id, unit: 'شريط', quantity: 2 }],
  };
  const held = (await f.call('post', '/held-sales', payload).expect(201)).body;
  expect(held.lines[0]).toMatchObject({ price: 900, quantity: 2, version: 0 });
  expect((await f.call('get', '').expect(200)).body.heldSales).toEqual([
    expect.objectContaining({ id: held.id }),
  ]);
  expect(
    (
      await s.db.pharmacyBatch.findFirstOrThrow({
        where: { branchId: f.branch.id },
      })
    ).quantity,
  ).toBe(100);
  expect(
    await s.db.systemInvoice.count({
      where: { branchId: f.branch.id, kind: 'sale' },
    }),
  ).toBe(0);
  const updated = (
    await f
      .call('patch', '/held-sales/' + held.id, {
        ...payload,
        version: held.version,
        lines: [{ ...payload.lines[0], quantity: 3 }],
      })
      .expect(200)
  ).body;
  expect(updated.lines[0].quantity).toBe(3);
  await f.call('delete', '/held-sales/' + held.id, { version: held.version }).expect(409);
  const saleRequest = {
    contactId: null,
    heldSaleId: held.id,
    heldSaleVersion: updated.version,
    requestKey: randomUUID(),
    paid: 2700,
    method: 'cash',
    lines: [{ productId: f.p.id, unit: 'شريط', quantity: 3, version: 0 }],
  };
  await f
    .call('patch', '/held-sales/' + held.id, { ...payload, version: held.version })
    .expect(409);
  await f
    .call('post', '/sales', {
      ...saleRequest,
      heldSaleVersion: held.version,
      paid: 1800,
      lines: [{ ...saleRequest.lines[0], quantity: 2 }],
    })
    .expect(409);
  expect((await s.db.pharmacyHeldSale.findUniqueOrThrow({ where: { id: held.id } })).version).toBe(
    updated.version,
  );
  const sold = (await f.call('post', '/sales', saleRequest).expect(201)).body;
  expect(sold.total).toBe(2700);
  expect(
    (
      await s.db.pharmacyBatch.findFirstOrThrow({
        where: { branchId: f.branch.id },
      })
    ).quantity,
  ).toBe(70);
  expect(await s.db.pharmacyHeldSale.count({ where: { id: held.id } })).toBe(0);
  expect((await f.call('post', '/sales', saleRequest).expect(201)).body.id).toBe(sold.id);
  await f.call('post', '/sales', { ...saleRequest, requestKey: randomUUID() }).expect(409);
});
it('keeps a held basket after failed checkout, and cancels only within the active branch', async () => {
  const f = await fixture();
  const held = (
    await f
      .call('post', '/held-sales', {
        lines: [{ productId: f.p.id, unit: 'شريط', quantity: 1 }],
      })
      .expect(201)
  ).body;
  await f
    .call('post', '/sales', {
      heldSaleId: held.id,
      heldSaleVersion: held.version,
      requestKey: randomUUID(),
      paid: 1000,
      lines: [{ productId: f.p.id, unit: 'شريط', quantity: 1, version: 0 }],
    })
    .expect(400);
  expect(await s.db.pharmacyHeldSale.count({ where: { id: held.id } })).toBe(1);
  await f.call('delete', '/held-sales/' + held.id, { version: held.version }).expect(200);
  expect(await s.db.pharmacyHeldSale.count({ where: { id: held.id } })).toBe(0);
});
it('converts explicit units, snapshots actual FEFO cost, and refuses changed configurations', async () => {
  const f = await fixture();
  const sold = await f.sale();
  expect(sold.total).toBe(1800);
  expect(sold.lines[0]).toMatchObject({ factor: 10, baseQuantity: 20, unit: 'شريط' });
  expect(JSON.stringify(sold)).not.toContain('allocations');
  const line = await s.db.pharmacyInvoiceLine.findFirstOrThrow({ where: { invoiceId: sold.id } });
  expect(line.cost).toBe(1000);
  expect(
    (await s.db.pharmacyBatch.findFirstOrThrow({ where: { branchId: f.branch.id } })).quantity,
  ).toBe(80);
  await f
    .call('patch', '/operations/products/' + f.p.id, {
      name: f.p.name,
      barcode: f.p.barcode,
      unit: 'حبة',
      price: 120,
      units: [],
      lowThreshold: 5,
      version: 0,
      active: true,
    })
    .expect(200);
  await f
    .call('post', '/sales', {
      requestKey: randomUUID(),
      paid: 120,
      lines: [{ productId: f.p.id, version: 0, quantity: 1 }],
    })
    .expect(409);
  const summary = (await f.ops()).summary;
  expect(summary.profit).toBe(800);
  expect(summary.costOfGoods).toBe(1000);
});
it('records invoice discounts in the sale, stock movement and partial refund', async () => {
  const f = await fixture();
  const body = {
    requestKey: randomUUID(),
    discount: 200,
    paid: 1600,
    lines: [{ productId: f.p.id, unit: 'شريط', quantity: 2 }],
  };
  const sold = (await f.call('post', '/sales', body).expect(201)).body;
  expect(sold.total).toBe(1600);
  expect(sold.lines[0]).toMatchObject({ total: 1600, invoiceDiscount: 200, price: 900 });
  const line = (await f.ops()).lines.find((l: { invoiceId: string }) => l.invoiceId === sold.id);
  expect(line.netTotal).toBe(1600);
  const filters = new URLSearchParams({
    reference: sold.reference,
    employee: 'Synthetic pharmacy operator',
  });
  const movement = (await f.call('get', '/operations/movements?' + filters).expect(200)).body;
  expect(movement.rows).toEqual([
    expect.objectContaining({ reference: sold.reference, quantity: -20 }),
  ]);
  await f
    .call('post', '/operations/returns', {
      requestKey: randomUUID(),
      invoiceId: sold.id,
      reason: 'Synthetic discounted return',
      day: today,
      method: 'cash',
      disposition: 'restock',
      refunded: 800,
      lines: [{ lineId: line.id, quantity: 1 }],
    })
    .expect(201);
  await f.call('post', '/sales', body).expect(201);
});
it('keeps originals immutable and serializes partial returns and cash refunds without duplicate effects', async () => {
  const f = await fixture(),
    sold = await f.sale(),
    line = (await f.ops()).lines.find((l: any) => l.invoiceId === sold.id);
  const body = {
    invoiceId: sold.id,
    requestKey: randomUUID(),
    reason: 'Synthetic partial return',
    day: today,
    method: 'cash',
    refunded: 900,
    disposition: 'restock',
    lines: [{ lineId: line.id, quantity: 1 }],
  };
  await f.call('post', '/operations/returns', { ...body, refunded: 0 }).expect(400);
  const responses = await Promise.all([
    f.call('post', '/operations/returns', body),
    f.call('post', '/operations/returns', body),
  ]);
  expect(responses.map((r) => r.status)).toEqual([201, 201]);
  expect(responses[0].body.id).toBe(responses[1].body.id);
  expect(
    (await s.db.pharmacyBatch.findFirstOrThrow({ where: { branchId: f.branch.id } })).quantity,
  ).toBe(90);
  expect((await s.db.systemInvoice.findUniqueOrThrow({ where: { id: sold.id } })).total).toBe(1800);
  const result = await f.ops();
  expect(result.summary).toMatchObject({
    netSales: 900,
    costOfGoods: 500,
    profit: 400,
    refundOut: 900,
  });
  await f
    .call('post', '/operations/returns', {
      ...body,
      requestKey: randomUUID(),
      lines: [{ lineId: line.id, quantity: 2 }],
    })
    .expect(409);
  await expect(
    s.db.pharmacyReturn.update({ where: { id: responses[0].body.id }, data: { total: 1 } }),
  ).rejects.toThrow();
});
it('reduces credit balances and supports supplier returns while rejecting unavailable batches atomically', async () => {
  const f = await fixture(),
    sold = await f.sale(2, 0),
    ops = await f.ops(),
    line = ops.lines.find((l: any) => l.invoiceId === sold.id),
    buyLine = ops.lines.find((l: any) => l.invoiceId === f.purchased.id);
  const returning = {
    invoiceId: sold.id,
    requestKey: randomUUID(),
    reason: 'Synthetic credit return',
    day: today,
    method: 'cash',
    refunded: 0,
    lines: [{ lineId: line.id, quantity: 1 }],
  };
  await f.call('post', '/operations/returns', returning).expect(201);
  await f
    .call('post', '/invoices/' + sold.id + '/receipts', {
      amount: 901,
      day: today,
      requestKey: randomUUID(),
    })
    .expect(400);
  await f
    .call('post', '/invoices/' + sold.id + '/receipts', {
      amount: 900,
      day: today,
      method: 'card',
      requestKey: randomUUID(),
    })
    .expect(201);
  const refund = {
    ...returning,
    requestKey: randomUUID(),
    invoiceId: f.purchased.id,
    lines: [{ lineId: buyLine.id, quantity: 10 }],
  };
  await f.call('post', '/operations/returns', refund).expect(409);
  refund.lines[0].quantity = 1;
  await f.call('post', '/operations/returns', refund).expect(201);
  expect(
    (await s.db.pharmacyBatch.findFirstOrThrow({ where: { branchId: f.branch.id } })).quantity,
  ).toBe(80);
});
it('applies stocktakes atomically, refuses stale counts, and archives products without erasing history', async () => {
  const f = await fixture(),
    batch = await s.db.pharmacyBatch.findFirstOrThrow({ where: { branchId: f.branch.id } });
  const count = {
    requestKey: randomUUID(),
    reason: 'Synthetic counted inventory',
    lines: [{ batchId: batch.id, expected: 100, counted: 95 }],
  };
  await f.call('post', '/operations/counts', count).expect(201);
  await f.call('post', '/operations/counts', count).expect(201);
  await f
    .call('post', '/operations/counts', {
      ...count,
      requestKey: randomUUID(),
      lines: [{ batchId: batch.id, expected: 100, counted: 80 }],
    })
    .expect(409);
  expect((await s.db.pharmacyBatch.findUniqueOrThrow({ where: { id: batch.id } })).quantity).toBe(
    95,
  );
  await f
    .call('patch', '/operations/products/' + f.p.id, {
      name: f.p.name,
      barcode: f.p.barcode,
      unit: 'حبة',
      price: 100,
      units: [],
      lowThreshold: 5,
      version: 0,
      active: false,
    })
    .expect(200);
  await f
    .call('post', '/sales', {
      requestKey: randomUUID(),
      paid: 100,
      lines: [{ productId: f.p.id, quantity: 1 }],
    })
    .expect(409);
  expect(
    await s.db.pharmacyMovement.count({ where: { branchId: f.branch.id, kind: 'count' } }),
  ).toBe(1);
});
it('records actual partial expense payments and freezes cash-shift reconciliations', async () => {
  const f = await fixture(),
    shift = (
      await f
        .call('post', '/operations/shifts', { requestKey: randomUUID(), openingCash: 1000 })
        .expect(201)
    ).body;
  await f.sale();
  const expense = (
    await f
      .call('post', '/operations/expenses', {
        requestKey: randomUUID(),
        description: 'Synthetic rent expense',
        category: 'rent',
        amount: 500,
        dueOn: today,
      })
      .expect(201)
  ).body;
  const payment = { requestKey: randomUUID(), amount: 200, paidOn: today, method: 'cash' };
  await f.call('post', '/operations/expenses/' + expense.id + '/payments', payment).expect(201);
  await f.call('post', '/operations/expenses/' + expense.id + '/payments', payment).expect(201);
  await f
    .call('post', '/operations/expenses/' + expense.id + '/payments', {
      ...payment,
      requestKey: randomUUID(),
      amount: 301,
    })
    .expect(409);
  expect((await f.ops()).summary).toMatchObject({
    expenses: 500,
    expensesPaid: 200,
    profit: 300,
    netCash: 1600,
  });
  await f
    .call('post', '/operations/shifts/' + shift.id + '/close', { countedCash: 2500, note: '' })
    .expect(400);
  const close = { countedCash: 2600, note: '' };
  await f.call('post', '/operations/shifts/' + shift.id + '/close', close).expect(201);
  await f.call('post', '/operations/shifts/' + shift.id + '/close', close).expect(201);
  await f
    .call('post', '/operations/shifts/' + shift.id + '/close', { ...close, countedCash: 2601 })
    .expect(409);
  expect((await f.ops()).shifts[0]).toMatchObject({
    expectedCash: 2600,
    countedCash: 2600,
    difference: 0,
  });
  const card = (
    await f
      .call('get', '/operations?' + new URLSearchParams({ from: today, to: today, method: 'card' }))
      .expect(200)
  ).body;
  expect(card.summary).toMatchObject({ expensesPaid: 0, received: 0, profit: 300 });
});
it('does not invent historical cost or allow tenant/branch/cashier access to costs and adjustments', async () => {
  const f = await fixture(),
    other = await fixture();
  await s.db.systemInvoice.create({
    data: {
      organizationId: f.org.id,
      branchId: f.branch.id,
      kind: 'sale',
      reference: 'SYNTHETIC-LEGACY',
      total: 100,
      day: today,
      lines: [{ name: 'Legacy item', quantity: 1, price: 100 }],
      requestKey: randomUUID(),
      requestHash: 'synthetic',
    },
  });
  expect((await f.ops()).summary).toMatchObject({ profit: null, unvaluedInvoices: 1 });
  await other
    .call('get', '/operations?from=' + today + '&to=' + today, undefined, f.branch.id)
    .expect(403);
  const role = await s.db.role.create({
    data: {
      organizationId: f.org.id,
      name: 'Synthetic cashier',
      permissions: ['workspace.view', 'pharmacy.sell'],
    },
  });
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: f.org.id, userId: f.user.id } },
    data: { roleId: role.id },
  });
  const data = await f.ops();
  expect(data.summary).toBeNull();
  expect(data.lines).toEqual([]);
  expect(data.movements).toEqual([]);
  expect(data.expenses).toEqual([]);
  await f.call('post', '/operations/counts', {}).expect(403);
  await f.call('post', '/operations/returns', {}).expect(403);
  const sibling = await s.db.branch.create({
    data: { organizationId: f.org.id, name: 'Synthetic unauthorized sibling' },
  });
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: f.org.id, userId: f.user.id } },
    data: { organizationWide: false },
  });
  await f
    .call('get', '/operations?from=' + today + '&to=' + today, undefined, sibling.id)
    .expect(403);
});

it('retains every authorized open cash shift beyond the bounded closed history', async () => {
  const f = await fixture(),
    opened = (
      await f
        .call('post', '/operations/shifts', { requestKey: randomUUID(), openingCash: 50 })
        .expect(201)
    ).body;
  await s.db.pharmacyShift.createMany({
    data: Array.from({ length: 101 }, () => ({
      organizationId: f.org.id,
      branchId: f.branch.id,
      userId: f.user.id,
      openingCash: 0,
      expectedCash: 0,
      countedCash: 0,
      difference: 0,
      closedAt: new Date(),
      requestKey: randomUUID(),
    })),
  });
  const ops = await f.ops();
  expect(ops.shifts.filter((v: any) => v.closedAt)).toHaveLength(100);
  expect(ops.shifts.find((v: any) => v.id === opened.id)).toMatchObject({
    closedAt: null,
    expectedCash: 50,
  });
  await f
    .call('post', '/operations/shifts/' + opened.id + '/close', { countedCash: 50, note: '' })
    .expect(201);
});

it('keeps purchase and count drafts separate from stock and finalizes both exactly once', async () => {
  const f = await fixture();
  const initial = await s.db.pharmacyBatch.findFirstOrThrow({
    where: { branchId: f.branch.id, productId: f.p.id },
  });
  const purchaseId = randomUUID();
  const purchase = {
    contactId: f.buying.contactId,
    supplierReference: 'SYNTHETIC-DISCOUNT',
    paid: 100,
    day: today,
    discount: 3,
    lines: [
      {
        productId: f.p.id,
        unit: 'شريط',
        version: 0,
        batch: 'SYNTHETIC-BONUS',
        expiresOn: addDays(today, 20),
        quantity: 2,
        bonus: 1,
        unitCost: 10,
        discount: 2,
      },
    ],
  };
  const path = '/operations/drafts/purchase';
  const draft = (await f.call('post', path, { id: purchaseId, payload: purchase }).expect(201))
    .body;
  await f.call('post', path, { id: purchaseId, payload: purchase }).expect(201);
  expect((await f.call('get', path).expect(200)).body).toHaveLength(1);
  expect(await s.db.pharmacyBatch.count({ where: { branchId: f.branch.id } })).toBe(1);

  const approval = {
    ...purchase,
    requestKey: randomUUID(),
    draft: { id: purchaseId, version: draft.version },
  };
  const posted = (await f.call('post', '/purchases', approval).expect(201)).body;
  expect(posted).toMatchObject({ total: 195, supplierReference: 'SYNTHETIC-DISCOUNT' });
  expect((await f.call('post', '/purchases', approval).expect(201)).body.id).toBe(posted.id);
  await f.call('post', '/purchases', { ...approval, requestKey: randomUUID() }).expect(409);
  const layers = await s.db.pharmacyBatch.findMany({
    where: { branchId: f.branch.id, batch: 'SYNTHETIC-BONUS' },
  });
  expect(layers.reduce((sum, row) => sum + row.quantity, 0)).toBe(30);
  expect(layers.reduce((sum, row) => sum + row.quantity * row.unitCost, 0)).toBe(195);
  expect((await f.call('get', path).expect(200)).body).toEqual([]);

  const countId = randomUUID();
  const count = {
    reason: 'Synthetic counted balance',
    lines: [{ batchId: initial.id, expected: initial.quantity, counted: initial.quantity + 1 }],
  };
  const saved = (
    await f.call('post', '/operations/drafts/count', { id: countId, payload: count }).expect(201)
  ).body;
  expect((await s.db.pharmacyBatch.findUniqueOrThrow({ where: { id: initial.id } })).quantity).toBe(
    initial.quantity,
  );
  const reconciliation = {
    ...count,
    requestKey: randomUUID(),
    draft: { id: countId, version: saved.version },
  };
  const result = (await f.call('post', '/operations/counts', reconciliation).expect(201)).body;
  expect((await f.call('post', '/operations/counts', reconciliation).expect(201)).body.id).toBe(
    result.id,
  );
  await f
    .call('post', '/operations/counts', { ...reconciliation, requestKey: randomUUID() })
    .expect(409);
  const movement = (await f.call('get', '/operations/movements?kind=count').expect(200)).body;
  expect(movement.rows).toMatchObject([
    { batchId: initial.id, quantity: 1, balanceAfter: initial.quantity + 1 },
  ]);
  expect(movement.total).toBe(1);

  const totals = (
    await f.call('get', '/operations/overview?from=' + today + '&to=' + today).expect(200)
  ).body;
  expect(totals).toMatchObject({ payables: 5095, sales: 0, received: 0, saleCount: 0 });
  expect(totals.trend).toContainEqual({ day: today, kind: 'purchase', value: 5195 });
});

it('reconciles customer credit and branch reports with payments, idempotency and dated returns', async () => {
  const f = await fixture();
  const customer = await s.db.systemContact.findFirstOrThrow({
    where: { branchId: f.branch.id, kind: 'customer' },
  });
  await f
    .call('patch', '/operations/products/' + f.p.id, {
      name: f.p.name,
      barcode: f.p.barcode,
      unit: 'حبة',
      price: 5000,
      units: [],
      lowThreshold: 5,
      version: 0,
      active: true,
    })
    .expect(200);
  const saleBody = {
    requestKey: randomUUID(),
    paid: 10000,
    method: 'cash',
    lines: [{ productId: f.p.id, quantity: 5 }],
  };
  await f.call('post', '/sales', saleBody).expect(400);
  const invoice = (
    await f.call('post', '/sales', { ...saleBody, contactId: customer.id }).expect(201)
  ).body;
  const receiptPath = '/invoices/' + invoice.id + '/receipts';
  const payment = { requestKey: randomUUID(), amount: 5000, day: today, method: 'card' };
  const retries = await Promise.all([
    f.call('post', receiptPath, payment),
    f.call('post', receiptPath, payment),
  ]);
  expect(retries.map((result) => result.status)).toEqual([201, 201]);
  expect(retries[0].body.id).toBe(retries[1].body.id);
  for (const amount of [-1, 0, 10001]) {
    await f.call('post', receiptPath, { ...payment, amount, requestKey: randomUUID() }).expect(400);
  }
  for (const day of [addDays(today, -1), addDays(today, 1)]) {
    await f.call('post', receiptPath, { ...payment, day, requestKey: randomUUID() }).expect(400);
  }
  await f.call('post', receiptPath, { ...payment, amount: 4000 }).expect(409);
  const report = (tab: string, branch = f.branch.id, from = today, to = today) =>
    f.call('get', '/operations/reports?' + new URLSearchParams({ tab, branch, from, to }));
  const ledger = '/operations/customers/' + customer.id + '/statement';
  const account = (await f.call('get', '/operations/customers').expect(200)).body;
  expect(account.debts).toEqual([
    expect.objectContaining({ total: 25000, paid: 15000, balance: 10000, status: 'partial' }),
  ]);
  const statement = (await f.call('get', ledger).expect(200)).body;
  expect(statement.customer).toMatchObject({ creditTotal: 25000, paid: 15000, balance: 10000 });
  expect(statement.rows.map((row: { balance: number }) => row.balance)).toEqual([
    25000, 15000, 10000,
  ]);
  expect((await report('debts').expect(200)).body.tables[0].rows[0].cells.slice(2)).toEqual([
    10000, 5000,
  ]);

  const line = (await f.ops()).lines.find(
    (row: { invoiceId: string }) => row.invoiceId === invoice.id,
  );
  const credit = (await report('debts').expect(200)).body;
  expect(credit.metrics[3].value).toBe(1);
  expect(credit.tables[1].rows).toEqual([
    { id: 'open', cells: ['غير مدفوعة', 0, 0] },
    { id: 'partial', cells: ['مدفوعة جزئياً', 1, 10000] },
  ]);
  expect(credit.tables[1].totals).toEqual(['الإجمالي', 1, 10000]);
  const returning = {
    requestKey: randomUUID(),
    invoiceId: invoice.id,
    day: today,
    reason: 'Synthetic partial return',
    disposition: 'restock',
    method: 'cash',
    refunded: 5000,
    lines: [{ lineId: line.id, quantity: 3 }],
  };
  await f.call('post', '/operations/returns', { ...returning, refunded: 0 }).expect(400);
  await f.call('post', '/operations/returns', returning).expect(201);
  const final = (await f.call('get', ledger).expect(200)).body;
  expect(
    final.rows
      .slice(-2)
      .map((row: { type: string; delta: number; balance: number }) => [
        row.type,
        row.delta,
        row.balance,
      ]),
  ).toEqual([
    ['return', -15000, -5000],
    ['refund', 5000, 0],
  ]);
  expect(final.customer.balance).toBe(0);
  expect((await report('sales').expect(200)).body.tables[0].totals).toEqual([
    'الإجمالي',
    25000,
    15000,
    10000,
    1,
  ]);
  expect((await report('profit').expect(200)).body.tables[0].totals).toEqual([
    'الإجمالي',
    10000,
    100,
    9900,
    0,
  ]);
  expect(
    (await report('stock').expect(200)).body.tables[1].rows.some((row: { cells: string[] }) =>
      row.cells.includes('مرتجع بيع'),
    ),
  ).toBe(true);
  expect((await report('purchases').expect(200)).body.tables[0].totals).toEqual([
    'الإجمالي',
    null,
    1,
    5000,
    0,
    5000,
  ]);
  expect(
    (await report('sales', f.branch.id, addDays(today, -1), addDays(today, -1)).expect(200)).body
      .tables[0].rows,
  ).toEqual([]);
  await report('sales', f.branch.id, today, addDays(today, -1)).expect(400);

  const merged = (await report('sales-profit').expect(200)).body;
  expect(merged.tables[0].totals).toEqual(['الإجمالي', 1, 25000, 15000, 10000, 100, 9900, 0]);
  expect(merged.tables[0].rows[0].cells).toEqual([today, 1, 25000, 15000, 10000, 100, 9900, 0]);
  const supply = (await report('purchases-stock').expect(200)).body;
  const stock = (await report('stock').expect(200)).body;
  const purchases = (await report('purchases').expect(200)).body;
  expect(supply.tables).toEqual([...purchases.tables, ...stock.tables]);
  expect(supply.metrics).toEqual([...purchases.metrics, ...stock.metrics]);
  expect(supply.tables[0].rows[0].supplier).toEqual({
    branchId: f.branch.id,
    id: f.buying.contactId,
  });
  const previous = (
    await report('purchases-stock', f.branch.id, addDays(today, -1), addDays(today, -1)).expect(200)
  ).body;
  expect(previous.tables[2]).toEqual(stock.tables[0]);
  expect(previous.tables[3].rows).toEqual([]);
  expect(previous.tables[0].rows).toEqual([]);

  const old = await s.db.systemInvoice.create({
    data: {
      organizationId: f.org.id,
      branchId: f.branch.id,
      contactId: customer.id,
      day: addDays(today, -1),
      reference: 'SYNTHETIC-OLD',
      kind: 'sale',
      total: 1300,
      lines: [{ name: 'Legacy', quantity: 1, price: 1300 }],
      requestKey: randomUUID(),
    },
  });
  await f
    .call('post', '/invoices/' + old.id + '/receipts', {
      ...payment,
      amount: 300,
      requestKey: randomUUID(),
    })
    .expect(201);
  const debtReport = (await report('debts').expect(200)).body;
  expect(debtReport.tables[0].rows[0].cells.slice(2)).toEqual([1000, 5300]);
  await Promise.all([
    f.call('post', '/invoices/' + old.id + '/receipts', {
      ...payment,
      amount: 1000,
      requestKey: randomUUID(),
    }),
    f.call('post', '/invoices/' + old.id + '/receipts', {
      ...payment,
      amount: 1000,
      requestKey: randomUUID(),
    }),
  ]).then((responses) =>
    expect(responses.map((response) => response.status).sort()).toEqual([201, 400]),
  );
  const partial = (await report('profit', f.branch.id, addDays(today, -1), today).expect(200)).body;
  expect(partial.metrics[3].value).toBe(1);
  const partialMerged = (
    await report('sales-profit', f.branch.id, addDays(today, -1), today).expect(200)
  ).body;
  expect(partialMerged.metrics[5].value).toBe(1);
  expect(partialMerged.tables[0].totals).toEqual([
    'الإجمالي',
    2,
    26300,
    15000,
    11300,
    100,
    9900,
    1,
  ]);
  expect(partial.notes.join(' ')).toContain('الحساب جزئي');
  expect((await report('sales').expect(200)).body.tables[0].totals).toEqual([
    'الإجمالي',
    25000,
    15000,
    10000,
    1,
  ]);
});

it('scopes finance branches and statements without allowing a viewer to collect a payment', async () => {
  const f = await fixture();
  const otherOrg = await fixture();
  const other = await s.db.branch.create({
    data: { organizationId: f.org.id, name: 'Synthetic second branch' },
  });
  const customer = (
    await f
      .call(
        'post',
        '/contacts',
        { name: 'Synthetic second branch customer', kind: 'customer' },
        other.id,
      )
      .expect(201)
  ).body;
  const invoice = await s.db.systemInvoice.create({
    data: {
      organizationId: f.org.id,
      branchId: other.id,
      contactId: customer.id,
      day: today,
      reference: 'SYNTHETIC-BRANCH-2',
      kind: 'sale',
      total: 2000,
      lines: [],
      requestKey: randomUUID(),
    },
  });
  const report = (branch: string) =>
    f.call(
      'get',
      '/operations/reports?' +
        new URLSearchParams({ tab: 'debts', branch, from: today, to: today }),
    );
  expect((await report('all').expect(200)).body.tables[0].rows[0].customer.branchId).toBe(other.id);
  expect((await report(f.branch.id).expect(200)).body.tables[0].rows).toEqual([]);
  await report(otherOrg.branch.id).expect(403);
  await f.call('get', '/operations/customers/' + customer.id + '/statement').expect(404);

  const finance = await s.db.role.create({
    data: {
      organizationId: f.org.id,
      name: 'Synthetic finance viewer',
      permissions: ['workspace.view', 'finance.manage'],
    },
  });
  const member = await s.db.membership.update({
    where: { organizationId_userId: { organizationId: f.org.id, userId: f.user.id } },
    data: { roleId: finance.id, organizationWide: false },
  });
  await s.db.membershipBranch.upsert({
    where: { membershipId_branchId: { membershipId: member.id, branchId: other.id } },
    create: { organizationId: f.org.id, membershipId: member.id, branchId: other.id },
    update: {},
  });
  await s.db.membershipBranch.deleteMany({
    where: { membershipId: member.id, branchId: { not: other.id } },
  });
  const branches = await f
    .call('get', '/operations/reports/branches', undefined, other.id)
    .expect(200);
  expect(branches.body).toEqual([{ id: other.id, name: other.name }]);
  await report(other.id).expect(403);
  await f
    .call(
      'get',
      '/operations/reports?tab=debts&branch=all&from=' + today + '&to=' + today,
      undefined,
      other.id,
    )
    .expect(403);
  const view = await f.call('get', '/operations/customers', undefined, other.id).expect(200);
  expect(view.body).toMatchObject({ balance: 2000, canReceivePayment: false });
  await f
    .call(
      'post',
      '/invoices/' + invoice.id + '/receipts',
      {
        requestKey: randomUUID(),
        amount: 200,
        day: today,
        method: 'cash',
      },
      other.id,
    )
    .expect(403);
});

it('reports the return on its own Baghdad day even when the sale is outside the period', async () => {
  const f = await fixture();
  const previousDay = addDays(today, -1);
  const customer = await s.db.systemContact.findFirstOrThrow({
    where: { branchId: f.branch.id, kind: 'customer' },
  });
  const batch = await s.db.pharmacyBatch.findFirstOrThrow({ where: { branchId: f.branch.id } });
  const historical = await s.db.systemInvoice.create({
    data: {
      organizationId: f.org.id,
      branchId: f.branch.id,
      contactId: customer.id,
      day: previousDay,
      reference: 'SYNTHETIC-YESTERDAY',
      kind: 'sale',
      total: 200,
      lines: [{ name: f.p.name, quantity: 2, price: 100 }],
      requestKey: randomUUID(),
    },
  });
  const line = await s.db.pharmacyInvoiceLine.create({
    data: {
      organizationId: f.org.id,
      branchId: f.branch.id,
      invoiceId: historical.id,
      productId: f.p.id,
      position: 0,
      quantity: 2,
      unitLabel: 'حبة',
      factor: 1,
      unitPrice: 100,
      cost: 100,
      allocations: [{ batchId: batch.id, quantity: 2, unitCost: 50 }],
    },
  });
  await f
    .call('post', '/operations/returns', {
      requestKey: randomUUID(),
      invoiceId: historical.id,
      day: today,
      reason: 'Synthetic later return',
      disposition: 'restock',
      method: 'cash',
      refunded: 0,
      lines: [{ lineId: line.id, quantity: 1 }],
    })
    .expect(201);
  for (const [tab, day, expected] of [
    ['sales', previousDay, ['الإجمالي', 200, 0, 200, 1]],
    ['sales', today, ['الإجمالي', 0, 100, -100, 0]],
    ['profit', today, ['الإجمالي', -100, -50, -50, 0]],
    ['sales-profit', today, ['الإجمالي', 0, 0, 100, -100, -50, -50, 0]],
  ] as const) {
    const query = new URLSearchParams({ tab, branch: f.branch.id, from: day, to: day });
    const response = await f.call('get', '/operations/reports?' + query).expect(200);
    expect(response.body.tables[0].totals).toEqual(expected);
  }
});

it('registers opening stock and supplier bonuses atomically without duplicating the product', async () => {
  const { call, branch, buying } = await fixture();
  const expiresOn = addDays(today, 90);
  const opening = {
    requestKey: randomUUID(),
    lines: [
      {
        product: {
          name: 'Intake syrup',
          scientificName: 'Synthetic substance',
          barcode: randomUUID(),
          category: 'medicine',
          form: 'شراب',
          strength: '120 mg',
          size: '60 mL',
          unit: 'عبوة',
          price: 3000,
        },
        quantity: 4,
        expiresOn,
      },
    ],
  };
  await Promise.all([
    call('post', '/stock-intake', opening).expect(201),
    call('post', '/stock-intake', opening).expect(201),
  ]);
  const product = await s.db.pharmacyProduct.findFirstOrThrow({
    where: { branchId: branch.id, name: 'Intake syrup' },
    include: { batches: true },
  });
  expect(product.batches).toHaveLength(1);
  expect(product.batches[0]).toMatchObject({ quantity: 4, costKnown: false });
  const purchase = {
    requestKey: randomUUID(),
    purchase: {
      contactId: buying.contactId,
      day: today,
      paid: 10_000,
      channel: 'direct',
      representative: 'Synthetic agent',
    },
    lines: [{ productId: product.id, expiresOn, quantity: 10, bonus: 2, unitCost: 2000 }],
  };
  const result = await call('post', '/stock-intake', purchase).expect(201);
  await call('post', '/stock-intake', purchase).expect(201);
  const invoice = await s.db.systemInvoice.findUniqueOrThrow({
    where: { id: result.body.invoiceId },
  });
  expect(invoice.total).toBe(20_000);
  expect(invoice.contactId).toBe(buying.contactId);
  const batches = await s.db.pharmacyBatch.findMany({ where: { productId: product.id } });
  expect(batches.reduce((quantity, batch) => quantity + batch.quantity, 0)).toBe(16);
  expect(batches.reduce((cost, batch) => cost + batch.quantity * batch.unitCost, 0)).toBe(20_000);
  await call('post', '/stock-intake', {
    ...opening,
    lines: [{ ...opening.lines[0], quantity: 8 }],
  }).expect(409);
});

it('counts a full branch above the small request limit atomically, retaining uncounted draft rows', async () => {
  const f = await fixture();
  const scope = { branchId: f.branch.id, organizationId: f.org.id };
  await s.db.pharmacyBatch.createMany({
    data: Array.from({ length: 440 }, (_, i) => ({
      ...scope,
      productId: f.p.id,
      batch: 'BRANCH-' + i,
      expiresOn: addDays(today, 20),
      quantity: 3,
      unitCost: 10,
    })),
  });
  const batches = await s.db.pharmacyBatch.findMany({ where: scope });
  const lines = batches.map((b) => ({
    batchId: b.id,
    expected: b.quantity,
    counted: b.quantity - 1,
  }));
  const incomplete = {
    reason: 'Branch draft',
    full: true,
    lines: [...lines.slice(1), { ...lines[0], counted: null }],
  };
  const path = '/operations/drafts/count';
  const ref = (await f.call('post', path, { id: randomUUID(), payload: incomplete }).expect(201))
    .body;
  expect((await f.call('get', path + '?summary=1').expect(200)).body[0]).not.toHaveProperty(
    'payload',
  );
  expect((await f.call('get', path + '?id=' + ref.id).expect(200)).body[0].payload).toEqual(
    incomplete,
  );
  const input = {
    ...incomplete,
    requestKey: randomUUID(),
    draft: { id: ref.id, version: ref.version },
  };
  await f.call('post', '/operations/counts', input).expect(400);
  await f.call('post', '/operations/counts', { ...input, lines: lines.slice(1) }).expect(409);
  await f
    .call('post', '/operations/counts', {
      ...input,
      lines: [...lines.slice(1), { ...lines[0], expected: 0 }],
    })
    .expect(409);
  expect(await s.db.pharmacyMovement.count({ where: { ...scope, kind: 'count' } })).toBe(0);
  const { body } = await f.call('post', '/operations/counts', { ...input, lines }).expect(201);
  await f.call('post', '/operations/counts', { ...input, lines }).expect(201);
  expect(await s.db.pharmacyMovement.count({ where: { ...scope, kind: 'count' } })).toBe(
    lines.length,
  );
  expect(
    (await f.call('get', '/operations/counts?summary=1').expect(200)).body[0],
  ).not.toHaveProperty('lines');
  expect(
    (await f.call('get', '/operations/counts?id=' + body.id).expect(200)).body[0].lines,
  ).toEqual(lines);
  const res = (
    await f
      .call('get', '/operations/movements?kind=count&search=BRANCH-151&productId=' + f.p.id)
      .expect(200)
  ).body;
  expect(res.rows).toMatchObject([{ kind: 'count', quantity: -1, balanceAfter: 2 }]);
  expect(
    (await f.call('get', '/operations/movements?search=' + f.p.barcode).expect(200)).body.total,
  ).toBe(lines.length + 1);
  expect(
    (await f.call('get', '/operations/movements?search=' + f.purchased.reference).expect(200)).body
      .rows[0],
  ).toMatchObject({ invoiceId: f.purchased.id });
});
