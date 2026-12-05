import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID, randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
import { ClinicService, createOrganization } from '../apps/api/src/service';
import { hashPassword, digest } from '../apps/api/src/security';
import { requireTestDatabaseURL } from './test-database';
import { baghdadDay, addDays } from '../packages/config/src/clinic-time';
let app: INestApplication, s: ClinicService, passwordHash: string;
const key = () => randomUUID();
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', requireTestDatabaseURL());
  vi.stubEnv('APP_ORIGIN', 'http://localhost:3000');
  vi.stubEnv('COOKIE_SECURE', 'false');
  vi.stubEnv('NODE_ENV', 'test');
  app = await createApp();
  s = app.get(ClinicService);
  passwordHash = await hashPassword('testpass');
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
const http = (cookie: string, method: string, path: string, body?: unknown) =>
  (request(app.getHttpServer()) as any)
    [method](path)
    .set('Cookie', cookie)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1')
    .send(body);
async function actor(system = 'ClinicOS', specialty = 'pathology') {
  const user = await s.db.user.create({
      data: { name: 'Synthetic connection ' + system, username: 'conn-' + key(), passwordHash },
    }),
    org = await s.db.$transaction((tx) =>
      createOrganization(tx, user.id, 'Synthetic ' + system, 'Synthetic site'),
    );
  await s.db.organization.update({
    where: { id: org.id },
    data: { system, labSpecialties: ['pathology', 'radiology', 'dental', 'optics'] },
  });
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
    data: { labScopes: ['pathology', 'radiology', 'dental', 'optics'] },
  });
  const branch = await s.db.branch.findFirstOrThrow({ where: { organizationId: org.id } }),
    cookie = 'clinicos_session=' + (await s.newSession(user.id)),
    base = `/api/specialist/${system}/${branch.id}`,
    connections = `/api/organizations/${org.id}/connections/${branch.id}`;
  const call = (m: string, p: string, b?: unknown) => http(cookie, m, p, b);
  return { user, org, branch, cookie, base, connections, call, specialty };
}
async function clinic(system = 'ClinicOS') {
  const a = await actor(system),
    base = `/api/organizations/${a.org.id}/clinic/${a.branch.id}`;
  if (system === 'ClinicOS+')
    await s.db.complexDestination.create({
      data: {
        organizationId: a.org.id,
        branchId: a.branch.id,
        kind: 'doctor',
        name: 'Synthetic doctor',
        memberId: null,
      },
    });
  const { clinicName, branchName, branchId, organizationId, ...profile } = (
    await a.call('get', base + '/profile').expect(200)
  ).body;
  await a
    .call('patch', base + '/profile', { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] })
    .expect(200);
  const patient = (
    await a
      .call('post', base + '/patients', { name: 'Synthetic linked patient', phone: '000' })
      .expect(201)
  ).body;
  const queue = (
    await a
      .call('post', base + '/queue', { patientId: patient.id, day: baghdadDay(), walkIn: true })
      .expect(201)
  ).body;
  const visit = (await a.call('post', base + '/queue/' + queue.id + '/start', {}).expect(201)).body;
  const url = base + '/visits/' + visit.id;
  const finish = async () => {
    const saved = (
      await a
        .call('patch', url, {
          version: 0,
          reason: 'Synthetic visit',
          examination: '',
          diagnosis: '',
          plan: '',
          prescription: 'Synthetic legacy prescription',
          followUpPeriod: '',
          followUpDay: null,
          materials: [],
        })
        .expect(200)
    ).body;
    await a.call('post', url + '/complete', { version: saved.version }).expect(201);
  };
  return { ...a, base, url, patient, visit, finish };
}
async function pair(
  source: Awaited<ReturnType<typeof actor>>,
  target: Awaited<ReturnType<typeof actor>>,
  kind = 'lab',
) {
  const code = randomBytes(32).toString('hex'),
    invitation = {
      code,
      kind,
      ...(kind === 'lab' ? { specialty: target.specialty } : {}),
      requestKey: key(),
    };
  await target.call('post', target.connections + '/invitations', invitation).expect(201);
  const body = { code, requestKey: key(), confirmed: true },
    link = (await source.call('post', source.connections + '/accept', body).expect(201)).body;
  return { id: link.id, code, body, invitation };
}
async function order(
  source: Awaited<ReturnType<typeof clinic>>,
  kind = 'lab',
  title = 'Synthetic linked test',
) {
  const draft = (
    await source
      .call('post', source.url + '/orders', {
        requestKey: key(),
        kind,
        title,
        details: 'Synthetic confidential indication',
      })
      .expect(201)
  ).body;
  return (
    await source
      .call('patch', source.url + '/orders/' + draft.id + '/status', {
        requestKey: key(),
        revision: draft.revision,
        status: 'requested',
      })
      .expect(200)
  ).body;
}
async function catalog(
  target: Awaited<ReturnType<typeof actor>>,
  name = 'Synthetic linked service',
) {
  return (
    await target
      .call('post', target.base + '/operations/catalog?specialty=' + target.specialty, {
        code: 'SYNTHETIC_' + key().slice(0, 8),
        name,
        price: 1000,
        definition: {
          schemaVersion: 1,
          title: 'Synthetic report',
          fields: [
            { id: 'value', label: 'نتيجة صناعية بوحدة مسجلة', type: 'short_text', required: true },
          ],
        },
      })
      .expect(201)
  ).body;
}
async function send(source: Awaited<ReturnType<typeof clinic>>, connectionId: string, o: any) {
  const body = {
    requestKey: key(),
    connectionId,
    orderId: o.id,
    revision: o.revision,
    confirmed: true,
  };
  return {
    body,
    row: (await source.call('post', source.url + '/transfers', body).expect(201)).body,
  };
}
async function member(a: Awaited<ReturnType<typeof actor>>, permissions: string[]) {
  const user = await s.db.user.create({
      data: { name: 'Synthetic limited account', username: 'limited-' + key(), passwordHash },
    }),
    role = await s.db.role.create({
      data: { organizationId: a.org.id, name: 'Synthetic limited role', permissions },
    });
  const membership = await s.db.membership.create({
    data: {
      organizationId: a.org.id,
      userId: user.id,
      roleId: role.id,
      organizationWide: false,
      labScopes: ['pathology'],
    },
  });
  await s.db.membershipBranch.create({
    data: { organizationId: a.org.id, membershipId: membership.id, branchId: a.branch.id },
  });
  return 'clinicos_session=' + (await s.newSession(user.id));
}
it('delivers one approved lab report back to its original completed visit and existing personal notification stream', async () => {
  const source = await clinic(),
    target = await actor('LabOS'),
    link = await pair(source, target),
    service = await catalog(target),
    o = await order(source),
    sent = await send(source, link.id, o),
    root = target.base + '/transfers/' + sent.row.id;
  expect((await source.call('get', source.url + '/orders').expect(200)).body.rows[0].status).toBe(
    'sent',
  );
  const accepted = (
    await target
      .call('post', root + '/accept?specialty=pathology', {
        requestKey: key(),
        version: 0,
        serviceVersionId: service.versionId,
        confirmed: true,
      })
      .expect(201)
  ).body;
  const invoice = await s.db.systemInvoice.findFirstOrThrow({
    where: { labRequest: { id: accepted.labRequestId } },
  });
  expect(invoice.total).toBe(1000);
  expect(await s.db.systemReceipt.count({ where: { invoiceId: invoice.id } })).toBe(0);
  await source.finish();
  await target
    .call('post', root + '/publish?specialty=pathology', { requestKey: key(), version: 1 })
    .expect(409);
  const details = { tests: 'Synthetic approved result' },
    values = { value: 'SYNTHETIC 42 test-unit' };
  for (const [version, status] of [
    [0, 'in_progress'],
    [1, 'review'],
    [2, 'approved'],
  ] as const)
    await target
      .call('patch', target.base + '/requests/' + accepted.labRequestId + '?specialty=pathology', {
        version,
        status,
        details,
        values,
      })
      .expect(200);
  const publication = { requestKey: key(), version: 1 };
  await target.call('post', root + '/publish?specialty=pathology', publication).expect(201);
  await target.call('post', root + '/publish?specialty=pathology', publication).expect(201);
  const orders = (await source.call('get', source.url + '/orders').expect(200)).body.rows;
  expect(orders[0].results).toHaveLength(1);
  expect(orders[0].results[0].text).toContain('نتيجة صناعية بوحدة مسجلة: SYNTHETIC 42 test-unit');
  expect(
    (await s.db.visit.findUniqueOrThrow({ where: { id: source.visit.id } })).completedAt,
  ).not.toBeNull();
  const event = await s.db.clinicalOrderEvent.findMany({
    where: { orderId: o.id, action: 'result.received' },
  });
  expect(event).toHaveLength(1);
  const notifications = await source
    .call('get', source.base + '/notifications?status=all&category=clinical&page=1')
    .expect(200);
  expect(notifications.body.rows).toEqual(
    expect.arrayContaining([expect.objectContaining({ kind: 'clinical_result', orderId: o.id })]),
  );
  expect(await s.db.clinicalOrderResult.count({ where: { orderId: o.id } })).toBe(1);
  const transfer = await s.db.systemTransfer.findUniqueOrThrow({ where: { id: sent.row.id } });
  expect(transfer.status).toBe('completed');
  const logs = await s.db.auditLog.findMany({
    where: { targetId: sent.row.id, action: 'transfer.publish' },
  });
  expect(logs).toHaveLength(2);
  expect(JSON.stringify(logs)).not.toContain('SYNTHETIC 42');
  await expect(
    s.db.systemTransfer.update({
      where: { id: transfer.id },
      data: { payload: { changed: true }, version: 3 },
    }),
  ).rejects.toThrow(/immutable/i);
  await expect(
    s.db.systemTransferEvent.deleteMany({ where: { transferId: transfer.id } }),
  ).rejects.toThrow(/immutable/i);
});
it('protects source clinical data, recipient roles, tenant/branch boundaries, CSRF, and restricted visits', async () => {
  const source = await clinic(),
    target = await actor('LabOS'),
    other = await actor('LabOS'),
    link = await pair(source, target),
    o = await order(source),
    sent = await send(source, link.id, o),
    service = await catalog(target);
  const secretary = await member(source, ['workspace.view', 'queue.manage', 'orders.dispatch']),
    reception = await member(target, ['workspace.view', 'lab.requests']);
  await http(secretary, 'get', source.url + '/transfers').expect(403);
  await http(secretary, 'post', source.url + '/transfers', sent.body).expect(403);
  const listing = (
    await http(reception, 'get', target.base + '/transfers?specialty=pathology').expect(200)
  ).body;
  expect(listing).toHaveLength(1);
  expect(listing[0]).not.toHaveProperty('payload');
  expect(JSON.stringify(listing)).not.toContain('confidential');
  await http(
    reception,
    'post',
    target.base + '/transfers/' + sent.row.id + '/accept?specialty=pathology',
    { requestKey: key(), version: 0, serviceVersionId: service.versionId, confirmed: true },
  ).expect(403);
  await http(
    reception,
    'post',
    target.base + '/transfers/' + sent.row.id + '/publish?specialty=pathology',
    { requestKey: key(), version: 0 },
  ).expect(403);
  await other
    .call('post', other.base + '/transfers/' + sent.row.id + '/accept?specialty=pathology', {
      requestKey: key(),
      version: 0,
      serviceVersionId: service.versionId,
      confirmed: true,
    })
    .expect(404);
  await other.call('get', target.base + '/transfers?specialty=pathology').expect(403);
  expect(
    (await other.call('get', other.base + '/transfers?specialty=pathology').expect(200)).body,
  ).toEqual([]);
  const sibling = await s.db.branch.create({
    data: { organizationId: source.org.id, name: 'Synthetic other branch' },
  });
  await http(
    secretary,
    'get',
    `/api/organizations/${source.org.id}/clinic/${sibling.id}/visits/${source.visit.id}/transfers`,
  ).expect(403);
  await request(app.getHttpServer())
    .post(source.url + '/transfers')
    .set('Cookie', source.cookie)
    .send(sent.body)
    .expect(403);
  const exported = (
    await target.call('post', `/api/organizations/${target.org.id}/export`, {}).expect(201)
  ).body;
  expect(exported.tables.systemTransfer).toHaveLength(1);
  expect(JSON.stringify(exported)).not.toContain(link.code);
  expect(JSON.stringify(exported.tables.systemConnectionInvite)).not.toContain('codeHash');
  await s.db.visit.update({ where: { id: source.visit.id }, data: { mentalHealth: true } });
  await source.call('get', source.url + '/transfers').expect(403);
  expect(
    (await target.call('get', target.base + '/transfers?specialty=pathology').expect(200)).body,
  ).toEqual([]);
  await target
    .call('post', target.base + '/transfers/' + sent.row.id + '/accept?specialty=pathology', {
      requestKey: key(),
      version: 0,
      serviceVersionId: service.versionId,
      confirmed: true,
    })
    .expect(403);
  const afterPrivacy = (
    await target.call('post', `/api/organizations/${target.org.id}/export`, {}).expect(201)
  ).body;
  expect(afterPrivacy.tables.systemTransfer).toEqual([]);
  await s.db.user.update({ where: { id: source.user.id }, data: { platformAdmin: true } });
  await source.call('get', source.connections).expect(403);
});
it('serializes lost-response retries, prevents duplicate local invoices, and stops future delivery after revocation', async () => {
  const source = await clinic(),
    target = await actor('LabOS'),
    link = await pair(source, target),
    service = await catalog(target),
    o = await order(source);
  await source.call('post', source.connections + '/accept', link.body).expect(201);
  const body = {
    requestKey: key(),
    connectionId: link.id,
    orderId: o.id,
    revision: o.revision,
    confirmed: true,
  };
  const [a, b] = await Promise.all([
    source.call('post', source.url + '/transfers', body),
    source.call('post', source.url + '/transfers', body),
  ]);
  expect(a.status).toBe(201);
  expect(b.status).toBe(201);
  expect(a.body.id).toBe(b.body.id);
  await source.call('post', source.url + '/transfers', { ...body, revision: 999 }).expect(409);
  const accept = {
      requestKey: key(),
      version: 0,
      serviceVersionId: service.versionId,
      confirmed: true,
    },
    url = target.base + '/transfers/' + a.body.id;
  const [c, d] = await Promise.all([
    target.call('post', url + '/accept?specialty=pathology', accept),
    target.call('post', url + '/accept?specialty=pathology', accept),
  ]);
  expect(c.status).toBe(201);
  expect(d.status).toBe(201);
  expect(c.body.labRequestId).toBe(d.body.labRequestId);
  expect(await s.db.labRequest.count({ where: { branchId: target.branch.id } })).toBe(1);
  await source
    .call('post', source.connections + '/' + link.id + '/revoke', { confirmed: true })
    .expect(201);
  await target
    .call('post', url + '/publish?specialty=pathology', { requestKey: key(), version: 1 })
    .expect(403);
  const next = await order(source);
  await source
    .call('post', source.url + '/transfers', {
      requestKey: key(),
      connectionId: link.id,
      orderId: next.id,
      revision: next.revision,
      confirmed: true,
    })
    .expect(403);
  await expect(
    s.db.systemConnection.update({
      where: { id: link.id },
      data: { active: true, revokedAt: null, revokedBy: null },
    }),
  ).rejects.toThrow(/immutable/i);
  const localBefore = await s.db.labRequest.findUniqueOrThrow({
    where: { id: c.body.labRequestId },
  });
  await source
    .call('post', source.url + '/transfers/' + a.body.id + '/cancel', {
      requestKey: key(),
      version: 1,
    })
    .expect(201);
  expect(await s.db.labRequest.findUniqueOrThrow({ where: { id: c.body.labRequestId } })).toEqual(
    localBefore,
  );
});
it('links a finalized prescription to the existing pharmacy checkout without automatic stock changes or invented doses', async () => {
  const source = await clinic(),
    target = await actor('PharmaOS'),
    link = await pair(source, target, 'pharmacy');
  const item = {
    id: key(),
    name: 'Synthetic written medicine',
    form: 'Synthetic form',
    strength: 'Synthetic strength',
    dose: 'Physician-written dose',
    frequency: 'Physician-written frequency',
    duration: 'Physician-written duration',
    instructions: 'Synthetic instructions',
  };
  await source
    .call('patch', source.url + '/prescription', { requestKey: key(), revision: 0, items: [item] })
    .expect(200);
  const body = {
    requestKey: key(),
    connectionId: link.id,
    prescription: true,
    revision: 1,
    confirmed: true,
  };
  await source.call('post', source.url + '/transfers', body).expect(409);
  await source.finish();
  const sent = (await source.call('post', source.url + '/transfers', body).expect(201)).body;
  const p = (
    await target
      .call('post', target.base + '/products', {
        name: item.name,
        barcode: key(),
        unit: 'حبة',
        price: 100,
      })
      .expect(201)
  ).body;
  const supplier = (
    await target
      .call('post', target.base + '/contacts', { name: 'Synthetic supplier', kind: 'supplier' })
      .expect(201)
  ).body;
  await target
    .call('post', target.base + '/purchases', {
      requestKey: key(),
      contactId: supplier.id,
      day: baghdadDay(),
      paid: 0,
      lines: [
        {
          productId: p.id,
          batch: 'SYNTHETIC',
          expiresOn: addDays(baghdadDay(), 90),
          quantity: 20,
          unitCost: 50,
        },
      ],
    })
    .expect(201);
  const root = target.base + '/transfers/' + sent.id;
  const accepted = (
    await target.call('post', root + '/accept', { requestKey: key(), version: 0 }).expect(201)
  ).body;
  expect(
    (await s.db.pharmacyBatch.findFirstOrThrow({ where: { branchId: target.branch.id } })).quantity,
  ).toBe(20);
  const sale = (
    await target
      .call('post', target.base + '/sales', {
        requestKey: key(),
        contactId: accepted.targetContactId,
        paid: 100,
        method: 'cash',
        lines: [{ productId: p.id, quantity: 2 }],
      })
      .expect(201)
  ).body;
  const invoiceBefore = await s.db.systemInvoice.findUniqueOrThrow({
    where: { id: sale.id },
    include: { receipts: true },
  });
  await target
    .call('post', root + '/complete', {
      requestKey: key(),
      version: 1,
      invoiceId: key(),
      confirmed: true,
    })
    .expect(409);
  const complete = { requestKey: key(), version: 1, invoiceId: sale.id, confirmed: true };
  await target.call('post', root + '/complete', complete).expect(201);
  await target.call('post', root + '/complete', complete).expect(201);
  expect(
    (await s.db.pharmacyBatch.findFirstOrThrow({ where: { branchId: target.branch.id } })).quantity,
  ).toBe(18);
  expect(
    await s.db.systemInvoice.findUniqueOrThrow({
      where: { id: sale.id },
      include: { receipts: true },
    }),
  ).toEqual(invoiceBefore);
  const list = (await source.call('get', source.url + '/transfers').expect(200)).body;
  expect(list[0].status).toBe('completed');
  expect(list[0].payload.items[0]).toEqual(item);
  const dispensed = (await source.call('get', source.url + '/dispensed').expect(200)).body;
  expect(dispensed).toEqual([{ name: item.name, quantity: 2, unit: 'حبة' }]);
  const original = (await source.call('get', source.url + '/prescription').expect(200)).body;
  expect(original.legacyText).toBe('Synthetic legacy prescription');
  expect(original.original.items).toEqual([item]);
});
it('offers active catalog entries from the linked laboratory, sorted by the doctor’s real requests', async () => {
  const source = await clinic();
  const target = await actor('LabOS');
  const other = await actor('LabOS');
  await catalog(target, 'A synthetic entry');
  await catalog(target, 'Z synthetic entry');
  await catalog(other, 'Unlinked entry');
  const getCatalog = () => source.call('get', source.url + '/orders/catalog').expect(200);
  expect((await getCatalog()).body).toEqual([]);
  await pair(source, target);
  await order(source, 'lab', 'Z synthetic entry');
  expect((await getCatalog()).body.map((entry: { name: string }) => entry.name)).toEqual([
    'Z synthetic entry',
    'A synthetic entry',
  ]);
});
it('rejects outdated prescription dispensing, mismatched services/codes and non-owner pairing, and supports a fresh corrected handoff', async () => {
  const source = await clinic(),
    target = await actor('PharmaOS'),
    link = await pair(source, target, 'pharmacy');
  const doctor = await member(source, [
    'workspace.view',
    'clinical.manage',
    'prescriptions.manage',
    'orders.manage',
    'orders.dispatch',
  ]);
  await http(doctor, 'post', source.connections + '/accept', {
    ...link.body,
    requestKey: key(),
  }).expect(403);
  await source.call('post', source.connections + '/preview', { code: 'not-a-code' }).expect(400);
  const expiredCode = randomBytes(32).toString('hex');
  const expired = await s.db.systemConnectionInvite.create({
    data: {
      organizationId: target.org.id,
      branchId: target.branch.id,
      kind: 'pharmacy',
      codeHash: digest(expiredCode),
      requestKey: key(),
      createdBy: target.user.id,
      expiresAt: new Date(0),
    },
  });
  await source.call('post', source.connections + '/preview', { code: expiredCode }).expect(400);
  await expect(s.db.systemConnectionInvite.delete({ where: { id: expired.id } })).rejects.toThrow(
    /immutable/i,
  );
  const item = {
    id: key(),
    name: 'Synthetic medicine',
    form: '',
    strength: '',
    dose: 'Written dose',
    frequency: '',
    duration: '',
    instructions: '',
  };
  await source
    .call('patch', source.url + '/prescription', { requestKey: key(), revision: 0, items: [item] })
    .expect(200);
  await source.finish();
  const sent = (
    await source
      .call('post', source.url + '/transfers', {
        requestKey: key(),
        connectionId: link.id,
        prescription: true,
        revision: 1,
        confirmed: true,
      })
      .expect(201)
  ).body;
  const accepted = (
    await target
      .call('post', target.base + '/transfers/' + sent.id + '/accept', {
        requestKey: key(),
        version: 0,
      })
      .expect(201)
  ).body;
  await source
    .call('post', source.url + '/prescription/corrections', {
      requestKey: key(),
      revision: 1,
      items: [{ ...item, instructions: 'Synthetic explicit correction' }],
      reason: 'Synthetic reason',
    })
    .expect(201);
  await target
    .call('post', target.base + '/transfers/' + sent.id + '/complete', {
      requestKey: key(),
      version: 1,
      invoiceId: key(),
      confirmed: true,
    })
    .expect(409);
  await source
    .call('post', source.url + '/transfers/' + sent.id + '/cancel', {
      requestKey: key(),
      version: 1,
    })
    .expect(201);
  const next = (
    await source
      .call('post', source.url + '/transfers', {
        requestKey: key(),
        connectionId: link.id,
        prescription: true,
        revision: 2,
        confirmed: true,
      })
      .expect(201)
  ).body;
  const acceptedNext = (
    await target
      .call('post', target.base + '/transfers/' + next.id + '/accept', {
        requestKey: key(),
        version: 0,
      })
      .expect(201)
  ).body;
  expect(acceptedNext.targetContactId).toBe(accepted.targetContactId);
  const lab = await actor('LabOS', 'radiology'),
    radiology = await pair(source, lab),
    pathology = await order(source);
  await source
    .call('post', source.url + '/transfers', {
      requestKey: key(),
      connectionId: radiology.id,
      orderId: pathology.id,
      revision: pathology.revision,
      confirmed: true,
    })
    .expect(409);
});
it('uses the same guarded order/return path for a ClinicOS+ doctor and a linked radiology department', async () => {
  const source = await clinic('ClinicOS+'),
    target = await actor('LabOS', 'radiology'),
    link = await pair(source, target),
    o = await order(source, 'mri');
  const sent = await send(source, link.id, o);
  expect((await source.call('get', source.url + '/transfers').expect(200)).body[0].id).toBe(
    sent.row.id,
  );
  expect(
    (await target.call('get', target.base + '/transfers?specialty=radiology').expect(200)).body[0]
      .payload.order.kind,
  ).toBe('mri');
});
for (const specialty of ['dental', 'optics'])
  it(
    'routes an explicitly selected other examination to linked ' +
      specialty +
      ' without inferring a clinical service',
    async () => {
      const source = await clinic(),
        target = await actor('LabOS', specialty),
        link = await pair(source, target),
        o = await order(source, 'other'),
        sent = await send(source, link.id, o);
      const inbox = (
        await target.call('get', target.base + '/transfers?specialty=' + specialty).expect(200)
      ).body;
      expect(inbox[0]).toMatchObject({
        id: sent.row.id,
        specialty,
        payload: { order: { kind: 'other' } },
      });
    },
  );
it('returns the saved laboratory field labels, selected option labels and measurement units without clinical interpretation', async () => {
  const { labTransferReport } = await import('../apps/api/src/lab-transfer-report');
  const text = labTransferReport(
    {
      service: 'Synthetic report',
      specialty: 'pathology',
      templateSnapshot: {
        definition: {
          fields: [
            { id: 'measurement', label: 'قياس مسجل', type: 'measurement', units: ['test-unit'] },
            {
              id: 'choice',
              label: 'اختيار مسجل',
              type: 'select',
              options: [{ value: 'recorded', label: 'نص الاختيار الأصلي' }],
            },
          ],
        },
      },
      details: { tests: 'Synthetic saved text' },
      resultValues: { measurement: { value: 42, unit: 'test-unit' }, choice: 'recorded' },
      approvedAt: new Date('2026-11-14T10:00:00Z'),
    } as any,
    'SYNTHETIC-REFERENCE',
  );
  expect(text).toContain('قياس مسجل: 42 test-unit');
  expect(text).toContain('اختيار مسجل: نص الاختيار الأصلي');
  expect(text).toContain('Synthetic saved text');
});
it('waits for a complex-wide edit before locking either endpoint, so unrelated standalone work can finish', async () => {
  const { lockBranchScopes } = await import('../apps/api/src/branch-locks');
  const source = await actor('ClinicOS+'),
    target = await actor('LabOS');
  let release!: () => void, held!: () => void, announced!: (pid: number) => void;
  const hold = new Promise<void>((r) => {
      release = r;
    }),
    locked = new Promise<void>((r) => {
      held = r;
    }),
    started = new Promise<number>((r) => {
      announced = r;
    });
  const editor = s.db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${source.org.id}::uuid FOR UPDATE`;
      held();
      await hold;
      await tx.$queryRaw`SELECT id FROM "Branch" WHERE id=${source.branch.id}::uuid FOR UPDATE`;
    },
    { timeout: 15000 },
  );
  await locked;
  const handoff = s.db.$transaction(
    async (tx) => {
      const [{ pid }] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
      announced(pid);
      await lockBranchScopes(tx, [target.branch.id, source.branch.id]);
    },
    { timeout: 15000 },
  );
  try {
    const pid = await started;
    let waiting = false;
    for (let n = 0; n < 100; n++) {
      const activity = await s.db.$queryRaw<
        { waiting: boolean }[]
      >`SELECT wait_event_type='Lock' AS waiting FROM pg_stat_activity WHERE pid=${pid}`;
      if (activity[0]?.waiting) {
        waiting = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(waiting).toBe(true);
    // This real NOWAIT query would fail if the handoff took branch locks before its complex lock.
    await s.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Branch" WHERE id=${target.branch.id}::uuid FOR UPDATE NOWAIT`;
    });
  } finally {
    release();
    await Promise.allSettled([editor, handoff]);
  }
  await expect(editor).resolves.toBeUndefined();
  await expect(handoff).resolves.toBeUndefined();
});
it('keeps organization foreign-key reads available during a native complex handoff lock', async () => {
  const { lockBranchScopes } = await import('../apps/api/src/branch-locks');
  const complex = await actor('ClinicOS+');
  let release!: () => void, held!: () => void;
  const gate = new Promise<void>((r) => {
      release = r;
    }),
    ready = new Promise<void>((r) => {
      held = r;
    });
  const native = s.db.$transaction(
    async (tx) => {
      await lockBranchScopes(tx, [complex.branch.id]);
      held();
      await gate;
    },
    { timeout: 10000 },
  );
  await ready;
  try {
    await s.db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '500ms'");
      await tx.auditLog.create({
        data: {
          organizationId: complex.org.id,
          actorId: complex.user.id,
          action: 'synthetic.parallel.audit',
          targetId: complex.org.id,
          outcome: 'success',
        },
      });
    });
  } finally {
    release();
    await Promise.allSettled([native]);
  }
  await expect(native).resolves.toBeUndefined();
});
for (const kind of ['lab', 'pharmacy'])
  it(
    'accepts a handoff through the enabled ' +
      kind +
      ' department of ClinicOS+ using the existing specialist scope',
    async () => {
      const source = await clinic(),
        target = await actor('ClinicOS+');
      await s.db.complexDestination.create({
        data: {
          organizationId: target.org.id,
          branchId: target.branch.id,
          name: 'Synthetic linked department',
          kind: kind === 'lab' ? 'pathology' : 'pharmacy',
        },
      });
      target.base = `/api/specialist/${kind === 'lab' ? 'LabOS' : 'PharmaOS'}/${target.branch.id}`;
      const link = await pair(source, target, kind);
      let sent: any;
      if (kind === 'lab') {
        const o = await order(source);
        sent = (await send(source, link.id, o)).row;
        const service = await catalog(target);
        await target
          .call('post', target.base + '/transfers/' + sent.id + '/accept?specialty=pathology', {
            requestKey: key(),
            version: 0,
            serviceVersionId: service.versionId,
            confirmed: true,
          })
          .expect(201);
      } else {
        await source
          .call('patch', source.url + '/prescription', {
            requestKey: key(),
            revision: 0,
            items: [
              {
                id: key(),
                name: 'Synthetic department prescription',
                form: '',
                strength: '',
                dose: 'Physician-written',
                frequency: '',
                duration: '',
                instructions: '',
              },
            ],
          })
          .expect(200);
        await source.finish();
        sent = (
          await source
            .call('post', source.url + '/transfers', {
              requestKey: key(),
              connectionId: link.id,
              prescription: true,
              revision: 1,
              confirmed: true,
            })
            .expect(201)
        ).body;
        await target
          .call('post', target.base + '/transfers/' + sent.id + '/accept', {
            requestKey: key(),
            version: 0,
          })
          .expect(201);
      }
      const inbox = (
        await target
          .call('get', target.base + '/transfers' + (kind === 'lab' ? '?specialty=pathology' : ''))
          .expect(200)
      ).body;
      expect(inbox[0]).toMatchObject({
        id: sent.id,
        status: 'accepted',
        kind,
        payload: { patient: { name: source.patient.name } },
      });
    },
  );
