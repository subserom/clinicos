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
        name: 'Synthetic complex owner',
        username: 'cx-slots-' + randomUUID(),
        passwordHash: await hashPassword('testpass'),
      },
    }),
    org = await s.db.$transaction((tx) =>
      createOrganization(tx, user.id, 'Synthetic complex', 'Synthetic old site'),
    );
  await s.db.organization.update({ where: { id: org.id }, data: { system: 'ClinicOS+' } });
  const cookie = 'clinicos_session=' + (await s.newSession(user.id)),
    base = '/api/complex/' + org.id;
  const call = (method: string, path: string, body?: unknown) =>
    (request(app.getHttpServer()) as any)
      [method](base + path)
      .set('Cookie', cookie)
      .set('Origin', 'http://localhost:3000')
      .set('X-Clinicos-CSRF', '1')
      .send(body);
  const person = async () =>
    (
      await call('post', '/people', { name: 'Synthetic visitor', requestKey: randomUUID() }).expect(
        201,
      )
    ).body;
  const day = addDays(baghdadDay(), 1),
    schedule = {
      slotMinutes: 30,
      capacity: 1,
      windows: [
        { weekday: new Date(day + 'T12:00:00+03:00').getUTCDay(), start: '09:00', end: '10:00' },
      ],
    },
    doctor = (
      await call('post', '/destinations', {
        name: 'Synthetic doctor',
        kind: 'doctor',
        room: 'SYNTHETIC ROOM',
        workSchedule: schedule,
      }).expect(201)
    ).body;
  return { org, user, cookie, call, person, day, schedule, doctor };
}
it('enforces future slot capacity atomically and retains independent clinical and reception sequences', async () => {
  const f = await fixture(),
    p = await f.person(),
    p2 = await f.person(),
    body = {
      personId: p.id,
      destinationId: f.doctor.id,
      day: f.day,
      appointmentTime: '09:00',
      walkIn: false,
      requestKey: randomUUID(),
    };
  const results = await Promise.all([
    f.call('post', '/queue', body),
    f.call('post', '/queue', { ...body, personId: p2.id, requestKey: randomUUID() }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  const q = results.find((r) => r.status === 201)!.body;
  expect(q).toMatchObject({ day: f.day, appointmentTime: '09:00', status: 'booked' });
  expect(
    (await s.db.queueEntry.findUniqueOrThrow({ where: { id: q.clinicalQueueId } })).appointmentTime,
  ).toBe('09:00');
  const winning = q.personId === p.id ? body : { ...body, personId: p2.id };
  await f.call('post', '/queue', { ...winning, requestKey: randomUUID() }).expect(201);
  expect(await s.db.queueEntry.count({ where: { branchId: f.doctor.branchId } })).toBe(1);
  const data = (await f.call('get', '?day=' + f.day).expect(200)).body;
  expect(data.queueDay).toBe(f.day);
  expect(data.queues).toHaveLength(1);
  await f.call('patch', '/queue/' + q.id, { status: 'arrived' }).expect(409);
  await f.call('patch', '/queue/' + q.id, { status: 'cancelled' }).expect(200);
  await f
    .call('post', '/queue', {
      ...body,
      personId: q.personId === p.id ? p2.id : p.id,
      requestKey: randomUUID(),
    })
    .expect(201);
});
it('prevents direct clinic booking from bypassing complex capacity and protects schedule revisions', async () => {
  const f = await fixture(),
    p = await f.person(),
    q = (
      await f
        .call('post', '/queue', {
          personId: p.id,
          destinationId: f.doctor.id,
          day: f.day,
          appointmentTime: '09:00',
          walkIn: false,
          requestKey: randomUUID(),
        })
        .expect(201)
    ).body;
  const patient = await s.db.patient.create({
    data: {
      organizationId: f.org.id,
      branchId: f.doctor.branchId,
      name: 'Synthetic direct patient',
      fileNumber: 2,
    },
  });
  await request(app.getHttpServer())
    .post('/api/organizations/' + f.org.id + '/clinic/' + f.doctor.branchId + '/queue')
    .set('Cookie', f.cookie)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1')
    .send({ patientId: patient.id, day: f.day, walkIn: false, appointmentTime: '09:00' })
    .expect(409);
  const edit = {
    name: 'Synthetic doctor',
    room: 'SYNTHETIC ROOM',
    specialty: '',
    schedule: 'Legacy preserved',
    active: true,
    version: 0,
    workSchedule: {
      ...f.schedule,
      windows: [{ ...f.schedule.windows[0], start: '10:00', end: '11:00' }],
    },
  };
  await f.call('patch', '/destinations/' + f.doctor.id, edit).expect(409);
  await f
    .call('patch', '/destinations/' + f.doctor.id, { ...edit, workSchedule: f.schedule })
    .expect(200);
  await f
    .call('patch', '/destinations/' + f.doctor.id, { ...edit, workSchedule: f.schedule })
    .expect(409);
  expect(
    (await s.db.complexDestination.findUniqueOrThrow({ where: { id: f.doctor.id } })).room,
  ).toBe('SYNTHETIC ROOM');
});
it('keeps unconfigured legacy queues available and rejects outside-hours bookings and unauthorized edits', async () => {
  const f = await fixture(),
    p = await f.person();
  await f
    .call('post', '/queue', {
      personId: p.id,
      destinationId: f.doctor.id,
      day: f.day,
      appointmentTime: '11:00',
      walkIn: false,
      requestKey: randomUUID(),
    })
    .expect(409);
  const d = (
    await f
      .call('post', '/destinations', {
        name: 'Synthetic legacy department',
        kind: 'pathology',
        schedule: 'Historical text hours',
      })
      .expect(201)
  ).body;
  await f
    .call('post', '/queue', { personId: p.id, destinationId: d.id, requestKey: randomUUID() })
    .expect(201);
  expect((await s.db.complexDestination.findUniqueOrThrow({ where: { id: d.id } })).schedule).toBe(
    'Historical text hours',
  );
  const role = await s.db.role.create({
    data: {
      organizationId: f.org.id,
      name: 'Synthetic receptionist',
      permissions: ['workspace.view', 'queue.manage'],
    },
  });
  await s.db.membership.update({
    where: { organizationId_userId: { organizationId: f.org.id, userId: f.user.id } },
    data: { roleId: role.id, organizationWide: false },
  });
  await f.call('patch', '/destinations/' + f.doctor.id, { name: 'Forbidden' }).expect(403);
  await f
    .call('post', '/queue', {
      personId: p.id,
      destinationId: f.doctor.id,
      requestKey: randomUUID(),
    })
    .expect(403);
});
