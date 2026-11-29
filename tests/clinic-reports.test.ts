import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
import { requireTestDatabaseURL } from './test-database';
import { csvCell } from '../apps/api/src/clinic-report-csv';
import { dayStart, addDays } from '../packages/config/src/clinic-time';
let app: INestApplication,
  s: ClinicService,
  owner: string,
  other: string,
  secretary: string,
  second: string,
  doctor: string,
  finance: string,
  org: string,
  branch: string,
  root: string,
  doctorRole: string,
  doctorPermissions: string[];
let old: any,
  edge: any,
  next: any,
  newVisit: any,
  restricted: any,
  normalAfterPrivate: any,
  patientNew: any,
  expense: any;
const suffix = randomUUID(),
  call = (method: 'get' | 'post' | 'patch', path: string, body?: unknown, cookie = owner) =>
    request(app.getHttpServer())
      [method](path)
      .set('Cookie', cookie)
      .set('Origin', 'http://localhost:3000')
      .set('X-Clinicos-CSRF', '1')
      .send(body);
async function staff(roleKey: string, permissions?: string[]) {
  const u = await s.db.user.create({
    data: {
      name: 'Synthetic report ' + roleKey,
      username: 'report-staff-' + randomUUID(),
      passwordHash: await hashPassword('testpass'),
    },
  });
  const role = permissions
    ? await s.db.role.create({
        data: { organizationId: org, name: 'Synthetic ' + randomUUID(), permissions },
      })
    : await s.db.role.findUniqueOrThrow({
        where: { organizationId_systemKey: { organizationId: org, systemKey: roleKey } },
      });
  const m = await s.db.membership.create({
    data: { organizationId: org, userId: u.id, roleId: role.id, organizationWide: false },
  });
  await s.db.membershipBranch.create({
    data: { organizationId: org, membershipId: m.id, branchId: branch },
  });
  return { cookie: 'clinicos_session=' + (await s.newSession(u.id)), role };
}
let sequence = 0;
async function patient(name: string) {
  return (await call('post', root + '/patients', { name, phone: '07000000000' }).expect(201)).body;
}
async function visit(
  p: any,
  at: string,
  fee = 0,
  discount = 0,
  wait: number | null = 20,
  mentalHealth = false,
) {
  const completedAt = new Date(at),
    day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(completedAt),
    start = new Date(completedAt.getTime() - 60000),
    q = await s.db.queueEntry.create({
      data: {
        organizationId: org,
        branchId: branch,
        patientId: p.id,
        day,
        number: ++sequence,
        status: 'completed',
        arrivedAt: wait === null ? null : new Date(start.getTime() - wait * 60000),
        startedAt: start,
        completedAt,
      },
    });
  return s.db.visit.create({
    data: {
      organizationId: org,
      branchId: branch,
      patientId: p.id,
      queueId: q.id,
      doctorId: (
        await s.db.membership.findFirstOrThrow({
          where: { organizationId: org, role: { systemKey: 'owner' } },
        })
      ).userId,
      doctorName: 'طبيب صناعي',
      completedAt,
      completedDay: day,
      fee,
      discount,
      mentalHealth,
      reason: mentalHealth ? 'محتوى نفسي سري صناعي' : 'سبب صناعي',
    },
  });
}
async function payment(v: any, amount: number, receivedOn: string, method = 'cash') {
  return s.db.clinicPayment.create({
    data: {
      organizationId: org,
      branchId: branch,
      visitId: v.id,
      amount,
      receivedOn,
      method,
      requestKey: randomUUID(),
    },
  });
}
async function makeOrder(v = next, kind = 'lab') {
  return (
    await call('post', root + '/visits/' + v.id + '/orders', {
      requestKey: randomUUID(),
      kind,
      title: 'عنوان فحص سري صناعي',
      details: 'تفاصيل سريرية لا تدخل التقارير',
    }).expect(201)
  ).body;
}
async function requestOrder(row: any, v = next) {
  return (
    await call('patch', root + '/visits/' + v.id + '/orders/' + row.id + '/status', {
      requestKey: randomUUID(),
      revision: row.revision,
      status: 'requested',
      comment: '',
    }).expect(200)
  ).body;
}
async function result(row: any, v = next) {
  const input = {
    requestKey: randomUUID(),
    revision: row.revision,
    text: 'نتيجة سرية فعلية صناعية',
    attachmentId: null,
    comment: 'تعليق خاص',
  };
  await call('post', root + '/visits/' + v.id + '/orders/' + row.id + '/results', input).expect(
    201,
  );
  return input;
}
const report = (query = 'from=2020-02-29&to=2020-02-29', cookie = owner) =>
  call('get', root + '/reports?' + query, undefined, cookie);
const notifications = (cookie = owner, query = 'status=all') =>
  call('get', root + '/notifications?' + query, undefined, cookie);
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', requireTestDatabaseURL());
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('APP_ORIGIN', 'http://localhost:3000');
  vi.stubEnv('COOKIE_SECURE', 'false');
  vi.stubEnv('DEV_DEMO_ACCESS', 'false');
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  s = app.get(ClinicService);
  for (const name of ['owner', 'other']) {
    const cookie =
      'clinicos_session=' +
      (await s.register({
        name: 'Synthetic report ' + name,
        username: 'report-' + name + '-' + suffix,
        password: 'testpass',
        organizationName: 'Synthetic reports ' + name,
        branchName: 'Synthetic reports',
      }));
    if (name === 'owner') owner = cookie;
    else other = cookie;
  }
  const me = (await call('get', '/api/auth/me')).body;
  org = me.workspaces[0].id;
  branch = me.workspaces[0].branches[0].id;
  root = `/api/organizations/${org}/clinic/${branch}`;
  secretary = (await staff('receptionist')).cookie;
  second = (await staff('receptionist')).cookie;
  const d = await staff('doctor');
  doctor = d.cookie;
  doctorRole = d.role.id;
  doctorPermissions = d.role.permissions;
  finance = (await staff('finance', ['finance.manage'])).cookie;
  const p = await patient('مراجع عائد صناعي'),
    p2 = await patient('=HYPERLINK("https://example.invalid","صناعي")'),
    p3 = await patient('مراجع رابع صناعي');
  patientNew = p2;
  await patient('ملف مسجل بلا زيارات');
  old = await visit(p, '2020-02-27T12:00:00+03:00', 100000, 10000);
  edge = await visit(p, '2020-02-28T20:59:59.999Z');
  next = await visit(p, '2020-02-28T21:00:00.000Z', 0, 0, null);
  newVisit = await visit(p2, '2020-02-29T10:00:00+03:00', 50000, 0, 30);
  restricted = await visit(p3, '2020-02-28T12:00:00+03:00', 30000, 0, 60, true);
  normalAfterPrivate = await visit(p3, '2020-02-29T12:00:00+03:00', 0, 0, -10);
  await payment(old, 20000, '2020-02-28');
  await payment(old, 30000, '2020-02-29', 'card');
  await payment(old, 5000, '2020-03-01');
  await payment(newVisit, 10000, '2020-02-29');
  await payment(restricted, 20000, '2020-02-29');
  expense = await s.db.clinicExpense.create({
    data: {
      organizationId: org,
      branchId: branch,
      category: 'other',
      description: '@SUM(1,1)',
      amount: 40000,
      dueOn: '2020-02-27',
      requestKey: randomUUID(),
    },
  });
  for (const [amount, paidOn, method] of [
    [4000, '2020-02-28', 'cash'],
    [5000, '2020-02-29', 'card'],
    [2000, '2020-02-29', null],
    [3000, '2020-03-01', 'transfer'],
  ] as const)
    await s.db.expensePayment.create({
      data: {
        organizationId: org,
        branchId: branch,
        expenseId: expense.id,
        amount,
        paidOn,
        method,
        requestKey: randomUUID(),
      },
    });
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
describe('ClinicOS report periods, cash receipts and visit-derived patients', () => {
  it('counts partial cash receipts/payments by their recorded day and keeps current debts independent', async () => {
    const r = (await report().expect(200)).body;
    expect(r.financial).toMatchObject({
      received: 60000,
      paid: 7000,
      net: 53000,
      patientDebt: 85000,
      clinicDebt: 26000,
      unrecordedPaid: 2000,
    });
    expect(r.financial.rows).toHaveLength(5);
    expect(r.daily).toEqual([
      { day: '2020-02-29', visits: 3, received: 60000, paid: 7000, net: 53000 },
    ]);
    const before = (await report('from=2020-02-28&to=2020-02-28').expect(200)).body;
    expect(before.financial).toMatchObject({
      received: 20000,
      paid: 4000,
      net: 16000,
      patientDebt: 85000,
      clinicDebt: 26000,
    });
  });
  it.each([
    ['cash', 30000, 0, 30000],
    ['card', 30000, 5000, 25000],
    ['transfer', 0, 0, 0],
    ['unrecorded', 0, 2000, -2000],
  ])(
    'applies %s to both cash-flow sides without inventing historical methods',
    async (method, received, paid, net) => {
      const r = (await report('from=2020-02-29&to=2020-02-29&method=' + method).expect(200)).body;
      expect(r.financial).toMatchObject({
        received,
        paid,
        net,
        patientDebt: 85000,
        clinicDebt: 26000,
        unrecordedPaid: 2000,
      });
      expect(r.activity.completedVisits).toBe(3);
    },
  );
  it('uses Baghdad half-open timestamp boundaries and first visible completed visit rather than registration', async () => {
    expect(dayStart('2020-02-29').toISOString()).toBe('2020-02-28T21:00:00.000Z');
    expect(addDays('2020-02-29', 1)).toBe('2020-03-01');
    const all = (await report('from=2020-02-28&to=2020-02-29').expect(200)).body.activity;
    expect(all).toMatchObject({
      completedVisits: 5,
      uniquePatients: 3,
      newPatients: 2,
      returningPatients: 1,
      returnVisits: 3,
      waitingSamples: 3,
      missingWaitTimes: 2,
      averageWaitMinutes: 36.7,
    });
    const feb29 = (await report().expect(200)).body.activity;
    expect(feb29).toMatchObject({
      completedVisits: 3,
      uniquePatients: 3,
      newPatients: 1,
      returningPatients: 2,
      returnVisits: 2,
      waitingSamples: 1,
      missingWaitTimes: 2,
      averageWaitMinutes: 30,
    });
    expect(feb29.rows.some((r: any) => r.id === edge.id)).toBe(false);
    expect(feb29.rows.some((r: any) => r.id === next.id)).toBe(true);
    expect(new Date(patientNew.createdAt).getUTCFullYear()).toBeGreaterThan(2020);
    expect(feb29.rows.find((r: any) => r.id === newVisit.id).isFirstVisit).toBe(true);
  });
  it('filters restricted visit history consistently in overview, finance and reports', async () => {
    const r = (await report('from=2020-02-28&to=2020-02-29', doctor).expect(200)).body;
    expect(r.activity).toMatchObject({
      completedVisits: 4,
      uniquePatients: 3,
      newPatients: 2,
      returningPatients: 1,
      returnVisits: 2,
      waitingSamples: 2,
      averageWaitMinutes: 25,
    });
    expect(JSON.stringify(r)).not.toContain(restricted.id);
    const f = (
      await call('get', root + '/finance?from=2020-02-29&to=2020-02-29', undefined, doctor).expect(
        200,
      )
    ).body;
    expect(f.received).toBe(40000);
    expect(f.patientDebt).toBe(75000);
    expect(JSON.stringify(f)).not.toContain(restricted.id);
    const o = (
      await call('get', root + '/overview?from=2020-02-28&to=2020-02-29', undefined, doctor).expect(
        200,
      )
    ).body;
    expect(o.report.activity).toEqual(r.activity);
    expect(o.report.financial.received).toBe(r.financial.received);
  });
  it('returns missing timing as unavailable rather than zero and date filters change the result', async () => {
    const empty = (await report('from=2020-02-26&to=2020-02-26').expect(200)).body.activity;
    expect(empty).toMatchObject({
      completedVisits: 0,
      uniquePatients: 0,
      averageWaitMinutes: null,
      waitingSamples: 0,
    });
    const day = (await report('from=2020-02-28&to=2020-02-28').expect(200)).body.activity;
    expect(day).toMatchObject({
      completedVisits: 2,
      uniquePatients: 2,
      newPatients: 1,
      returningPatients: 1,
      averageWaitMinutes: 40,
    });
  });
  it('enforces branch/tenant, capability, platform-owner and export scope on the server', async () => {
    await report(undefined, secretary).expect(403);
    await report(undefined, other).expect(403);
    const b = await s.db.branch.create({
      data: { organizationId: org, name: 'Other report branch' },
    });
    await call(
      'get',
      `/api/organizations/${org}/clinic/${b.id}/reports?from=2020-02-29&to=2020-02-29`,
      undefined,
      doctor,
    ).expect(403);
    const f = (await report(undefined, finance).expect(200)).body;
    expect(f.activity).toBeNull();
    expect(f.financial.received).toBe(40000);
    await call(
      'get',
      root + '/reports/export.csv?from=2020-02-29&to=2020-02-29&kind=visits',
      undefined,
      finance,
    ).expect(403);
    const clinical = await staff('clinical', ['clinical.manage']);
    const r = (await report(undefined, clinical.cookie).expect(200)).body;
    expect(r.financial).toBeNull();
    await call(
      'get',
      root + '/reports/export.csv?from=2020-02-29&to=2020-02-29&kind=cashflow',
      undefined,
      clinical.cookie,
    ).expect(403);
    const admin = await s.db.user.create({
      data: {
        name: 'Synthetic platform',
        username: 'report-platform-' + randomUUID(),
        passwordHash: await hashPassword('testpass'),
        platformAdmin: true,
      },
    });
    const role = await s.db.role.findUniqueOrThrow({
      where: { organizationId_systemKey: { organizationId: org, systemKey: 'owner' } },
    });
    await s.db.membership.create({
      data: { organizationId: org, userId: admin.id, roleId: role.id, organizationWide: true },
    });
    await report(undefined, 'clinicos_session=' + (await s.newSession(admin.id))).expect(403);
  });
  it.each([
    'from=2020-03-01&to=2020-02-29',
    'from=2020-02-30&to=2020-03-01',
    'from=2020-01-01&to=2022-01-01',
    'from=2020-02-29&to=2020-02-29&method=bitcoin',
  ])('rejects invalid dates or filters: %s', async (q) => {
    await report(q).expect(400);
  });
  it('CSV uses the same full filtered rows and neutralizes patient/expense formulas', async () => {
    const base = 'from=2020-02-29&to=2020-02-29&method=cash',
      r = (await report(base).expect(200)).body;
    const out = await call('get', root + '/reports/export.csv?' + base + '&kind=cashflow').expect(
      200,
    );
    expect(out.headers['content-type']).toContain('text/csv');
    expect(out.text).toContain("'=HYPERLINK");
    expect(out.text).not.toContain('بطاقة');
    expect(out.text.split('\r\n').filter(Boolean)).toHaveLength(r.financial.rows.length + 1);
    const all = await call(
      'get',
      root + '/reports/export.csv?from=2020-02-29&to=2020-02-29&kind=cashflow',
    ).expect(200);
    expect(all.text).toContain("'@SUM(1,1)");
    const clinical = await call(
      'get',
      root + '/reports/export.csv?from=2020-02-28&to=2020-02-29&kind=visits',
      undefined,
      doctor,
    ).expect(200);
    expect(clinical.text).not.toContain(restricted.id);
    expect(clinical.text).not.toContain('محتوى نفسي');
    const json = (
      await call('get', root + '/reports/export.csv?' + base + '&kind=cashflow&format=json').expect(
        200,
      )
    ).body;
    expect(json.csv).toBe(out.text);
    expect(json.filename).toContain('2020-02-29');
  });
  it.each(['=1+1', ' +SUM(1,1)', '\t@SUM(1,1)', '\ufeff=1', '\r-1+1', '\u200b=1'])(
    'protects the CSV formula cell %j while retaining quote boundaries',
    (value) => {
      expect(csvCell(value)).toBe('"\'' + value.replaceAll('"', '""') + '"');
      expect(csvCell(-25000)).toBe('"-25000"');
      expect(csvCell('a,"b"\nnext')).toBe('"a,""b""\nnext"');
    },
  );
  it('records optional expense payment methods and prevents a retry from changing method', async () => {
    const body = { requestKey: randomUUID(), amount: 1, paidOn: '2020-03-01', method: 'transfer' };
    const first = (
      await call('post', root + '/expenses/' + expense.id + '/payments', body).expect(201)
    ).body;
    expect(first.method).toBe('transfer');
    expect(
      (await call('post', root + '/expenses/' + expense.id + '/payments', body).expect(201)).body
        .id,
    ).toBe(first.id);
    await call('post', root + '/expenses/' + expense.id + '/payments', {
      ...body,
      method: 'cash',
    }).expect(409);
  });
});
describe('actual result events and per-user in-app notifications', () => {
  it('only emits result notifications for a persisted result and never duplicates an idempotent result', async () => {
    const row = await requestOrder(await makeOrder());
    const before = (await notifications().expect(200)).body;
    expect(before.rows.filter((r: any) => r.orderId === row.id).map((r: any) => r.kind)).toEqual([
      'manual_dispatch',
    ]);
    await s.db.clinicalOrderEvent.create({
      data: {
        organizationId: org,
        branchId: branch,
        patientId: next.patientId,
        visitId: next.id,
        orderId: row.id,
        action: 'result.received',
        before: {},
        after: { result: { id: randomUUID() } },
        actorId: (
          await s.db.membership.findFirstOrThrow({
            where: { organizationId: org, role: { systemKey: 'owner' } },
          })
        ).userId,
        actorName: 'Synthetic',
        requestKey: randomUUID(),
        requestHash: 'synthetic',
      },
    });
    expect(
      (await notifications().expect(200)).body.rows.filter(
        (r: any) => r.orderId === row.id && r.kind === 'clinical_result',
      ),
    ).toHaveLength(0);
    const input = await result(row);
    await call(
      'post',
      root + '/visits/' + next.id + '/orders/' + row.id + '/results',
      input,
    ).expect(201);
    const first = (await notifications().expect(200)).body,
      again = (await notifications().expect(200)).body;
    expect(first).toEqual(again);
    const resultRows = first.rows.filter(
      (r: any) => r.orderId === row.id && r.kind === 'clinical_result',
    );
    expect(resultRows).toHaveLength(1);
    expect(resultRows[0].resultId).toBeTruthy();
    expect(JSON.stringify(first)).not.toContain('نتيجة سرية فعلية');
  });
  it('keeps read/archive state private to each user across repeated reads and unarchiving', async () => {
    const row = await requestOrder(await makeOrder());
    const event = (await notifications(secretary).expect(200)).body.rows.find(
      (r: any) => r.orderId === row.id,
    );
    expect(event.kind).toBe('manual_dispatch');
    await call(
      'patch',
      root + '/notifications/' + event.id,
      { read: true, archived: true },
      secretary,
    ).expect(200);
    const a = (await notifications(secretary, 'status=archived').expect(200)).body.rows.find(
      (r: any) => r.id === event.id,
    );
    expect(a.readAt).toBeTruthy();
    expect(a.archivedAt).toBeTruthy();
    const b = (await notifications(second).expect(200)).body.rows.find(
      (r: any) => r.id === event.id,
    );
    expect(b.readAt).toBeNull();
    expect(b.archivedAt).toBeNull();
    expect(
      (await notifications(secretary, 'status=active').expect(200)).body.rows.some(
        (r: any) => r.id === event.id,
      ),
    ).toBe(false);
    await call('patch', root + '/notifications/' + event.id, { archived: false }, secretary).expect(
      200,
    );
    const restored = (await notifications(secretary).expect(200)).body.rows.find(
      (r: any) => r.id === event.id,
    );
    expect(restored.readAt).toBe(a.readAt);
    expect(restored.archivedAt).toBeNull();
    await call(
      'patch',
      root + '/notifications/' + event.id,
      { read: true, userId: 'forged' },
      secretary,
    ).expect(400);
  });
  it('exposes only administrative ordinary-visit notifications to reception and denies clinical links/state', async () => {
    const row = await requestOrder(await makeOrder());
    await result(row);
    const ownerRows = (await notifications().expect(200)).body.rows,
      clinical = ownerRows.find((r: any) => r.orderId === row.id && r.kind === 'clinical_result'),
      admin = ownerRows.find((r: any) => r.orderId === row.id && r.kind === 'manual_dispatch');
    const rows = (await notifications(secretary).expect(200)).body.rows;
    expect(rows.every((r: any) => r.kind === 'manual_dispatch')).toBe(true);
    expect(JSON.stringify(rows)).not.toContain('عنوان فحص سري');
    expect(rows.some((r: any) => r.id === clinical.id)).toBe(false);
    await call('patch', root + '/notifications/' + clinical.id, { read: true }, secretary).expect(
      404,
    );
    await call(
      'get',
      root + '/visits/' + clinical.visitId + '/orders',
      undefined,
      secretary,
    ).expect(403);
    const projection = (
      await call(
        'get',
        root + '/visits/' + admin.visitId + '/orders-administration',
        undefined,
        secretary,
      ).expect(200)
    ).body;
    expect(JSON.stringify(projection)).not.toContain('نتيجة سرية');
  });
  it('hides restricted result notices, report rows, CSV and state after psychiatric permission is revoked', async () => {
    const row = await requestOrder(await makeOrder(restricted), restricted);
    await result(row, restricted);
    const rows = (await notifications().expect(200)).body.rows;
    const event = rows.find((r: any) => r.orderId === row.id && r.kind === 'clinical_result');
    expect(event).toBeTruthy();
    for (const cookie of [secretary, doctor, finance]) {
      const response = await notifications(cookie);
      if (cookie === finance) {
        expect(response.status).toBe(200);
        expect(response.body.rows.every((row: any) => row.kind === 'receivable')).toBe(true);
        expect(JSON.stringify(response.body)).not.toContain(restricted.id);
        await call('patch', root + '/notifications/' + event.id, { read: true }, cookie).expect(404);
        continue;
      }
      expect(response.status).toBe(200);
      expect(response.body.rows.some((r: any) => r.orderId === row.id)).toBe(false);
      await call('patch', root + '/notifications/' + event.id, { read: true }, cookie).expect(404);
    }
    await s.db.role.update({
      where: { id: doctorRole },
      data: { permissions: [...doctorPermissions, 'clinical.mental.read'] },
    });
    try {
      await call('patch', root + '/notifications/' + event.id, { read: true }, doctor).expect(200);
      expect(
        (await notifications(doctor).expect(200)).body.rows.some(
          (r: any) => r.id === event.id && r.readAt,
        ),
      ).toBe(true);
    } finally {
      await s.db.role.update({
        where: { id: doctorRole },
        data: { permissions: doctorPermissions },
      });
    }
    expect(
      (await notifications(doctor).expect(200)).body.rows.some((r: any) => r.id === event.id),
    ).toBe(false);
    await call('patch', root + '/notifications/' + event.id, { archived: true }, doctor).expect(
      404,
    );
    const ownerRole = await s.db.role.findUniqueOrThrow({
      where: { organizationId_systemKey: { organizationId: org, systemKey: 'owner' } },
    });
    await s.db.role.update({
      where: { id: ownerRole.id },
      data: { permissions: ownerRole.permissions.filter((p) => p !== 'clinical.mental.read') },
    });
    try {
      await call('post', `/api/organizations/${org}/export`, {}).expect(403);
    } finally {
      await s.db.role.update({
        where: { id: ownerRole.id },
        data: { permissions: ownerRole.permissions },
      });
    }
  });
  it('denies foreign tenant/branch access and rejects unknown personal-state keys', async () => {
    await notifications(other).expect(403);
    const b = await s.db.branch.create({
      data: { organizationId: org, name: 'Foreign notification branch' },
    });
    await call(
      'get',
      `/api/organizations/${org}/clinic/${b.id}/notifications`,
      undefined,
      secretary,
    ).expect(403);
    const event = (await notifications().expect(200)).body.rows[0];
    await call('patch', root + '/notifications/' + event.id, { archived: true }, other).expect(403);
    await call('patch', root + '/notifications/' + randomUUID(), { read: true }).expect(404);
    await call('patch', root + '/notifications/' + event.id, {}).expect(400);
  });
});
