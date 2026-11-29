import { requireTestDatabaseURL } from './test-database';
import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
import { addDays, baghdadDay } from '../packages/config/src/clinic-time';
let app: INestApplication, s: ClinicService, admin: string;
const today = baghdadDay();
const post = (path: string, cookie: string, body: unknown, method = 'post') =>
  (request(app.getHttpServer()) as any)
    [method]('/api/' + path)
    .set('Cookie', cookie)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1')
    .send(body);
const get = (path: string, cookie: string) =>
  request(app.getHttpServer())
    .get('/api/' + path)
    .set('Cookie', cookie);
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', requireTestDatabaseURL());
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('APP_ORIGIN', 'http://localhost:3000');
  vi.stubEnv('COOKIE_SECURE', 'false');
  vi.stubEnv('DEV_DEMO_ACCESS', 'false');
  app = await createApp();
  s = app.get(ClinicService);
  const u = await s.db.user.create({
    data: {
      name: 'Synthetic site operator',
      platformAdmin: true,
      passwordHash: await hashPassword('testpass'),
    },
  });
  admin = 'clinicos_session=' + (await s.newSession(u.id));
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
async function doctor() {
  const username = 'sites-' + randomUUID();
  const made = await post('platform/entities', admin, {
    system: 'ClinicOS',
    name: 'Synthetic clinic',
    governorate: 'بغداد',
    phone: '000',
    accountName: 'Synthetic doctor',
    username,
    password: 'testpass',
    period: {
      planName: 'Synthetic free',
      kind: 'free',
      startsOn: today,
      price: 0,
      requestKey: randomUUID(),
    },
  }).expect(201);
  const u = await s.db.user.findUniqueOrThrow({ where: { username } });
  return {
    org: made.body.id,
    id: u.id,
    username,
    cookie: 'clinicos_session=' + (await s.newSession(u.id)),
  };
}
it('a newly provisioned doctor has no active clinics, initializes the placeholder atomically, and retains comprehensive mode after login', async () => {
  const d = await doctor();
  const existing = await s.db.branch.findFirstOrThrow({ where: { organizationId: d.org } });
  expect(existing.clinicActive).toBe(false);
  const empty = (await get('clinic-sites', d.cookie).expect(200)).body.organizations[0];
  expect(empty.sites).toHaveLength(0);
  const first = await post('clinic-sites/' + d.org, d.cookie, {
    name: 'العيادة الشاملة',
    address: 'بغداد — المنصور',
    mode: 'comprehensive',
    version: 0,
  }).expect(201);
  expect(first.body.id).toBe(existing.id);
  await post('auth/login', '', {
    username: d.username,
    password: 'testpass',
    system: 'ClinicOS',
  }).expect(201);
  const loaded = (await get('clinic-sites', d.cookie)).body.organizations[0];
  expect(loaded.mode).toBe('comprehensive');
  expect(loaded.sites).toHaveLength(1);
  await post('clinic-sites/' + d.org, d.cookie, {
    name: 'تجاوز الفصل',
    address: 'موقع آخر',
    mode: 'separate',
    version: loaded.version,
  }).expect(409);
  await post('organizations/' + d.org + '/branches', d.cookie, { name: 'تجاوز' }).expect(403);
});
it('separate mode persists with one or two sites and waiting counts are scoped to today and arrived status', async () => {
  const d = await doctor();
  const one = await post('clinic-sites/' + d.org, d.cookie, {
    name: 'الموقع الأول',
    address: 'بغداد',
    mode: 'separate',
    version: 0,
  }).expect(201);
  expect((await get('clinic-sites', d.cookie)).body.organizations[0].mode).toBe('separate');
  const two = await post('clinic-sites/' + d.org, d.cookie, {
    name: 'الموقع الثاني',
    address: 'البصرة',
    mode: 'separate',
    version: 1,
  }).expect(201);
  const patient = await s.db.patient.create({
    data: {
      branchId: one.body.id,
      organizationId: d.org,
      fileNumber: 1,
      name: 'Synthetic waiting',
    },
  });
  await s.db.queueEntry.create({
    data: {
      branchId: one.body.id,
      organizationId: d.org,
      patientId: patient.id,
      day: today,
      number: 1,
      status: 'arrived',
    },
  });
  const rows = (await get('clinic-sites', d.cookie)).body.organizations[0].sites;
  expect(rows.find((r: any) => r.id === one.body.id).waiting).toBe(1);
  expect(rows.find((r: any) => r.id === two.body.id).waiting).toBe(0);
});
it('split rollback preserves mode, metadata and records; success keeps every historical foreign key and restricts staff to explicit sites', async () => {
  const d = await doctor(),
    first = await post('clinic-sites/' + d.org, d.cookie, {
      name: 'العيادة القديمة',
      address: 'عنوان قديم',
      mode: 'comprehensive',
      version: 0,
    }).expect(201),
    branch = first.body.id;
  const patient = await s.db.patient.create({
    data: { organizationId: d.org, branchId: branch, fileNumber: 1, name: 'Synthetic historic' },
  });
  const queue = await s.db.queueEntry.create({
    data: {
      organizationId: d.org,
      branchId: branch,
      patientId: patient.id,
      day: today,
      number: 1,
      status: 'completed',
    },
  });
  const visit = await s.db.visit.create({
    data: {
      organizationId: d.org,
      branchId: branch,
      patientId: patient.id,
      queueId: queue.id,
      doctorId: d.id,
      doctorName: 'Synthetic doctor',
      fee: 100,
      completedAt: new Date(),
      completedDay: today,
    },
  });
  const payment = await s.db.clinicPayment.create({
    data: {
      organizationId: d.org,
      branchId: branch,
      visitId: visit.id,
      amount: 50,
      receivedOn: today,
      method: 'نقداً',
      requestKey: randomUUID(),
    },
  });
  const attachment = await s.db.clinicalAttachment.create({
    data: {
      organizationId: d.org,
      branchId: branch,
      patientId: patient.id,
      filename: 'synthetic.txt',
      mime: 'text/plain',
      contentBase64: 'eA==',
      uploadedBy: d.id,
    },
  });
  const item = await s.db.inventoryItem.create({
    data: {
      organizationId: d.org,
      branchId: branch,
      name: 'Synthetic stock',
      quantity: 4,
      unitCost: 10,
    },
  });
  const staff = await s.db.user.create({
    data: { name: 'Synthetic secretary', passwordHash: await hashPassword('testpass') },
  });
  const role = await s.db.role.findFirstOrThrow({
    where: { organizationId: d.org, systemKey: 'receptionist' },
  });
  const member = await s.db.membership.create({
    data: { organizationId: d.org, userId: staff.id, roleId: role.id, organizationWide: true },
  });
  const staffCookie = 'clinicos_session=' + (await s.newSession(staff.id));
  const body = {
    keepBranchId: branch,
    keeper: { name: 'موقع حفظ السجلات', address: 'بغداد' },
    others: [{ name: 'موقع جديد', address: 'البصرة' }],
    version: 1,
    staff: [{ memberId: member.id, sites: [0] }],
  };
  await post('clinic-sites/' + d.org + '/split', staffCookie, body).expect(403);
  await post('clinic-sites/' + d.org + '/split', d.cookie, {
    ...body,
    others: [body.keeper],
  }).expect(409);
  expect((await s.db.organization.findUniqueOrThrow({ where: { id: d.org } })).clinicMode).toBe(
    'comprehensive',
  );
  expect((await s.db.branch.findUniqueOrThrow({ where: { id: branch } })).name).toBe(
    'العيادة القديمة',
  );
  expect(await s.db.branch.count({ where: { organizationId: d.org, clinicActive: true } })).toBe(1);
  const done = await post('clinic-sites/' + d.org + '/split', d.cookie, body).expect(201);
  expect(done.body.keeperId).toBe(branch);
  const newId = done.body.siteIds[1];
  expect((await s.db.patient.findUniqueOrThrow({ where: { id: patient.id } })).branchId).toBe(
    branch,
  );
  expect((await s.db.visit.findUniqueOrThrow({ where: { id: visit.id } })).patientId).toBe(
    patient.id,
  );
  expect((await s.db.clinicPayment.findUniqueOrThrow({ where: { id: payment.id } })).visitId).toBe(
    visit.id,
  );
  expect(
    (await s.db.clinicalAttachment.findUniqueOrThrow({ where: { id: attachment.id } })).patientId,
  ).toBe(patient.id);
  expect((await s.db.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })).branchId).toBe(
    branch,
  );
  const list = (await get('clinic-sites', staffCookie)).body.organizations[0];
  expect(list.sites.map((b: any) => b.id)).toEqual([branch]);
  await get(`organizations/${d.org}/clinic/${newId}/queue`, staffCookie).expect(403);
  await get(`organizations/${d.org}/clinic/${branch}/queue`, staffCookie).expect(200);
  await get(`organizations/${d.org}/clinic/${newId}/patients`, d.cookie).expect(200);
  expect(
    await s.db.auditLog.count({ where: { organizationId: d.org, action: 'clinic.sites.split' } }),
  ).toBe(1);
  await post(
    'clinic-sites/' + d.org + '/grants',
    d.cookie,
    { version: 2, grants: [{ memberId: member.id, branchIds: [newId] }] },
    'patch',
  ).expect(200);
  await get(`organizations/${d.org}/clinic/${branch}/queue`, staffCookie).expect(403);
  await get(`organizations/${d.org}/clinic/${newId}/queue`, staffCookie).expect(200);
  await post('clinic-sites/' + d.org, d.cookie, {
    name: 'نسخة قديمة',
    address: 'بغداد',
    mode: 'separate',
    version: 1,
  }).expect(409);
});
it('rejects cross-tenant selection/grants and unauthenticated directory reads', async () => {
  const a = await doctor(),
    b = await doctor();
  await request(app.getHttpServer()).get('/api/clinic-sites').expect(401);
  await post('clinic-sites/' + a.org, b.cookie, {
    name: 'موقع مسروق',
    address: 'بغداد',
    mode: 'separate',
    version: 0,
  }).expect(403);
  await post('clinic-sites/' + a.org + '/split', admin, {}).expect(403);
});

it('represents a failed waiting-count read as unavailable rather than zero', async () => {
  const d = await doctor();
  await post('clinic-sites/' + d.org, d.cookie, {
    name: 'عيادة العد',
    address: 'بغداد',
    mode: 'separate',
    version: 0,
  }).expect(201);
  const spy = vi
    .spyOn(s.db.queueEntry, 'count')
    .mockRejectedValueOnce(new Error('Synthetic count failure'));
  try {
    const result = await get('clinic-sites', d.cookie).expect(200);
    expect(result.body.organizations[0].sites[0].waiting).toBeNull();
  } finally {
    spy.mockRestore();
  }
});

it('adding a separate site preserves old staff grants without implicitly granting the new site', async () => {
  const d = await doctor();
  const first = await post('clinic-sites/' + d.org, d.cookie, {
    name: 'موقع أول',
    address: 'بغداد',
    mode: 'separate',
    version: 0,
  }).expect(201);
  const user = await s.db.user.create({
      data: { name: 'Synthetic legacy staff', passwordHash: await hashPassword('testpass') },
    }),
    role = await s.db.role.findFirstOrThrow({
      where: { organizationId: d.org, systemKey: 'receptionist' },
    });
  await s.db.membership.create({
    data: { organizationId: d.org, userId: user.id, roleId: role.id, organizationWide: true },
  });
  const second = await post('clinic-sites/' + d.org, d.cookie, {
      name: 'موقع ثان',
      address: 'البصرة',
      mode: 'separate',
      version: 1,
    }).expect(201),
    cookie = 'clinicos_session=' + (await s.newSession(user.id));
  await get(`organizations/${d.org}/clinic/${first.body.id}/queue`, cookie).expect(200);
  await get(`organizations/${d.org}/clinic/${second.body.id}/queue`, cookie).expect(403);
});

it('scopes portfolio summaries, schedule, cash export and staff assignments by permission and clinic', async () => {
  const d = await doctor();
  const branchIds: string[] = [];
  for (const [index, name] of ['الناصرية', 'الشطرة', 'عيادة خاصة'].entries()) {
    const { body } = await post('clinic-sites/' + d.org, d.cookie, {
      name,
      address: name,
      mode: 'separate',
      version: index,
    }).expect(201);
    branchIds.push(body.id);
    const scope = { organizationId: d.org, branchId: body.id };
    const patient = await s.db.patient.create({
      data: { ...scope, fileNumber: 1, name: 'Synthetic ' + name },
    });
    const booking = await s.db.queueEntry.create({
      data: { ...scope, patientId: patient.id, day: today, number: 1, status: 'completed' },
    });
    await s.db.queueEntry.create({
      data: { ...scope, patientId: patient.id, day: today, number: 2, status: 'arrived' },
    });
    const visit = await s.db.visit.create({
      data: {
        ...scope,
        patientId: patient.id,
        queueId: booking.id,
        doctorId: d.id,
        doctorName: 'Synthetic',
        completedAt: new Date(),
        completedDay: today,
        fee: 1000,
      },
    });
    await s.db.clinicPayment.create({
      data: {
        ...scope,
        visitId: visit.id,
        amount: 500 + index,
        method: 'cash',
        receivedOn: today,
        requestKey: randomUUID(),
      },
    });
    const expense = await s.db.clinicExpense.create({
      data: {
        ...scope,
        category: 'other',
        description: 'Synthetic expense',
        amount: 100,
        dueOn: today,
        requestKey: randomUUID(),
      },
    });
    await s.db.expensePayment.create({
      data: {
        ...scope,
        expenseId: expense.id,
        amount: 75,
        paidOn: today,
        requestKey: randomUUID(),
      },
    });
  }

  const receptionist = await s.db.role.findFirstOrThrow({
    where: { organizationId: d.org, systemKey: 'receptionist' },
  });
  const finance = await s.db.role.create({
    data: { organizationId: d.org, name: 'Synthetic accountant', permissions: ['finance.manage'] },
  });
  const ownerRole = await s.db.role.findFirstOrThrow({
    where: { organizationId: d.org, systemKey: 'owner' },
  });
  async function staff(roleId: string, name: string) {
    const user = await s.db.user.create({
      data: { name, passwordHash: await hashPassword('testpass') },
    });
    const member = await s.db.membership.create({
      data: { organizationId: d.org, roleId, userId: user.id },
    });
    return { member, cookie: 'clinicos_session=' + (await s.newSession(user.id)) };
  }
  const secretary = await staff(receptionist.id, 'Synthetic branch secretary');
  const accountant = await staff(receptionist.id, 'Synthetic clinic accountant');
  const grants = 'clinic-sites/' + d.org + '/grants';
  const assignments = [
    { memberId: secretary.member.id, branchIds: branchIds.slice(0, 1) },
    { memberId: accountant.member.id, roleId: finance.id, branchIds: branchIds.slice(0, 2) },
  ];
  await post(grants, secretary.cookie, { version: 3, grants: assignments }, 'patch').expect(403);
  await post(
    grants,
    d.cookie,
    {
      version: 3,
      grants: [{ ...assignments[1], roleId: ownerRole.id }],
    },
    'patch',
  ).expect(403);
  await post(grants, d.cookie, { version: 3, grants: assignments }, 'patch').expect(200);

  const dashboard = 'clinic-sites/dashboard?section=';
  const period = `&from=${today}&to=${today}`;
  const [first, second, hidden] = branchIds;
  const { body: sites } = await get(dashboard + 'sites', secretary.cookie).expect(200);
  expect(sites.today).toMatchObject([{ id: first, waiting: 1, bookings: 2, completed: 1 }]);
  const { body: schedule } = await get(dashboard + 'schedule', secretary.cookie).expect(200);
  expect(schedule.schedules).toMatchObject([{ id: first, waiting: 1, current: null, next: 2 }]);
  expect(schedule.schedules[0].rows).toHaveLength(2);
  await get(dashboard + 'schedule&branches=' + second, secretary.cookie).expect(403);
  await get(dashboard + 'accounts&branches=' + first, secretary.cookie).expect(403);
  await get(dashboard + 'reports&metric=bookings&branches=' + hidden, secretary.cookie).expect(403);
  await get(
    dashboard + 'reports&metric=net&format=csv&branches=' + hidden,
    accountant.cookie,
  ).expect(403);
  await get(dashboard + 'accounts&format=csv&branches=' + hidden, accountant.cookie).expect(403);
  await get(dashboard + 'schedule&branches=' + first, accountant.cookie).expect(403);

  const independent = await Promise.all(
    [first, second].map(
      async (id) =>
        (
          await get(
            `organizations/${d.org}/clinic/${id}/finance?${period.slice(1)}`,
            accountant.cookie,
          ).expect(200)
        ).body,
    ),
  );
  const { body: accounts } = await get(dashboard + 'accounts' + period, accountant.cookie).expect(
    200,
  );
  expect(accounts.accounts.map((row: { id: string }) => row.id)).toEqual([first, second]);
  for (const [i, summary] of independent.entries()) {
    const { received, paid, patientDebt, net } = summary;
    expect(accounts.accounts[i]).toMatchObject({ received, paid, patientDebt, net });
  }
  const yesterday = addDays(today, -1);
  const { body: priorAccounts } = await get(
    dashboard + `accounts&from=${yesterday}&to=${yesterday}`,
    accountant.cookie,
  ).expect(200);
  expect(priorAccounts.accounts).toMatchObject(
    independent.map(({ patientDebt }) => ({ received: 0, paid: 0, net: 0, patientDebt, rows: [] })),
  );

  const { text: csv } = await get(
    dashboard + 'accounts&format=csv&kind=expense_payment&branches=' + second + period,
    accountant.cookie,
  )
    .expect(200)
    .expect('Content-Type', /text\/csv/);
  expect(csv).toContain('الشطرة');
  expect(csv).toContain('دفع مصروف');
  expect(csv).not.toMatch(/الناصرية|عيادة خاصة|,قبض,/);
  const { body: comparison } = await get(
    dashboard + 'reports&metric=newPatients' + period,
    d.cookie,
  ).expect(200);
  expect(comparison.comparison.map((row: { value: number }) => row.value)).toEqual([1, 1, 1]);
  const { body: team } = await get(dashboard + 'team', d.cookie).expect(200);
  expect(team.team).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: secretary.member.id, branchIds: [first], active: true }),
      expect.objectContaining({
        id: accountant.member.id,
        branchIds: [first, second],
        roleId: finance.id,
      }),
    ]),
  );
  const { body: blockedTeam } = await get(dashboard + 'team', secretary.cookie).expect(200);
  expect(blockedTeam.team).toEqual([]);
});
