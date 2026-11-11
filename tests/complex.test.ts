import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
import { ClinicService, createOrganization } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
import { baghdadDay } from '../packages/config/src/clinic-time';
let app: INestApplication, s: ClinicService;
const call = (method: string, path: string, cookie: string, body?: unknown) =>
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
  app = await createApp();
  s = app.get(ClinicService);
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
async function account() {
  const u = await s.db.user.create({
    data: {
      name: 'Synthetic complex owner',
      username: 'complex-' + randomUUID(),
      passwordHash: await hashPassword('testpass'),
    },
  });
  const o = await s.db.$transaction((tx) =>
    createOrganization(tx, u.id, 'Synthetic complex', 'Legacy main'),
  );
  await s.db.organization.update({ where: { id: o.id }, data: { system: 'ClinicOS+' } });
  return {
    org: o.id,
    user: u.id,
    cookie: 'clinicos_session=' + (await s.newSession(u.id)),
    base: 'complex/' + o.id,
  };
}
async function dest(
  a: Awaited<ReturnType<typeof account>>,
  name = 'Synthetic doctor',
  kind = 'doctor',
) {
  return (
    await call('post', a.base + '/destinations', a.cookie, {
      name,
      kind,
      room: 'غرفة ١',
      specialty: 'عام',
      schedule: '٤–٨ مساءً',
    }).expect(201)
  ).body;
}
async function person(a: Awaited<ReturnType<typeof account>>) {
  return (
    await call('post', a.base + '/people', a.cookie, {
      name: 'Synthetic visitor',
      phone: '000',
    }).expect(201)
  ).body;
}
async function staff(
  a: Awaited<ReturnType<typeof account>>,
  permissions: string[],
  branchIds: string[],
  labScopes: string[] = [],
) {
  const username = 'complex-staff-' + randomUUID();
  const result = await call('post', a.base + '/team', a.cookie, {
    name: 'Synthetic staff',
    username,
    password: 'testpass',
    permissions,
    branchIds,
    labScopes,
    organizationWide: false,
  }).expect(201);
  const member = await s.db.membership.findUniqueOrThrow({ where: { id: result.body.id } });
  await s.db.user.update({ where: { id: member.userId }, data: { mustChangePassword: false } });
  return {
    id: member.id,
    user: member.userId,
    cookie: 'clinicos_session=' + (await s.newSession(member.userId)),
  };
}
it('maintains one shared visitor and independent daily doctor sequences while bridging existing clinical queues', async () => {
  const a = await account(),
    one = await dest(a),
    two = await dest(a, 'Synthetic doctor 2'),
    p = await person(a),
    p2 = await person(a);
  const body = { personId: p.id, destinationId: one.id, requestKey: randomUUID() };
  const q1 = (await call('post', a.base + '/queue', a.cookie, body).expect(201)).body;
  expect(q1.number).toBe(1);
  await call('post', a.base + '/queue', a.cookie, body).expect(201);
  const q2 = (
    await call('post', a.base + '/queue', a.cookie, {
      personId: p.id,
      destinationId: two.id,
      requestKey: randomUUID(),
    }).expect(201)
  ).body;
  expect(q2.number).toBe(1);
  const q3 = (
    await call('post', a.base + '/queue', a.cookie, {
      personId: p2.id,
      destinationId: one.id,
      requestKey: randomUUID(),
    }).expect(201)
  ).body;
  expect(q3.number).toBe(2);
  expect(await s.db.complexPatientLink.count({ where: { personId: p.id } })).toBe(2);
  expect(await s.db.complexPerson.count({ where: { id: p.id } })).toBe(1);
  const clinical = await s.db.queueEntry.findUniqueOrThrow({ where: { id: q1.clinicalQueueId } });
  expect(clinical.branchId).toBe(one.branchId);
  expect(clinical.number).toBe(q1.number);
  await s.db.queueEntry.update({ where: { id: clinical.id }, data: { status: 'in_progress' } });
  const data = (await call('get', a.base, a.cookie).expect(200)).body;
  expect(data.queues.find((v: any) => v.id === q1.id).status).toBe('in_progress');
  expect(data.destinations.find((v: any) => v.id === one.id).busy).toBe(true);
});
it('rejects cross-tenant destinations, people, departments, anonymous reads and finance-only medical data', async () => {
  const a = await account(),
    b = await account(),
    d = await dest(a),
    wrong = await dest(b),
    p = await person(a);
  await call('get', a.base, '').expect(401);
  await call('get', a.base, b.cookie).expect(403);
  await call('post', a.base + '/queue', a.cookie, {
    personId: p.id,
    destinationId: wrong.id,
    requestKey: randomUUID(),
  }).expect(403);
  const f = await staff(a, ['workspace.view', 'finance.manage'], [d.branchId]);
  const read = (await call('get', a.base, f.cookie).expect(200)).body;
  expect(read.people).toEqual([]);
  expect(read.queues).toEqual([]);
  await call('post', a.base + '/people', f.cookie, { name: 'Forbidden' }).expect(403);
  await call('get', 'specialist/LabOS/' + d.branchId + '?specialty=pathology', a.cookie).expect(
    403,
  );
  const owner = await s.db.user.create({
    data: {
      name: 'Platform metadata only',
      platformAdmin: true,
      passwordHash: await hashPassword('testpass'),
    },
  });
  await call('get', a.base, 'clinicos_session=' + (await s.newSession(owner.id))).expect(403);
});
it('concurrent reception bookings keep unique sequence numbers and cannot enqueue into an ungranted site', async () => {
  const a = await account(),
    d = await dest(a),
    other = await dest(a, 'Other doctor'),
    p = await person(a),
    p2 = await person(a);
  const results = await Promise.all(
    [p, p2].map((p) =>
      call('post', a.base + '/queue', a.cookie, {
        personId: p.id,
        destinationId: d.id,
        requestKey: randomUUID(),
      }),
    ),
  );
  expect(results.map((r) => r.status)).toEqual([201, 201]);
  expect(results.map((r) => r.body.number).sort()).toEqual([1, 2]);
  const receptionist = await staff(a, ['workspace.view', 'queue.manage'], [d.branchId]);
  await call('post', a.base + '/queue', receptionist.cookie, {
    personId: p.id,
    destinationId: other.id,
    requestKey: randomUUID(),
  }).expect(403);
});
it('creates real internal lab requests and shows them only to the authorized receiving department', async () => {
  const a = await account(),
    doctor = await dest(a),
    lab = await dest(a, 'Synthetic laboratory', 'pathology'),
    rad = await dest(a, 'Synthetic radiology', 'radiology'),
    p = await person(a);
  const body = {
    personId: p.id,
    fromId: doctor.id,
    toId: lab.id,
    service: 'Synthetic CBC',
    requestKey: randomUUID(),
  };
  const referral = (await call('post', a.base + '/referrals', a.cookie, body).expect(201)).body;
  await call('post', a.base + '/referrals', a.cookie, body).expect(201);
  const requestRow = await s.db.labRequest.findUniqueOrThrow({
    where: { id: referral.labRequestId },
  });
  expect(requestRow.branchId).toBe(lab.branchId);
  expect(requestRow.specialty).toBe('pathology');
  const tech = await staff(
    a,
    ['workspace.view', 'lab.requests', 'lab.results'],
    [lab.branchId],
    ['pathology'],
  );
  const directory = (await call('get', a.base, tech.cookie).expect(200)).body;
  expect(directory.referrals.map((r: any) => r.id)).toEqual([referral.id]);
  expect(directory.departmentStats.find((d: any) => d.destinationId === lab.id).total).toBe(1);
  expect(directory.departmentStats.some((d: any) => d.destinationId === rad.id)).toBe(false);
  expect(directory.referrals[0]).not.toHaveProperty('details');
  const data = (
    await call(
      'get',
      'specialist/LabOS/' + lab.branchId + '?specialty=pathology',
      tech.cookie,
    ).expect(200)
  ).body;
  expect(data.requests[0].id).toBe(requestRow.id);
  expect(data.incoming[0].id).toBe(referral.id);
  await call(
    'get',
    'specialist/LabOS/' + rad.branchId + '?specialty=radiology',
    tech.cookie,
  ).expect(403);
  await call(
    'get',
    'specialist/LabOS/' + lab.branchId + '?specialty=radiology',
    tech.cookie,
  ).expect(403);
  await s.db.labRequest.update({
    where: { id: requestRow.id },
    data: { status: 'approved', details: { tests: 'Private synthetic result' } },
  });
  expect((await call('get', a.base, a.cookie)).body.referrals[0].status).toBe('approved');
});
it('records real cash movements without duplication and preserves manual access suspension', async () => {
  const a = await account(),
    d = await dest(a),
    body = {
      kind: 'cash.receipt',
      destinationId: d.id,
      amount: 25000,
      day: baghdadDay(),
      description: 'Synthetic receipt',
      requestKey: randomUUID(),
    };
  await call('post', a.base + '/ledger', a.cookie, body).expect(201);
  await call('post', a.base + '/ledger', a.cookie, body).expect(201);
  await call('post', a.base + '/ledger', a.cookie, { ...body, amount: 30000 }).expect(409);
  await call('post', a.base + '/ledger', a.cookie, {
    ...body,
    kind: 'cash.expense',
    amount: 5000,
    requestKey: randomUUID(),
  }).expect(201);
  const data = (await call('get', a.base, a.cookie)).body;
  expect(data.summary.received).toBe(25000);
  expect(data.summary.expenses).toBe(5000);
  await s.db.organization.update({ where: { id: a.org }, data: { accessEnabled: false } });
  await call('get', a.base, a.cookie).expect(403);
});
it('purchases and atomically transfers site inventory without changing visit material links', async () => {
  const a = await account(),
    one = await dest(a),
    two = await dest(a, 'Other storage');
  const body = {
    kind: 'stock.purchase',
    destinationId: one.id,
    name: 'Synthetic gloves',
    supplier: 'Synthetic supplier',
    quantity: 10,
    unitCost: 1000,
    requestKey: randomUUID(),
  };
  await call('post', a.base + '/stock', a.cookie, body).expect(201);
  await call('post', a.base + '/stock', a.cookie, body).expect(201);
  const item = await s.db.inventoryItem.findFirstOrThrow({ where: { branchId: one.branchId } }),
    move = {
      kind: 'stock.transfer',
      destinationId: one.id,
      itemId: item.id,
      toId: two.id,
      quantity: 4,
      requestKey: randomUUID(),
    };
  await call('post', a.base + '/stock', a.cookie, move).expect(201);
  await call('post', a.base + '/stock', a.cookie, move).expect(201);
  expect((await s.db.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })).quantity).toBe(6);
  expect(
    (await s.db.inventoryItem.findFirstOrThrow({ where: { branchId: two.branchId } })).quantity,
  ).toBe(4);
  await call('post', a.base + '/stock', a.cookie, {
    ...move,
    quantity: 7,
    requestKey: randomUUID(),
  }).expect(409);
  expect((await s.db.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })).quantity).toBe(6);
});
it('saves profile and doctor room changes with actor and before/after, without writing secrets to the audit', async () => {
  const a = await account(),
    d = await dest(a);
  await call('patch', a.base + '/destinations/' + d.id, a.cookie, {
    name: d.name,
    specialty: d.specialty,
    room: 'غرفة ٢',
    schedule: '٥–٩',
    active: true,
  }).expect(200);
  await call('patch', a.base + '/profile', a.cookie, {
    name: 'Synthetic updated complex',
    phone: '000',
    governorate: 'بغداد',
    rooms: '١،٢',
    hours: '٤–٩',
    queueNote: 'Synthetic reception note',
  }).expect(200);
  const event = await s.db.complexEvent.findFirstOrThrow({
    where: { organizationId: a.org, action: 'complex.destination.updated' },
  });
  expect((event.before as any).room).toBe('غرفة ١');
  expect((event.after as any).room).toBe('غرفة ٢');
  expect(event.actorName).toBe('Synthetic complex owner');
  const data = (await call('get', a.base, a.cookie)).body;
  expect(data.profile.queueNote).toBe('Synthetic reception note');
  expect(data.organization.name).toBe('Synthetic updated complex');
  expect(JSON.stringify(data.events)).not.toContain('testpass');
});
it('keeps new staff sessions gated by temporary-password change, and protects owners and delegation boundaries', async () => {
  const a = await account(),
    d = await dest(a),
    result = await call('post', a.base + '/team', a.cookie, {
      name: 'Synthetic reception',
      username: 'new-' + randomUUID(),
      password: 'testpass',
      permissions: ['workspace.view', 'patients.manage', 'queue.manage'],
      organizationWide: true,
      branchIds: [],
      labScopes: [],
    }).expect(201);
  const member = await s.db.membership.findUniqueOrThrow({ where: { id: result.body.id } }),
    user = await s.db.user.findUniqueOrThrow({ where: { id: member.userId } });
  expect(user.mustChangePassword).toBe(true);
  expect(user.passwordHash).not.toContain('testpass');
  await call('get', a.base, 'clinicos_session=' + (await s.newSession(user.id))).expect(403);
  const restricted = await staff(a, ['workspace.view', 'staff.manage'], [d.branchId]);
  await call('post', a.base + '/team', restricted.cookie, {
    name: 'Elevation',
    username: 'bad-' + randomUUID(),
    password: 'testpass',
    permissions: ['workspace.view', 'clinical.manage'],
    organizationWide: true,
    branchIds: [],
    labScopes: [],
  }).expect(403);
  const owner = await s.db.membership.findUniqueOrThrow({
    where: { organizationId_userId: { organizationId: a.org, userId: a.user } },
  });
  await call('patch', a.base + '/team/' + owner.id, a.cookie, {
    permissions: ['workspace.view'],
    active: false,
    organizationWide: false,
    branchIds: [],
    labScopes: [],
  }).expect(403);
});
it('settles existing visit receivables through the existing payment service without double-counting cash', async () => {
  const a = await account(),
    d = await dest(a),
    p = await person(a);
  const q = (
    await call('post', a.base + '/queue', a.cookie, {
      personId: p.id,
      destinationId: d.id,
      requestKey: randomUUID(),
    }).expect(201)
  ).body;
  const clinical = await s.db.queueEntry.findUniqueOrThrow({ where: { id: q.clinicalQueueId } });
  const visit = await s.db.visit.create({
    data: {
      organizationId: a.org,
      branchId: d.branchId,
      patientId: clinical.patientId,
      queueId: clinical.id,
      doctorId: a.user,
      doctorName: 'Synthetic doctor',
      fee: 40000,
      completedAt: new Date(),
      completedDay: baghdadDay(),
    },
  });
  const body = {
    kind: 'cash.receipt',
    destinationId: d.id,
    amount: 15000,
    day: baghdadDay(),
    description: 'Synthetic visit payment',
    requestKey: randomUUID(),
    visitId: visit.id,
  };
  await call('post', a.base + '/ledger', a.cookie, body).expect(201);
  await call('post', a.base + '/ledger', a.cookie, body).expect(201);
  const data = (await call('get', a.base, a.cookie).expect(200)).body;
  expect(data.summary.received).toBe(15000);
  expect(data.dues.find((v: any) => v.reference === visit.id).paid).toBe(15000);
  expect(await s.db.clinicPayment.count({ where: { visitId: visit.id } })).toBe(1);
  await call('post', a.base + '/ledger', a.cookie, {
    ...body,
    amount: 26000,
    requestKey: randomUUID(),
  }).expect(400);
});
it('keeps doctor-created files and bookings visible in the shared directory without changing ClinicOS records', async () => {
  const a = await account(),
    d = await dest(a);
  const created = await call(
    'post',
    `organizations/${a.org}/clinic/${d.branchId}/patients`,
    a.cookie,
    { name: 'Synthetic direct clinical file', phone: '000', sex: 'unspecified', address: '' },
  ).expect(201);
  const link = await s.db.complexPatientLink.findFirstOrThrow({
    where: { branchId: d.branchId, patientId: created.body.id },
  });
  expect((await s.db.complexPerson.findUniqueOrThrow({ where: { id: link.personId } })).name).toBe(
    'Synthetic direct clinical file',
  );
});

it('retries shared registration safely and records partial supplier settlement as actual cash only', async () => {
  const a = await account(),
    d = await dest(a);
  const registration = {
    name: 'Synthetic single identity',
    phone: '000',
    requestKey: randomUUID(),
  };
  const p = (await call('post', a.base + '/people', a.cookie, registration).expect(201)).body;
  expect((await call('post', a.base + '/people', a.cookie, registration).expect(201)).body.id).toBe(
    p.id,
  );
  await call('post', a.base + '/people', a.cookie, {
    ...registration,
    name: 'Changed input',
  }).expect(409);
  const purchase = (
    await call('post', a.base + '/stock', a.cookie, {
      kind: 'stock.purchase',
      destinationId: d.id,
      name: 'Synthetic supplies',
      quantity: 10,
      unitCost: 1000,
      paid: 2000,
      requestKey: randomUUID(),
    }).expect(201)
  ).body;
  let data = (await call('get', a.base, a.cookie)).body;
  expect(data.summary.expenses).toBe(2000);
  expect(data.dues.find((v: any) => v.reference === purchase.id).paid).toBe(2000);
  const settlement = {
    kind: 'cash.expense',
    destinationId: d.id,
    amount: 3000,
    purchaseId: purchase.id,
    day: baghdadDay(),
    description: 'Partial supplier settlement',
    requestKey: randomUUID(),
  };
  await call('post', a.base + '/ledger', a.cookie, settlement).expect(201);
  await call('post', a.base + '/ledger', a.cookie, settlement).expect(201);
  await call('post', a.base + '/ledger', a.cookie, {
    ...settlement,
    amount: 6000,
    requestKey: randomUUID(),
  }).expect(400);
  data = (await call('get', a.base, a.cookie)).body;
  expect(data.summary.expenses).toBe(5000);
  expect(data.dues.find((v: any) => v.reference === purchase.id).paid).toBe(5000);
});

it('opens the authorized department when the same account belongs to more than one organization', async () => {
  const first = await account(),
    second = await account(),
    lab = await dest(second, 'Second complex laboratory', 'pathology');
  const owner = await s.db.membership.findFirstOrThrow({
    where: { organizationId: second.org, userId: second.user },
  });
  await s.db.membership.create({
    data: {
      organizationId: second.org,
      userId: first.user,
      roleId: owner.roleId,
      organizationWide: true,
    },
  });
  const result = await call(
    'get',
    'specialist/LabOS/' + lab.branchId + '?specialty=pathology',
    first.cookie,
  ).expect(200);
  expect(result.body.organization.id).toBe(second.org);
});
