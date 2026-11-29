import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
import { baghdadDay, addDays } from '../packages/config/src/clinic-time';
let app: INestApplication, service: ClinicService;
let owner: string, secretary: string, other: string, platform: string, financeOnly: string;
let org: string,
  branch: string,
  otherOrg: string,
  otherBranch: string,
  secondBranch: string,
  ownerId: string,
  secretaryMemberId: string;
let root: string,
  profile: Record<string, unknown>,
  patients: { id: string; name: string }[] = [],
  queue: { id: string; number: number }[] = [],
  visitId: string,
  secondVisit: string,
  stockId: string,
  attachmentId: string;
const today = baghdadDay(),
  yesterday = addDays(today, -1),
  suffix = randomUUID();
const draft = {
  reason: 'Synthetic private reason',
  examination: 'Synthetic exam',
  diagnosis: 'PRIVATE_DIAGNOSIS_TEST',
  plan: 'Synthetic plan',
  prescription: 'Synthetic prescription',
  followUpPeriod: 'بعد أسبوعين',
  followUpDay: addDays(today, 14),
  materials: [] as { itemId: string; quantity: number }[],
};
const cookieOf = (r: request.Response) =>
  (r.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
const get = (path: string, cookie = owner) =>
  request(app.getHttpServer()).get(path).set('Cookie', cookie);
const post = (path: string, body: unknown, cookie = owner) =>
  request(app.getHttpServer())
    .post(path)
    .set('Cookie', cookie)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1')
    .send(body);
const patch = (path: string, body: unknown, cookie = owner) =>
  request(app.getHttpServer())
    .patch(path)
    .set('Cookie', cookie)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1')
    .send(body);
beforeAll(async () => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Isolated TEST_DATABASE_URL required');
  for (const [k, v] of Object.entries({
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NODE_ENV: 'test',
    APP_ORIGIN: 'http://localhost:3000',
    COOKIE_SECURE: 'false',
    DEV_DEMO_ACCESS: 'false',
  }))
    vi.stubEnv(k, v);
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  service = app.get(ClinicService);
  for (const name of ['owner', 'other']) {
    const session = await service.register({
      name: 'Synthetic clinic ' + name,
      username: `${name}-${suffix}`,
      password: 'testpass',
      organizationName: 'Synthetic ' + name,
      branchName: 'Main',
    });
    if (name === 'owner') owner = `clinicos_session=${session}`;
    else other = `clinicos_session=${session}`;
  }
  const me = (await get('/api/auth/me')).body;
  ownerId = me.user.id;
  org = me.workspaces[0].id;
  branch = me.workspaces[0].branches[0].id;
  const them = (await get('/api/auth/me', other)).body;
  otherOrg = them.workspaces[0].id;
  otherBranch = them.workspaces[0].branches[0].id;
  root = `/api/organizations/${org}/clinic/${branch}`;
  secondBranch = (
    await post('/api/clinic-sites/' + org + '/split', {
      keepBranchId: branch,
      keeper: { name: 'Main', address: 'Synthetic first' },
      others: [{ name: 'Second clinic', address: 'Synthetic second' }],
      version: 0,
      staff: [],
    }).expect(201)
  ).body.siteIds[1];
  const role = await service.db.role.findUniqueOrThrow({
    where: { organizationId_systemKey: { organizationId: org, systemKey: 'receptionist' } },
  });
  const user = await service.db.user.create({
    data: {
      name: 'Synthetic secretary',
      username: `secretary-${suffix}`,
      passwordHash: await hashPassword('testpass'),
    },
  });
  const membership = await service.db.membership.create({
    data: { organizationId: org, userId: user.id, roleId: role.id, organizationWide: false },
  });
  secretaryMemberId = membership.id;
  await service.db.membershipBranch.create({
    data: { organizationId: org, membershipId: membership.id, branchId: branch },
  });
  secretary = `clinicos_session=${await service.newSession(user.id)}`;
  const admin = await service.db.user.create({
    data: {
      name: 'Synthetic platform',
      platformAdmin: true,
      passwordHash: await hashPassword('testpass'),
    },
  });
  platform = `clinicos_session=${await service.newSession(admin.id)}`;
  const account = await service.db.user.create({
    data: { name: 'Synthetic accountant', passwordHash: await hashPassword('testpass') },
  });
  const accountRole = await service.db.role.create({
    data: { organizationId: org, name: `Finance ${suffix}`, permissions: ['finance.manage'] },
  });
  await service.db.membership.create({
    data: {
      organizationId: org,
      userId: account.id,
      roleId: accountRole.id,
      organizationWide: true,
    },
  });
  financeOnly = `clinicos_session=${await service.newSession(account.id)}`;
  const old = (await get(`${root}/profile`).expect(200)).body;
  const { clinicName: _, branchName: __, branchId: ___, organizationId: ____, ...settings } = old;
  profile = {
    ...settings,
    workdays: [0, 1, 2, 3, 4, 5, 6],
    defaultFee: 10000,
    capacity: 100,
    doctorName: 'Synthetic doctor',
  };
  profile = (await patch(`${root}/profile`, profile).expect(200)).body;
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
describe.sequential('clinic guide operational workflows', () => {
  it('enforces clinic/branch membership, revocation and JSON/origin CSRF', async () => {
    await request(app.getHttpServer()).get(`${root}/patients`).expect(401);
    await get(`${root}/patients`, other).expect(403);
    await get(`${root}/patients`, platform).expect(403);
    await get(`/api/organizations/${org}/clinic/${secondBranch}/patients`, secretary).expect(403);
    await get(`/api/organizations/${otherOrg}/clinic/${branch}/patients`).expect(403);
    await request(app.getHttpServer())
      .post(`${root}/patients`)
      .set('Cookie', owner)
      .set('Origin', 'http://localhost:3000')
      .send({ name: 'CSRF test' })
      .expect(403);
    await request(app.getHttpServer())
      .post(`${root}/patients`)
      .set('Cookie', owner)
      .set('Origin', 'https://evil.example')
      .set('X-Clinicos-CSRF', '1')
      .send({ name: 'CSRF test' })
      .expect(403);
    await service.db.membership.update({
      where: { id: secretaryMemberId },
      data: { active: false },
    });
    await get(`${root}/patients`, secretary).expect(403);
    await service.db.membership.update({
      where: { id: secretaryMemberId },
      data: { active: true },
    });
  });
  it('registers shared family phone numbers, warns of duplicates and generates unique file numbers', async () => {
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        post(
          `${root}/patients`,
          {
            name: `Synthetic patient ${i + 1}`,
            phone: i < 2 ? '07000000000' : `070000000${i}`,
            birthDate: '2000-01-01',
          },
          secretary,
        ).expect(201),
      ),
    );
    patients = responses.map((r) => r.body);
    expect(new Set(responses.map((r) => r.body.fileNumber)).size).toBe(10);
    expect(responses.slice(0, 2).some((r) => r.body.possibleDuplicates.length > 0)).toBe(true);
    await post(
      `${root}/patients`,
      { name: 'Injection', allergies: 'secret clinical data' },
      secretary,
    ).expect(400);
    await get(`${root}/patients?q=Synthetic`, secretary).expect(200);
  });
  it('allocates concurrent daily numbers, records real walk-in arrivals, and isolates related IDs', async () => {
    const responses = await Promise.all(
      patients.map((p) =>
        post(`${root}/queue`, { patientId: p.id, day: today }, secretary).expect(201),
      ),
    );
    queue = responses.map((r) => r.body).sort((a, b) => a.number - b.number);
    expect(queue.map((q) => q.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const seventh = (await get(`${root}/queue`, secretary)).body.rows.find(
      (q: { number: number }) => q.number === 7,
    );
    const retry = await post(
      `${root}/queue`,
      { patientId: seventh.patientId, day: today },
      secretary,
    ).expect(201);
    expect(retry.body.id).toBe(seventh.id);
    const foreign = (
      await post(
        `/api/organizations/${otherOrg}/clinic/${otherBranch}/patients`,
        { name: 'Foreign synthetic patient' },
        other,
      ).expect(201)
    ).body;
    await post(`${root}/queue`, { patientId: foreign.id, day: today }).expect(404);
    await patch(`${root}/patients/${foreign.id}`, { name: 'Invalid edit' }).expect(404);
    const differentDay = addDays(today, 1);
    await post(
      `${root}/queue`,
      { patientId: patients[0].id, day: differentDay, walkIn: true },
      secretary,
    ).expect(400);
    await patch(`${root}/queue/${queue[7].id}`, { status: 'arrived' }, secretary).expect(200);
    const row = (await get(`${root}/queue`, secretary)).body.rows.find(
      (q: { number: number }) => q.number === 8,
    );
    expect(row.arrivedAt).toBeTruthy();
    expect(row.status).toBe('arrived');
  });
  it('denies the secretary medical, attachment, settings and financial reads and writes', async () => {
    for (const resource of [
      'visits',
      'materials',
      'profile',
      'overview',
      'finance?from=' + today + '&to=' + today,
    ])
      await get(`${root}/${resource}`, secretary).expect(403);
    await post(`${root}/queue/${queue[7].id}/start`, {}, secretary).expect(403);
    await patch(
      `${root}/patients/${patients[0].id}/health`,
      { allergyStatus: 'none', allergies: '', chronicConditions: '', currentMedications: '' },
      secretary,
    ).expect(403);
    await post(`${root}/inventory`, {}, secretary).expect(403);
    await post(`${root}/expenses`, {}, secretary).expect(403);
    await get(`${root}/patients`, financeOnly).expect(403);
  });
  it('starts the selected patient, saves versioned drafts and keeps the medical profile private', async () => {
    visitId = (await post(`${root}/queue/${queue[7].id}/start`, {}).expect(201)).body.id;
    const v = (await get(`${root}/visits/${visitId}`).expect(200)).body;
    expect(v.health.allergyStatus).toBe('unknown');
    await patch(`${root}/patients/${v.patientId}/health`, {
      allergyStatus: 'none',
      allergies: '',
      chronicConditions: 'PRIVATE_CHRONIC_TEST',
      currentMedications: 'PRIVATE_MEDICATION_TEST',
    }).expect(200);
    const safe = (await get(`${root}/patients/${v.patientId}`, secretary).expect(200)).body;
    expect(safe).not.toHaveProperty('allergyStatus');
    expect(safe).not.toHaveProperty('visits');
    expect(safe).not.toHaveProperty('attachments');
    expect(JSON.stringify(safe)).not.toContain('PRIVATE_');
    const stock = await post(`${root}/inventory`, {
      requestKey: randomUUID(),
      name: 'Synthetic gloves',
      quantity: 10,
      unitCost: 100,
      lowThreshold: 2,
      expiresOn: addDays(today, 60),
      paid: 1000,
    }).expect(201);
    stockId = stock.body.id;
    const save = await patch(`${root}/visits/${visitId}`, {
      ...draft,
      version: 0,
      materials: [{ itemId: stockId, quantity: 3 }],
    }).expect(200);
    expect(save.body.version).toBe(1);
    await patch(`${root}/visits/${visitId}`, { ...draft, version: 0 }).expect(409);
    expect((await get(`${root}/visits/${visitId}`)).body.diagnosis).toBe('PRIVATE_DIAGNOSIS_TEST');
    await post(`${root}/visits/${visitId}/complete`, { version: 0 }).expect(409);
  });
  it('gives late number 7 priority over 9, and completes/consumes exactly once under retries', async () => {
    await patch(`${root}/queue/${queue[8].id}`, { status: 'arrived' }, secretary).expect(200);
    await post(`${root}/call-next`, {}).expect(409);
    await patch(`${root}/queue/${queue[6].id}`, { status: 'arrived' }, secretary).expect(200);
    expect((await get(`${root}/queue`)).body.next.number).toBe(7);
    const results = await Promise.all([
      post(`${root}/visits/${visitId}/complete`, { version: 1 }),
      post(`${root}/visits/${visitId}/complete`, { version: 1 }),
    ]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(
      (await service.db.inventoryItem.findUniqueOrThrow({ where: { id: stockId } })).quantity,
    ).toBe(7);
    expect(await service.db.followUp.count({ where: { visitId } })).toBe(1);
    expect(
      (await service.db.queueEntry.findUniqueOrThrow({ where: { id: queue[7].id } })).status,
    ).toBe('completed');
    const next = await post(`${root}/call-next`, {}).expect(201);
    secondVisit = next.body.id;
    expect((await get(`${root}/queue`)).body.current.number).toBe(7);
  });
  it('rolls back completion fully for insufficient stock and preserves the draft for correction', async () => {
    await patch(`${root}/visits/${secondVisit}`, {
      ...draft,
      version: 0,
      materials: [{ itemId: stockId, quantity: 100 }],
    }).expect(200);
    await post(`${root}/visits/${secondVisit}/complete`, { version: 1 }).expect(409);
    expect(
      (await service.db.visit.findUniqueOrThrow({ where: { id: secondVisit } })).completedAt,
    ).toBeNull();
    expect(
      (await service.db.inventoryItem.findUniqueOrThrow({ where: { id: stockId } })).quantity,
    ).toBe(7);
    expect((await get(`${root}/queue`)).body.current.number).toBe(7);
    await patch(`${root}/visits/${secondVisit}`, {
      ...draft,
      version: 1,
      materials: [{ itemId: stockId, quantity: 1 }],
    }).expect(200);
    await post(`${root}/visits/${secondVisit}/complete`, { version: 2 }).expect(201);
    expect(
      (await service.db.inventoryItem.findUniqueOrThrow({ where: { id: stockId } })).quantity,
    ).toBe(6);
  });
  it('preserves completed originals and adds physician/time-stamped corrections', async () => {
    await patch(`${root}/visits/${visitId}`, {
      ...draft,
      version: 2,
      diagnosis: 'Overwrite',
    }).expect(409);
    const correction = (
      await post(`${root}/visits/${visitId}/corrections`, {
        text: 'Synthetic documented correction',
      }).expect(201)
    ).body;
    expect(correction.doctorId).toBe(ownerId);
    expect(correction.doctorName).toContain('Synthetic');
    expect(correction.createdAt).toBeTruthy();
    await expect(
      service.db.visit.update({ where: { id: visitId }, data: { diagnosis: 'Tamper' } }),
    ).rejects.toThrow();
    expect((await get(`${root}/visits/${visitId}`)).body.diagnosis).toBe(draft.diagnosis);
    const material = await service.db.visitMaterial.findFirstOrThrow({ where: { visitId } });
    await expect(
      service.db.visitMaterial.update({ where: { id: material.id }, data: { quantity: 4 } }),
    ).rejects.toThrow();
  });
  it('stores/downloads attachments privately and sends only scheduling information in follow-ups', async () => {
    const patient = (await get(`${root}/visits/${visitId}`)).body.patient;
    attachmentId = (
      await post(`${root}/patients/${patient.id}/attachments`, {
        filename: 'Synthetic.pdf',
        mime: 'application/pdf',
        contentBase64: Buffer.from('%PDF-1.4\n%%EOF').toString('base64'),
      }).expect(201)
    ).body.id;
    await get(`${root}/attachments/${attachmentId}`, secretary).expect(403);
    await get(`${root}/attachments/${attachmentId}`, other).expect(403);
    const download = await get(`${root}/attachments/${attachmentId}?format=json`).expect(200);
    expect(Buffer.from(download.body.downloadBase64, 'base64').toString()).toContain('%PDF');
    const followUps = (await get(`${root}/follow-ups`, secretary).expect(200)).body;
    expect(followUps.length).toBe(2);
    expect(JSON.stringify(followUps)).not.toContain('PRIVATE_');
    expect(followUps[0]).not.toHaveProperty('visit');
    const selected = followUps[0];
    const booking = {
      patientId: selected.patientId,
      day: addDays(today, 14),
      followUpId: selected.id,
    };
    const first = (await post(`${root}/queue`, booking, secretary).expect(201)).body;
    expect((await post(`${root}/queue`, booking, secretary)).body.id).toBe(first.id);
    expect((await get(`${root}/follow-ups`, secretary)).body).toHaveLength(1);
  });
  it('accounts for partial payments on two receipt days and prevents duplicate/over payments', async () => {
    const payment = {
      requestKey: randomUUID(),
      amount: 4000,
      receivedOn: yesterday,
      method: 'cash',
    };
    const first = await post(`${root}/visits/${visitId}/payments`, payment).expect(201);
    expect((await post(`${root}/visits/${visitId}/payments`, payment).expect(201)).body.id).toBe(
      first.body.id,
    );
    await post(`${root}/visits/${visitId}/payments`, { ...payment, amount: 4500 }).expect(409);
    await post(`${root}/visits/${visitId}/payments`, {
      ...payment,
      requestKey: randomUUID(),
      amount: 6000,
      receivedOn: today,
    }).expect(201);
    await post(`${root}/visits/${visitId}/payments`, {
      ...payment,
      requestKey: randomUUID(),
      amount: 1,
    }).expect(409);
    const earlier = (await get(`${root}/finance?from=${yesterday}&to=${yesterday}`)).body;
    expect(earlier.received).toBe(4000);
    const current = (await get(`${root}/finance?from=${today}&to=${today}`, financeOnly)).body;
    expect(current.received).toBe(6000);
    expect(current.paid).toBe(1000);
    expect(current.net).toBe(5000);
    expect(current.patientDebt).toBe(10000);
    expect(JSON.stringify(current)).not.toContain('PRIVATE_');
    await expect(
      service.db.clinicPayment.update({ where: { id: first.body.id }, data: { amount: 5000 } }),
    ).rejects.toThrow();
  });
  it('records salary expense once and pays it without a second expense or double cash debit', async () => {
    const expense = {
      requestKey: randomUUID(),
      category: 'salary',
      description: 'Synthetic salary',
      amount: 100000,
      dueOn: today,
      employeeId: ownerId,
      month: today.slice(0, 7),
    };
    const row = (await post(`${root}/expenses`, expense).expect(201)).body;
    expect((await post(`${root}/expenses`, expense).expect(201)).body.id).toBe(row.id);
    await post(`${root}/expenses`, { ...expense, requestKey: randomUUID() }).expect(409);
    const pay = { requestKey: randomUUID(), amount: 50000, paidOn: today };
    const first = (await post(`${root}/expenses/${row.id}/payments`, pay).expect(201)).body;
    expect((await post(`${root}/expenses/${row.id}/payments`, pay).expect(201)).body.id).toBe(
      first.id,
    );
    expect(
      await service.db.clinicExpense.count({ where: { branchId: branch, category: 'salary' } }),
    ).toBe(1);
    const totals = (await get(`${root}/finance?from=${today}&to=${today}`)).body;
    expect(totals.paid).toBe(51000);
    expect(totals.net).toBe(-45000);
    expect(totals.clinicDebt).toBe(50000);
    expect(totals.visits.find((v: { id: string }) => v.id === visitId).materials[0].unitCost).toBe(
      100,
    );
  });
  it('keeps all-time completed visit counts stable when reviewing an earlier date', async () => {
    const patient = (await get(`${root}/visits/${visitId}`)).body.patient;
    for (let i = 0; i < 11; i++) {
      const day = i < 2 ? yesterday : addDays(today, -10 - i);
      const q = await service.db.queueEntry.create({
        data: {
          organizationId: org,
          branchId: branch,
          patientId: patient.id,
          day,
          number: i + 1,
          status: 'completed',
        },
      });
      await service.db.visit.create({
        data: {
          organizationId: org,
          branchId: branch,
          patientId: patient.id,
          queueId: q.id,
          doctorId: ownerId,
          doctorName: 'Synthetic historical doctor',
          reason: 'Synthetic historical visit',
          completedAt: new Date(`${day}T12:00:00+03:00`),
          completedDay: day,
        },
      });
    }
    const rows = (
      await get(`${root}/patients?day=${yesterday}&q=${encodeURIComponent(patient.name)}`)
    ).body;
    expect(rows.find((p: { id: string }) => p.id === patient.id).totalVisits).toBe(12);
    expect(
      (await get(`${root}/patients/${patient.id}`)).body.visits.filter(
        (v: { completedDay: string }) => v.completedDay === yesterday,
      ),
    ).toHaveLength(2);
    const q = (
      await post(`${root}/queue`, { patientId: patient.id, day: today, walkIn: true }).expect(201)
    ).body;
    const v = (await post(`${root}/queue/${q.id}/start`, {}).expect(201)).body;
    await patch(`${root}/visits/${v.id}`, {
      ...draft,
      followUpPeriod: '',
      followUpDay: null,
      version: 0,
    }).expect(200);
    await post(`${root}/visits/${v.id}/complete`, { version: 1 }).expect(201);
    const updated = (await get(`${root}/patients?day=${yesterday}`)).body;
    expect(updated.find((p: { id: string }) => p.id === patient.id).totalVisits).toBe(13);
  });
  it('snapshots prices, respects holidays and capacity, and never reuses cancelled numbers', async () => {
    const { branchId: _, organizationId: __, ...settings } = profile;
    const changed = (
      await patch(`${root}/profile`, {
        ...settings,
        defaultFee: 25000,
        holidays: [addDays(today, 3)],
      }).expect(200)
    ).body;
    expect((await get(`${root}/visits/${visitId}`)).body.fee).toBe(10000);
    await post(
      `${root}/queue`,
      { patientId: patients[1].id, day: addDays(today, 3) },
      secretary,
    ).expect(409);
    await patch(`${root}/queue/${queue[0].id}`, { status: 'cancelled' }, secretary).expect(200);
    const patient = (
      await post(`${root}/patients`, { name: 'Synthetic capacity patient' }, secretary)
    ).body;
    const existing = (await get(`${root}/queue`)).body.rows.filter(
      (q: { status: string }) => !['cancelled', 'no_show'].includes(q.status),
    ).length;
    const { branchId: ___, organizationId: ____, ...nextSettings } = changed;
    await patch(`${root}/profile`, { ...nextSettings, capacity: existing + 1 }).expect(200);
    const another = (
      await post(`${root}/patients`, { name: 'Synthetic competing capacity patient' }, secretary)
    ).body;
    const results = await Promise.all([
      post(`${root}/queue`, { patientId: patient.id, day: today }, secretary),
      post(`${root}/queue`, { patientId: another.id, day: today }, secretary),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 201)!.body.number).toBeGreaterThan(10);
    const overview = (await get(`${root}/overview?days=7`)).body;
    expect(overview.allPatients).toBe(12);
    expect(overview.performance).toHaveLength(7);
    expect(overview.receivedToday).toBe(6000);
    expect(overview.nextAvailable).toBe(addDays(today, 1));
    const oneDay = (await get(`${root}/overview?days=1`)).body;
    expect(oneDay.receivedMonth).toBe(yesterday.slice(0, 7) === today.slice(0, 7) ? 10000 : 6000);
    expect(oneDay.performance).toHaveLength(1);
  });
  it('rejects expired consumables atomically and snapshots the changed service price for new visits', async () => {
    await patch(`${root}/queue/${queue[1].id}`, { status: 'arrived' }, secretary).expect(200);
    const visit = (await post(`${root}/queue/${queue[1].id}/start`, {}).expect(201)).body;
    expect(visit.fee).toBe(25000);
    const expired = await service.db.inventoryItem.create({
      data: {
        organizationId: org,
        branchId: branch,
        name: 'Synthetic expired stock',
        quantity: 2,
        unitCost: 100,
        expiresOn: yesterday,
      },
    });
    await patch(`${root}/visits/${visit.id}`, {
      ...draft,
      version: 0,
      materials: [{ itemId: expired.id, quantity: 1 }],
    }).expect(200);
    await post(`${root}/visits/${visit.id}/complete`, { version: 1 }).expect(409);
    expect(
      (await service.db.inventoryItem.findUniqueOrThrow({ where: { id: expired.id } })).quantity,
    ).toBe(2);
    await patch(`${root}/visits/${visit.id}`, { ...draft, version: 1, materials: [] }).expect(200);
    await post(`${root}/visits/${visit.id}/complete`, { version: 2 }).expect(201);
    await patch(`${root}/queue/${queue[2].id}`, { status: 'no_show' }, secretary).expect(200);
    await patch(`${root}/queue/${queue[3].id}`, { status: 'completed' }, secretary).expect(400);
    const q = (await get(`${root}/queue`)).body;
    expect(q.rows.find((r: { id: string }) => r.id === queue[2].id).status).toBe('no_show');
    expect(q.rows.find((r: { id: string }) => r.id === queue[0].id).status).toBe('cancelled');
    await get(`${root}/patients?q=999999999999999999999`).expect(200);
  });
  it('paginates financial records while calculating debts from every page', async () => {
    const before = (await get(`${root}/finance?from=${today}&to=${today}`)).body;
    await service.db.clinicExpense.createMany({
      data: Array.from({ length: 51 }, (_, i) => ({
        organizationId: org,
        branchId: branch,
        description: `Synthetic pagination expense ${i}`,
        category: 'other',
        amount: 1,
        dueOn: today,
        requestKey: randomUUID(),
      })),
    });
    const first = (
      await get(`${root}/finance?from=${today}&to=${today}&page=1&ledger=expenses`).expect(200)
    ).body;
    const second = (
      await get(`${root}/finance?from=${today}&to=${today}&page=2&ledger=expenses`).expect(200)
    ).body;
    expect(first.expenses).toHaveLength(50);
    expect(second.expenses.length).toBeGreaterThan(0);
    expect(
      first.expenses.some((e: { id: string }) =>
        second.expenses.some((s: { id: string }) => s.id === e.id),
      ),
    ).toBe(false);
    expect(first.clinicDebt).toBe(before.clinicDebt + 51);
    expect(second.clinicDebt).toBe(first.clinicDebt);
    const payroll = (
      await get(`${root}/finance?from=${today}&to=${today}&ledger=payroll`).expect(200)
    ).body;
    expect(payroll.expenses).toHaveLength(1);
    expect(payroll.expenses[0].category).toBe('salary');
  });
  it('bounds clinical JSON bodies and rejects malformed input safely', async () => {
    await request(app.getHttpServer())
      .post(`${root}/patients`)
      .set('Cookie', owner)
      .set('Origin', 'http://localhost:3000')
      .set('X-Clinicos-CSRF', '1')
      .type('json')
      .send('{invalid')
      .expect(400);
    await post(`${root}/patients`, {
      name: 'Synthetic oversized input',
      address: 'x'.repeat(140000),
    }).expect(413);
    await get(`${root}/services`, secretary).expect(403);
  });
  it('requires the old password and revokes all sessions after a password change', async () => {
    const signup = await post(
      '/api/auth/signup',
      { name: 'Synthetic password tester', username: `password-${suffix}`, password: 'oldpass' },
      '',
    ).expect(201);
    const cookie = cookieOf(signup),
      me = (await get('/api/auth/me', cookie)).body;
    const another = `clinicos_session=${await service.newSession(me.user.id)}`;
    await post(
      '/api/auth/change-password',
      { currentPassword: 'wrong', newPassword: 'newpass' },
      cookie,
    ).expect(401);
    await post(
      '/api/auth/change-password',
      { currentPassword: 'oldpass', newPassword: 'abc' },
      cookie,
    ).expect(400);
    await post(
      '/api/auth/change-password',
      { currentPassword: 'oldpass', newPassword: 'newpass' },
      cookie,
    ).expect(201);
    await get('/api/auth/me', cookie).expect(401);
    await get('/api/auth/me', another).expect(401);
    await post(
      '/api/auth/login',
      { username: `password-${suffix}`, password: 'oldpass' },
      '',
    ).expect(401);
    await post(
      '/api/auth/login',
      { username: `password-${suffix}`, password: 'newpass' },
      '',
    ).expect(201);
  });
});
