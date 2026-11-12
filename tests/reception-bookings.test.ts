import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
import { baghdadDay, addDays } from '../packages/config/src/clinic-time';
let app: INestApplication,
  service: ClinicService,
  owner: string,
  secretary: string,
  queueOnly: string,
  other: string,
  org: string,
  branch: string,
  root: string;
const today = baghdadDay(),
  suffix = randomUUID();
const get = (path: string, cookie = secretary) =>
  request(app.getHttpServer()).get(path).set('Cookie', cookie);
const send = (path: string, body: unknown, cookie = secretary, method: 'post' | 'patch' = 'post') =>
  request(app.getHttpServer())
    [method](path)
    .set('Cookie', cookie)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1')
    .send(body);
const input = (name = 'مريض اصطناعي') => ({
  requestKey: randomUUID(),
  patient: {
    name,
    phone: '07000000000',
    ageValue: 30,
    ageUnit: 'years',
    maritalStatus: 'married',
    occupation: 'employee',
    registrationNotes: 'ملاحظة تسجيل اصطناعية',
  },
  booking: {
    day: today,
    appointmentTime: '18:30',
    visitType: 'initial',
    bookingNote: 'ملاحظة حجز اصطناعية',
  },
});
beforeAll(async () => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw Error('Isolated test DB required');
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
  const raw = await service.register({
    name: 'طبيب اصطناعي',
    username: 'reception-owner-' + suffix,
    password: 'testpass',
    organizationName: 'عيادة الحجز الاصطناعي',
    branchName: 'موقع اصطناعي',
  });
  owner = 'clinicos_session=' + raw;
  const me = (await get('/api/auth/me', owner)).body;
  org = me.workspaces[0].id;
  branch = me.workspaces[0].branches[0].id;
  root = `/api/organizations/${org}/clinic/${branch}`;
  const { clinicName, branchName, branchId, organizationId, ...profile } = (
    await get(root + '/profile', owner)
  ).body;
  await send(
    root + '/profile',
    { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] },
    owner,
    'patch',
  ).expect(200);
  for (const kind of ['secretary', 'queueOnly']) {
    const user = await service.db.user.create({
      data: {
        name: kind,
        username: kind.toLowerCase() + '-' + suffix,
        passwordHash: await hashPassword('testpass'),
      },
    });
    const role =
      kind === 'secretary'
        ? await service.db.role.findUniqueOrThrow({
            where: { organizationId_systemKey: { organizationId: org, systemKey: 'receptionist' } },
          })
        : await service.db.role.create({
            data: { organizationId: org, name: 'Queue only', permissions: ['queue.manage'] },
          });
    const member = await service.db.membership.create({
      data: { organizationId: org, userId: user.id, roleId: role.id, organizationWide: false },
    });
    await service.db.membershipBranch.create({
      data: { organizationId: org, branchId: branch, membershipId: member.id },
    });
    const cookie =
      'clinicos_session=' +
      (await service.login(
        { username: user.username, password: 'testpass' },
        'synthetic-reception-' + kind,
      ));
    if (kind === 'secretary') secretary = cookie;
    else queueOnly = cookie;
  }
  other =
    'clinicos_session=' +
    (await service.register({
      name: 'غير مخول',
      username: 'reception-other-' + suffix,
      password: 'testpass',
      organizationName: 'أخرى اصطناعية',
      branchName: 'أخرى',
    }));
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
describe('reception bookings', () => {
  it('atomically creates a scheduled patient, preserves demographic fields, and replays concurrent requests once', async () => {
    const body = input();
    const results = await Promise.all([
      send(root + '/reception-bookings', body),
      send(root + '/reception-bookings', body),
    ]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(results[0].body.id).toBe(results[1].body.id);
    const row = results[0].body;
    expect(row.status).toBe('booked');
    expect(row.arrivedAt).toBeNull();
    expect(row.appointmentTime).toBe('18:30');
    expect(row.bookingNote).toBe(body.booking.bookingNote);
    expect(row.patient).toMatchObject({
      ageValue: 30,
      ageUnit: 'years',
      ageRecordedOn: today,
      birthDate: null,
      maritalStatus: 'married',
      occupation: 'employee',
    });
    expect(
      await service.db.patient.count({ where: { branchId: branch, name: body.patient.name } }),
    ).toBe(1);
    await send(root + '/reception-bookings', {
      ...body,
      patient: { ...body.patient, name: 'تغيير بعد الحفظ' },
    }).expect(409);
    await send(root + '/queue/' + row.id, { status: 'arrived' }, secretary, 'patch').expect(200);
    expect((await send(root + '/reception-bookings', body)).body.status).toBe('arrived');
    await send(root + '/queue/' + row.id + '/start', {}).expect(403);
  });
  it('rolls back registration on invalid appointments and validates age and required phone', async () => {
    const body = input('يجب ألا يحفظ');
    await send(root + '/reception-bookings', {
      ...body,
      booking: { ...body.booking, appointmentTime: '02:00' },
    }).expect(400);
    expect(
      await service.db.patient.count({ where: { branchId: branch, name: body.patient.name } }),
    ).toBe(0);
    await send(root + '/reception-bookings', {
      ...body,
      patient: { ...body.patient, phone: '  ' },
    }).expect(400);
    await send(root + '/reception-bookings', {
      ...body,
      patient: { ...body.patient, ageValue: 126 },
    }).expect(400);
    await send(root + '/reception-bookings', {
      ...body,
      patient: { ...body.patient, ageValue: 12, ageUnit: null },
    }).expect(400);
    await send(root + '/reception-bookings', {
      ...body,
      booking: { ...body.booking, day: addDays(today, 366) },
    }).expect(400);
  });
  it('reuses existing files, allows shared family phones and allocates distinct sequential numbers under concurrency', async () => {
    const existing = (
      await send(root + '/patients', {
        name: 'سابق اصطناعي',
        phone: '07000000000',
        birthDate: '2000-01-01',
      }).expect(201)
    ).body;
    await send(
      root + '/patients/' + existing.id,
      { name: existing.name, phone: existing.phone, ageValue: 25, ageUnit: 'years' },
      secretary,
      'patch',
    ).expect(200);
    expect((await get(root + '/patients/' + existing.id)).body.birthDate).toBe('2000-01-01');
    await service.db.patient.update({
      where: { id: existing.id },
      data: { ageRecordedOn: addDays(today, -1) },
    });
    await send(
      root + '/patients/' + existing.id,
      { name: existing.name, phone: existing.phone, ageValue: 25, ageUnit: 'years' },
      secretary,
      'patch',
    ).expect(200);
    expect((await get(root + '/patients/' + existing.id)).body.ageRecordedOn).toBe(
      addDays(today, -1),
    );
    const a = {
      requestKey: randomUUID(),
      patientId: existing.id,
      booking: { day: today, walkIn: true, visitType: 'follow_up' },
    };
    const b = {
      ...input('طفل اصطناعي'),
      patient: { ...input().patient, name: 'طفل اصطناعي', ageValue: 8, ageUnit: 'months' },
      booking: { day: today, walkIn: true },
    };
    const [one, two] = await Promise.all([
      send(root + '/reception-bookings', a),
      send(root + '/reception-bookings', b),
    ]);
    expect([one.status, two.status]).toEqual([201, 201]);
    expect(one.body.number).not.toBe(two.body.number);
    expect(one.body.patientId).toBe(existing.id);
    expect(one.body.status).toBe('arrived');
    expect(two.body.patient.ageUnit).toBe('months');
    expect(
      (await send(root + '/reception-bookings', { ...a, requestKey: randomUUID() })).body.id,
    ).toBe(one.body.id);
  });
  it('protects branch access, queue-only lookup, creation permission, and all clinical operations', async () => {
    await get(root + '/schedule', other).expect(403);
    await send(root + '/reception-bookings', input(), other).expect(403);
    await send(root + '/reception-bookings', input(), queueOnly).expect(403);
    const lookup = await get(root + '/patient-search?q=07000000000', queueOnly).expect(200);
    expect(lookup.body.length).toBeGreaterThan(0);
    expect(lookup.body[0]).not.toHaveProperty('registrationNotes');
    await get(root + '/patients', queueOnly).expect(403);
    await get(root + '/visits').expect(403);
    await get(root + '/finance').expect(403);
    const noCsrf = await request(app.getHttpServer())
      .post(root + '/reception-bookings')
      .set('Cookie', secretary)
      .send(input());
    expect(noCsrf.status).toBe(403);
  });
  it('returns ten rows per page with status/search filtering and unfiltered daily metrics', async () => {
    for (let i = 0; i < 12; i++)
      await send(root + '/reception-bookings', {
        ...input('ترقيم اصطناعي ' + i),
        booking: { day: today },
      }).expect(201);
    const first = await get(root + '/schedule?day=' + today).expect(200);
    expect(first.body.rows).toHaveLength(10);
    expect(first.body.total).toBeGreaterThan(10);
    const second = await get(root + '/schedule?day=' + today + '&page=2').expect(200);
    expect(second.body.rows.length).toBeGreaterThan(0);
    expect(second.body.rows[0].id).not.toBe(first.body.rows[0].id);
    const filtered = await get(root + '/schedule?day=' + today + '&status=arrived').expect(200);
    expect(filtered.body.rows.every((r: any) => r.status === 'arrived')).toBe(true);
    expect(filtered.body.summary).toEqual(first.body.summary);
    const byName = await get(root + '/schedule?q=' + encodeURIComponent('طفل اصطناعي')).expect(200);
    expect(byName.body.total).toBe(1);
  });
});
