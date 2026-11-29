import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
import { ClinicAlerts } from '../apps/api/src/clinic-alerts';
import { hashPassword } from '../apps/api/src/security';
import { requireTestDatabaseURL } from './test-database';
import { baghdadDay } from '../packages/config/src/clinic-time';
let app: INestApplication,
  db: ClinicService['db'],
  org: string,
  ownerId: string,
  owner: string,
  other: string;
const key = () => randomUUID(),
  call = (method: 'get' | 'post' | 'patch', path: string, body?: unknown, cookie = owner) =>
    request(app.getHttpServer())
      [method](path)
      .set('Cookie', cookie)
      .set('Origin', 'http://localhost:3000')
      .set('X-Clinicos-CSRF', '1')
      .send(body);
beforeAll(async () => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('DATABASE_URL', requireTestDatabaseURL());
  vi.stubEnv('APP_ORIGIN', 'http://localhost:3000');
  vi.stubEnv('COOKIE_SECURE', 'false');
  vi.stubEnv('DEV_DEMO_ACCESS', 'false');
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  const s = app.get(ClinicService);
  db = s.db;
  for (const name of ['owner', 'other']) {
    const cookie =
      'clinicos_session=' +
      (await s.register({
        name: 'Synthetic operations ' + name,
        username: 'ops-' + name + '-' + key(),
        password: 'testpass',
        organizationName: 'Synthetic ops ' + name,
        branchName: 'Main',
      }));
    if (name === 'owner') owner = cookie;
    else other = cookie;
  }
  const me = (await call('get', '/api/auth/me')).body;
  org = me.workspaces[0].id;
  ownerId = me.user.id;
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
async function space() {
  const b = await db.branch.create({
      data: { organizationId: org, name: 'Synthetic ops ' + key() },
    }),
    root = `/api/organizations/${org}/clinic/${b.id}`;
  const person = await db.patient.create({
    data: { organizationId: org, branchId: b.id, fileNumber: 1, name: 'مراجع صناعي فقط' },
  });
  let n = 0;
  async function visit(
    serviceName = 'خدمة صناعية',
    type = 'initial',
    status = 'completed',
    mental = false,
    doctorId = ownerId,
    day = '2021-01-02',
  ) {
    const q = await db.queueEntry.create({
      data: {
        organizationId: org,
        branchId: b.id,
        patientId: person.id,
        day,
        number: ++n,
        visitType: type,
        status: status === 'draft' ? 'in_progress' : status,
        arrivedAt: new Date(day + 'T06:00:00Z'),
        startedAt: new Date(day + 'T06:10:00Z'),
      },
    });
    return db.visit.create({
      data: {
        organizationId: org,
        branchId: b.id,
        patientId: person.id,
        queueId: q.id,
        doctorId,
        doctorName: doctorId === ownerId ? 'طبيب مالك صناعي' : 'طبيب آخر صناعي',
        serviceName,
        mentalHealth: mental,
        fee: 10000,
        createdAt: new Date(day + 'T06:10:00Z'),
        ...(status === 'completed'
          ? { completedAt: new Date(day + 'T06:30:00Z'), completedDay: day }
          : {}),
      },
    });
  }
  async function staff(roleKey: string) {
    const role = await db.role.findUniqueOrThrow({
        where: { organizationId_systemKey: { organizationId: org, systemKey: roleKey } },
      }),
      user = await db.user.create({
        data: {
          username: 'ops-staff-' + key(),
          name: 'موظف صناعي',
          passwordHash: await hashPassword('testpass'),
        },
      }),
      member = await db.membership.create({
        data: { organizationId: org, userId: user.id, roleId: role.id, organizationWide: false },
      });
    await db.membershipBranch.create({
      data: { organizationId: org, membershipId: member.id, branchId: b.id },
    });
    return {
      user,
      cookie: 'clinicos_session=' + (await app.get(ClinicService).newSession(user.id)),
    };
  }
  return { b, root, person, visit, staff };
}
it('filters doctor, service, actual visit kind and status without redefining first completed visit or payment dates', async () => {
  const x = await space(),
    clinician = await x.staff('doctor');
  const first = await x.visit('خدمة ألف', 'initial', 'completed', false, ownerId, '2021-01-01'),
    second = await x.visit('خدمة باء', 'follow_up'),
    third = await x.visit('=1+1', 'initial', 'completed', false, clinician.user.id);
  await x.visit('خدمة ألف', 'initial', 'draft');
  await x.visit('خدمة ألف', 'initial', 'cancelled');
  for (const v of [first, second, third])
    await db.clinicPayment.create({
      data: {
        organizationId: org,
        branchId: x.b.id,
        visitId: v.id,
        amount: 5000,
        receivedOn: '2021-01-02',
        method: 'cash',
        requestKey: key(),
      },
    });
  const report = async (query = '') =>
    (await call('get', x.root + '/reports?from=2021-01-02&to=2021-01-02' + query).expect(200)).body;
  const q =
    '&doctorId=' +
    ownerId +
    '&serviceName=' +
    encodeURIComponent('خدمة باء') +
    '&visitType=follow_up';
  const r = await report(q);
  const overview = (
    await call('get', x.root + '/overview?from=2021-01-02&to=2021-01-02' + q).expect(200)
  ).body;
  expect(overview.report.filters).toEqual(r.filters);
  expect(overview.report.activity).toEqual(r.activity);
  expect(overview.report.financial).toEqual(r.financial);
  expect(r.activity.rows.map((v: any) => v.id)).toEqual([second.id]);
  expect(r.activity.newPatients).toBe(0);
  expect(r.activity.returningPatients).toBe(1);
  expect(r.financial.received).toBe(5000);
  expect(r.financial.patientDebt).toBe(5000);
  expect((await report('&serviceName=' + encodeURIComponent('خدمة ألف'))).financial.received).toBe(
    5000,
  );
  expect((await report('&visitStatus=all')).activity).toMatchObject({
    totalVisits: 4,
    completedVisits: 2,
    draftVisits: 1,
    cancelledVisits: 1,
  });
  expect((await report('&visitStatus=draft')).activity).toMatchObject({
    totalVisits: 1,
    completedVisits: 0,
    uniquePatients: 0,
  });
  expect((await report('&visitStatus=cancelled')).activity.rows).toHaveLength(1);
  expect((await report('&doctorId=' + key())).financial.received).toBe(0);
  const csv = await call(
    'get',
    x.root + '/reports/export.csv?from=2021-01-02&to=2021-01-02&kind=visits' + q,
  ).expect(200);
  expect(csv.text).toContain(second.id);
  expect(csv.text).not.toContain(third.id);
  const formula = await call(
    'get',
    x.root +
      '/reports/export.csv?from=2021-01-02&to=2021-01-02&kind=visits&serviceName=' +
      encodeURIComponent('=1+1'),
  ).expect(200);
  expect(formula.text).toContain('"\'=1+1"');
  const options = (await call('get', x.root + '/reports/options').expect(200)).body;
  expect(options.doctors.some((d: any) => d.id === clinician.user.id)).toBe(true);
  expect(options.services).toContain('خدمة باء');
  await call('get', x.root + '/reports?from=2021-01-01&to=2021-01-02&visitType=invalid').expect(
    400,
  );
  await call('get', x.root + '/reports/options', undefined, other).expect(403);
});
it('exports follow-up and inventory reports with their own date meaning and psychiatric/capability isolation', async () => {
  const x = await space(),
    clinician = await x.staff('doctor'),
    secretary = await x.staff('receptionist'),
    ordinary = await x.visit(),
    privateVisit = await x.visit('خدمة مقيّدة', 'initial', 'completed', true);
  for (const v of [ordinary, privateVisit])
    await db.followUp.create({
      data: {
        organizationId: org,
        branchId: x.b.id,
        patientId: x.person.id,
        visitId: v.id,
        period: 'أسبوع',
        requestedDay: '2021-01-03',
      },
    });
  const item = await db.inventoryItem.create({
    data: {
      organizationId: org,
      branchId: x.b.id,
      name: '=SUM(1,1)',
      quantity: 8,
      unitCost: 500,
      lowThreshold: 10,
    },
  });
  for (const v of [ordinary, privateVisit])
    await db.visitMaterial.create({
      data: { branchId: x.b.id, visitId: v.id, itemId: item.id, quantity: 2, unitCost: 500 },
    });
  const follow = x.root + '/reports/operations?from=2021-01-03&to=2021-01-03&kind=followups';
  expect((await call('get', follow).expect(200)).body.rows).toHaveLength(2);
  expect(
    (await call('get', follow, undefined, clinician.cookie).expect(200)).body.rows,
  ).toHaveLength(1);
  const stock = x.root + '/reports/operations?from=2021-01-02&to=2021-01-02&kind=inventory';
  const own = (await call('get', stock).expect(200)).body,
    scoped = (await call('get', stock, undefined, clinician.cookie).expect(200)).body;
  expect(own.rows[0].slice(0, 3)).toEqual(['=SUM(1,1)', 8, 4]);
  expect(scoped.rows[0][2]).toBe(2);
  expect(JSON.stringify(scoped)).not.toContain(privateVisit.id);
  const csv = await call(
    'get',
    x.root + '/reports/export.csv?from=2021-01-02&to=2021-01-02&kind=inventory',
  ).expect(200);
  expect(csv.text).toContain('"\'=SUM(1,1)"');
  for (const path of [follow, stock])
    await call('get', path, undefined, secretary.cookie).expect(403);
});
it('creates one persistent waiting/debt alert per source, isolates each user and hides psychiatric debts from reception/ordinary doctors', async () => {
  const x = await space(),
    doctor = await x.staff('doctor'),
    secretary = await x.staff('receptionist'),
    visit = await x.visit(),
    mental = await x.visit('زيارة محمية', 'initial', 'completed', true),
    today = baghdadDay();
  const q = await db.queueEntry.create({
    data: {
      organizationId: org,
      branchId: x.b.id,
      patientId: x.person.id,
      day: today,
      number: 100,
      status: 'arrived',
      arrivedAt: new Date(Date.now() - 31 * 60000),
    },
  });
  const refresh = () => call('post', x.root + '/notifications/refresh-alerts', {}).expect(201),
    list = async (cookie = owner, status = 'active') =>
      (
        await call(
          'get',
          x.root + '/notifications?category=operations&status=' + status,
          undefined,
          cookie,
        ).expect(200)
      ).body;
  await refresh();
  const first = await list();
  expect(first.rows).toHaveLength(3);
  await refresh();
  expect((await list()).rows.map((r: any) => r.id).sort()).toEqual(
    first.rows.map((r: any) => r.id).sort(),
  );
  expect((await list(secretary.cookie)).rows.map((r: any) => r.kind)).toEqual(['waiting']);
  expect((await list(doctor.cookie)).rows).toHaveLength(2);
  const hidden = first.rows.find((r: any) => r.visitId === mental.id);
  await call('patch', x.root + '/notifications/' + hidden.id, { read: true }, doctor.cookie).expect(
    404,
  );
  const waiting = first.rows.find((r: any) => r.kind === 'waiting');
  await call('patch', x.root + '/notifications/' + waiting.id, {
    read: true,
    archived: true,
  }).expect(200);
  expect((await list(doctor.cookie)).rows.find((r: any) => r.id === waiting.id).readAt).toBeNull();
  expect((await list(owner, 'archived')).rows[0].id).toBe(waiting.id);
  await db.queueEntry.update({ where: { id: q.id }, data: { status: 'in_progress' } });
  await db.clinicPayment.create({
    data: {
      organizationId: org,
      branchId: x.b.id,
      visitId: visit.id,
      amount: 10000,
      receivedOn: today,
      method: 'cash',
      requestKey: key(),
    },
  });
  await refresh();
  expect((await list(doctor.cookie)).rows).toEqual([]);
  expect((await list()).rows).toHaveLength(1);
  const history = await list(owner, 'all');
  expect(history.rows).toHaveLength(3);
  expect(history.rows.find((r: any) => r.id === waiting.id).resolvedAt).toBeTruthy();
  await call('get', x.root + '/notifications', undefined, other).expect(403);
});
