import { vetFixture } from './vet-fixture';
import { requireTestDatabaseURL } from './test-database';
import { effectivePeriods } from '../apps/api/src/system-access';
import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
import { baghdadDay, addDays } from '../packages/config/src/clinic-time';
import {
  periodSchema,
  periodEnd,
  systems,
  labSpecialties,
  subscriptionState,
} from '../packages/contracts/src/platform';
let app: INestApplication, service: ClinicService, owner: string, ownerId: string, ordinary: string;
const entities: Record<
  string,
  { id: string; username: string; cookie: string; memberId: string; userId: string }
> = {};
const today = baghdadDay(),
  suffix = randomUUID();
const period = (patch: Record<string, unknown> = {}) => ({
  planName: 'Synthetic standard',
  kind: 'monthly',
  startsOn: today,
  price: 100000,
  paid: 0,
  method: 'نقداً',
  requestKey: randomUUID(),
  ...patch,
});
const post = (path: string, cookie = owner, method = 'post') => {
  const r = (request(app.getHttpServer()) as any)
    [method]('/api/' + path)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1');
  return cookie ? r.set('Cookie', cookie) : r;
};
const get = (path: string, cookie = owner) =>
  request(app.getHttpServer())
    .get('/api/' + path)
    .set('Cookie', cookie);
const cookie = (res: request.Response) => res.headers['set-cookie'][0].split(';')[0];
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', requireTestDatabaseURL());
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('APP_ORIGIN', 'http://localhost:3000');
  vi.stubEnv('COOKIE_SECURE', 'false');
  vi.stubEnv('DEV_DEMO_ACCESS', 'false');
  app = await createApp();
  service = app.get(ClinicService);
  const user = await service.db.user.create({
    data: {
      name: 'Synthetic platform owner',
      username: 'owner-' + suffix,
      passwordHash: await hashPassword('testpass'),
      platformAdmin: true,
    },
  });
  ownerId = user.id;
  owner = 'clinicos_session=' + (await service.newSession(user.id));
  ordinary =
    'clinicos_session=' +
    (await service.signup({
      name: 'Synthetic outsider',
      username: 'outside-' + suffix,
      password: 'testpass',
    }));
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
it('all platform endpoints reject anonymous and ordinary users and no clinical permission is implied by ownership', async () => {
  for (const path of ['overview', 'entities', 'accounts', 'events', 'config', 'sessions']) {
    await request(app.getHttpServer())
      .get('/api/platform/' + path)
      .expect(401);
    await get('platform/' + path, ordinary).expect(403);
  }
  for (const path of ['entities', 'accounts', 'sessions/revoke-others'])
    await post('platform/' + path, ordinary)
      .send({})
      .expect(403);
  await post('platform/config', ordinary, 'patch').send({}).expect(403);
});
it.each(systems)(
  'provisions %s without changing previous organizations or granting platform access',
  async (system) => {
    const username = 'client-' + String(systems.indexOf(system)) + '-' + suffix;
    const before = await service.db.organization.count();
    const res = await post('platform/entities')
      .send({
        system,
        name: 'Synthetic ' + system,
        governorate: 'ذي قار',
        phone: '000000',
        accountName: 'Synthetic manager',
        username,
        password: 'testpass',
        labSpecialties: system === 'LabOS' ? ['pathology'] : [],
        ...(system === 'VetOS' ? { vet: vetFixture } : {}),
        period: period(),
      })
      .expect(201);
    expect(await service.db.organization.count()).toBe(before + 1);
    const user = await service.db.user.findUniqueOrThrow({
      where: { username: username.toLowerCase() },
    });
    expect(user.platformAdmin).toBe(false);
    const m = await service.db.membership.findFirstOrThrow({ where: { userId: user.id } });
    entities[system] = {
      id: res.body.id,
      username,
      cookie: 'clinicos_session=' + (await service.newSession(user.id)),
      memberId: m.id,
      userId: user.id,
    };
  },
);
it.each(systems)(
  'authenticates an authorized %s account and checks server-side workspace selection',
  async (system) => {
    const item = entities[system];
    const login = await post('auth/login', '')
      .send({
        username: item.username,
        password: 'testpass',
        system,
        ...(system === 'LabOS' ? { specialty: 'pathology' } : {}),
      })
      .expect(201);
    expect(login.headers['set-cookie'][0]).toContain('HttpOnly');
    await get(
      'auth/access?system=' +
        encodeURIComponent(system) +
        (system === 'LabOS' ? '&specialty=pathology' : ''),
      item.cookie,
    ).expect(200);
    const other = system === 'ClinicOS' ? 'PharmaOS' : 'ClinicOS';
    await get('auth/access?system=' + other, item.cookie).expect(403);
    expect((await get('auth/me', item.cookie)).body.user.platformAdmin).toBe(false);
  },
);
it('rejects disabled LabOS specialties at login, direct access and account permission updates', async () => {
  const item = entities.LabOS;
  await post('auth/login', '')
    .send({
      username: item.username,
      password: 'testpass',
      system: 'LabOS',
      specialty: 'radiology',
    })
    .expect(403);
  await get('auth/access?system=LabOS&specialty=radiology', item.cookie).expect(403);
  await post('platform/accounts/' + item.memberId, owner, 'patch')
    .send({ labScopes: ['radiology'] })
    .expect(400);
  await post('platform/entities/' + item.id, owner, 'patch')
    .send({ labSpecialties: ['pathology', 'radiology'] })
    .expect(200);
  await get('auth/access?system=LabOS&specialty=radiology', item.cookie).expect(403);
  await post('platform/accounts/' + item.memberId, owner, 'patch')
    .send({ labScopes: ['pathology', 'radiology'] })
    .expect(200);
  await get('auth/access?system=LabOS&specialty=radiology', item.cookie).expect(200);
});
it.each(['free', 'weekly', 'monthly', 'yearly', 'custom'])(
  'stores and validates %s subscriptions, with independent price and trial state',
  async (kind) => {
    const res = await post('platform/entities')
      .send({
        system: 'ClinicOS',
        name: 'Synthetic ' + kind,
        governorate: 'بغداد',
        phone: '',
        accountName: 'Synthetic',
        username: kind + '-' + randomUUID(),
        password: 'testpass',
        period: period({
          kind,
          startsOn: '2028-01-15',
          price: kind === 'free' ? 0 : 30000,
          ...(kind === 'custom' ? { days: 11 } : {}),
          trial: kind === 'custom',
        }),
      })
      .expect(201);
    const saved = await service.db.platformPeriod.findFirstOrThrow({
      where: { organizationId: res.body.id },
    });
    expect(saved.endsOn).toBe(
      periodEnd(
        periodSchema.parse(
          period({
            kind,
            startsOn: '2028-01-15',
            price: kind === 'free' ? 0 : 30000,
            ...(kind === 'custom' ? { days: 11 } : {}),
            trial: kind === 'custom',
          }),
        ),
      ),
    );
  },
);
it('rejects malformed dates, invalid days, inconsistent ends, nonzero free prices and unauthorized changes', async () => {
  const path = 'platform/entities/' + entities.ClinicOS.id + '/periods';
  for (const patch of [
    { startsOn: '2026-02-30' },
    { kind: 'custom', days: 0 },
    { kind: 'free', price: 10 },
    { startsOn: '2029-01-01', endsOn: '2028-01-01' },
    { kind: 'monthly', startsOn: '2029-01-01', endsOn: '2029-01-02' },
  ])
    await post(path).send(period(patch)).expect(400);
  await post(path, ordinary).send(period()).expect(403);
});
it('serializes partial payments, deduplicates replay and rejects changed reuse and overpayment', async () => {
  const org = entities.ClinicOS.id,
    p = await service.db.platformPeriod.findFirstOrThrow({ where: { organizationId: org } });
  const input = {
      periodId: p.id,
      amount: 30000,
      receivedOn: today,
      method: 'نقداً',
      requestKey: randomUUID(),
    },
    url = 'platform/entities/' + org + '/receipts';
  const responses = await Promise.all([post(url).send(input), post(url).send(input)]);
  expect(responses.map((r) => r.status)).toEqual([201, 201]);
  expect(await service.db.platformReceipt.count({ where: { requestKey: input.requestKey } })).toBe(
    1,
  );
  await post(url)
    .send({ ...input, amount: 30001 })
    .expect(409);
  await post(url)
    .send({ ...input, amount: 70001, requestKey: randomUUID() })
    .expect(409);
  await post(url)
    .send({ ...input, amount: 20000, requestKey: randomUUID() })
    .expect(201);
  const total = await service.db.platformReceipt.aggregate({
    where: { periodId: p.id },
    _sum: { amount: true },
  });
  expect(total._sum.amount).toBe(50000);
  await post(url)
    .send({ ...input, receivedOn: addDays(today, 1), requestKey: randomUUID() })
    .expect(400);
});
it('renewal preserves manual suspension and snapshots prices; payment is separate from renewal', async () => {
  const org = entities.ClinicOS.id;
  await post('platform/entities/' + org, owner, 'patch')
    .send({ accessEnabled: false })
    .expect(200);
  const old = await service.db.platformPeriod.findFirstOrThrow({ where: { organizationId: org } });
  const input = period({ startsOn: addDays(old.endsOn!, 1), price: 150000 });
  await post('platform/entities/' + org + '/periods')
    .send(input)
    .expect(201);
  await post('platform/entities/' + org + '/periods')
    .send(input)
    .expect(201);
  expect(
    (await service.db.organization.findUniqueOrThrow({ where: { id: org } })).accessEnabled,
  ).toBe(false);
  expect((await service.db.platformPeriod.findUniqueOrThrow({ where: { id: old.id } })).price).toBe(
    100000,
  );
  const summary = (await get('platform/entities?search=Synthetic%20ClinicOS')).body.items.find(
    (v: any) => v.id === org,
  );
  expect(summary.state).toBe('active');
  expect(summary.accessEnabled).toBe(false);
  expect(summary.periods.find((v: any) => v.requestKey === input.requestKey).paid).toBe(0);
  await get('auth/access?system=ClinicOS', entities.ClinicOS.cookie).expect(403);
  const branch = await service.db.branch.findFirstOrThrow({ where: { organizationId: org } });
  await get(`organizations/${org}/clinic/${branch.id}/profile`, entities.ClinicOS.cookie).expect(
    403,
  );
  await post('platform/entities/' + org, owner, 'patch')
    .send({ accessEnabled: true })
    .expect(200);
});
it('user suspension affects only its account, revokes sessions, and reactivation does not change organization access', async () => {
  const a = entities.PharmaOS;
  await post('platform/accounts/' + a.memberId, owner, 'patch')
    .send({ active: false })
    .expect(200);
  await get('auth/me', a.cookie).expect(401);
  expect(
    (await service.db.organization.findUniqueOrThrow({ where: { id: a.id } })).accessEnabled,
  ).toBe(true);
  await post('auth/login', '').send({ username: a.username, password: 'testpass' }).expect(401);
  await post('platform/accounts/' + a.memberId, owner, 'patch')
    .send({ active: true })
    .expect(200);
});
it('temporary passwords appear once, enforce change before all protected actions, and never appear in activity', async () => {
  const res = await post('platform/entities')
    .send({
      system: 'LabOS',
      name: 'Synthetic temporary',
      governorate: 'بغداد',
      phone: '',
      accountName: 'Synthetic manager',
      username: 'temporary-' + suffix,
      labSpecialties: ['pathology'],
      period: period({ kind: 'free', price: 0 }),
    })
    .expect(201);
  const secret = res.body.temporaryPassword;
  expect(secret).toHaveLength(12);
  const login = await post('auth/login', '')
      .send({
        username: 'temporary-' + suffix,
        password: secret,
        system: 'LabOS',
        specialty: 'pathology',
      })
      .expect(201),
    session = cookie(login);
  expect((await get('auth/me', session)).body.user.mustChangePassword).toBe(true);
  await get('auth/access?system=LabOS&specialty=pathology', session).expect(403);
  await post('auth/change-password', session)
    .send({ currentPassword: secret, newPassword: 'newpass' })
    .expect(201);
  await get('auth/me', session).expect(401);
  const renewed = await post('auth/login', '')
    .send({
      username: 'temporary-' + suffix,
      password: 'newpass',
      system: 'LabOS',
      specialty: 'pathology',
    })
    .expect(201);
  expect((await get('auth/me', cookie(renewed))).body.user.mustChangePassword).toBe(false);
  const activity = await get('platform/events');
  expect(JSON.stringify(activity.body)).not.toContain(secret);
  expect(JSON.stringify(activity.body)).not.toContain('passwordHash');
});
it('creates and resets administrative accounts without platform escalation and audits no credentials', async () => {
  const org = entities.LabOS.id;
  await post('platform/accounts')
    .send({
      organizationId: org,
      name: 'Synthetic restricted',
      username: 'restricted-' + suffix,
      permissions: ['workspace.view'],
      labScopes: ['optics'],
    })
    .expect(400);
  const created = await post('platform/accounts')
    .send({
      organizationId: org,
      name: 'Synthetic restricted',
      username: 'restricted-' + suffix,
      permissions: ['workspace.view'],
      labScopes: ['pathology'],
    })
    .expect(201);
  expect(created.body.temporaryPassword).toHaveLength(12);
  const user = await service.db.user.findUniqueOrThrow({ where: { id: created.body.id } });
  expect(user.platformAdmin).toBe(false);
  const raw = 'clinicos_session=' + (await service.newSession(user.id));
  const reset = await post('platform/accounts/' + user.id + '/reset')
    .send({})
    .expect(201);
  await get('auth/me', raw).expect(401);
  expect(reset.body.temporaryPassword).not.toBe(created.body.temporaryPassword);
  const login = await post('auth/login', '')
    .send({ username: user.username, password: reset.body.temporaryPassword })
    .expect(201);
  await post('auth/change-password', cookie(login))
    .send({
      currentPassword: reset.body.temporaryPassword,
      newPassword: reset.body.temporaryPassword,
    })
    .expect(400);
  const activity = await get('platform/events');
  expect(JSON.stringify(activity.body)).not.toContain(reset.body.temporaryPassword);
  await post('platform/accounts/' + ownerId + '/reset')
    .send({})
    .expect(403);
});
it('renews an unlimited free period without rewriting its historical snapshot or leaving perpetual access', async () => {
  const created = await post('platform/entities')
    .send({
      system: 'ClinicOS',
      name: 'Synthetic open free',
      governorate: 'بغداد',
      phone: '',
      accountName: 'Synthetic manager',
      username: 'open-' + suffix,
      password: 'testpass',
      period: period({ kind: 'free', price: 0, startsOn: '2020-01-01' }),
    })
    .expect(201);
  const org = created.body.id,
    old = await service.db.platformPeriod.findFirstOrThrow({ where: { organizationId: org } });
  await post('platform/entities/' + org + '/periods')
    .send(period({ startsOn: '2021-01-01' }))
    .expect(201);
  expect(
    (await service.db.platformPeriod.findUniqueOrThrow({ where: { id: old.id } })).endsOn,
  ).toBeNull();
  expect(
    (await service.db.platformPeriodEnd.findUniqueOrThrow({ where: { periodId: old.id } })).endsOn,
  ).toBe('2020-12-31');
  const periods = await effectivePeriods(
    service.db,
    await service.db.platformPeriod.findMany({ where: { organizationId: org } }),
  );
  expect(subscriptionState(periods)).toBe('expired');
});
it('calculates monthly collections by receipt date instead of period creation or renewal', async () => {
  const org = entities.PharmaOS.id,
    p = await service.db.platformPeriod.findFirstOrThrow({ where: { organizationId: org } });
  const before = (await get('platform/overview')).body.collected;
  await post('platform/entities/' + org + '/receipts')
    .send({
      periodId: p.id,
      amount: 1000,
      receivedOn: addDays(today.slice(0, 7) + '-01', -1),
      method: 'نقداً',
      requestKey: randomUUID(),
    })
    .expect(201);
  expect((await get('platform/overview')).body.collected).toBe(before);
  await post('platform/entities/' + org + '/receipts')
    .send({
      periodId: p.id,
      amount: 1000,
      receivedOn: today,
      method: 'نقداً',
      requestKey: randomUUID(),
    })
    .expect(201);
  expect((await get('platform/overview')).body.collected).toBe(before + 1000);
});
it('owner can inspect/revoke other sessions, change password with current credential, and old sessions stop working', async () => {
  const second = 'clinicos_session=' + (await service.newSession(ownerId));
  const list = await get('platform/sessions');
  expect(list.body.filter((v: any) => v.current)).toHaveLength(1);
  expect(JSON.stringify(list.body)).not.toContain('tokenHash');
  await post('platform/sessions/revoke-others').send({}).expect(201);
  await get('auth/me', second).expect(401);
  await get('auth/me').expect(200);
  await post('auth/change-password')
    .send({ currentPassword: 'wrong', newPassword: 'newpass' })
    .expect(401);
  await post('auth/change-password')
    .send({ currentPassword: 'testpass', newPassword: 'newpass' })
    .expect(201);
  await get('auth/me').expect(401);
});
it('calendar boundaries, free expiry and trial state are deterministic in Baghdad', () => {
  expect(periodEnd(periodSchema.parse(period({ startsOn: '2028-02-01', kind: 'monthly' })))).toBe(
    '2028-02-29',
  );
  expect(periodEnd(periodSchema.parse(period({ startsOn: '2028-01-01', kind: 'yearly' })))).toBe(
    '2028-12-31',
  );
  expect(subscriptionState([{ startsOn: today, endsOn: null, trial: false }])).toBe('active');
  expect(subscriptionState([{ startsOn: today, endsOn: today, trial: true }])).toBe('trial');
});

it('scopes VetOS by membership, branch grant and subscription while preserving access to another system', async () => {
  const vet = entities.VetOS;
  const initial = (await get('vet/clinics', vet.cookie).expect(200)).body[0];
  const prefix = 'vet/' + vet.id + '/branches';
  const initialPath = prefix + '/' + initial.branchId;
  const original = (await get(initialPath, vet.cookie).expect(200)).body;
  expect(original.settings).toMatchObject({
    ...vetFixture,
    name: 'Synthetic VetOS',
    doctorName: 'Synthetic manager',
  });
  expect(original.subscription).toBe('active');
  expect(original.members).toBe(1);

  const roles = (await get('organizations/' + vet.id + '/roles', vet.cookie).expect(200)).body;
  expect(roles.map((role: { systemKey: string }) => role.systemKey)).toEqual(
    expect.arrayContaining([
      'owner',
      'admin',
      'doctor',
      'vet_assistant',
      'receptionist',
      'accountant',
    ]),
  );
  const doctor = roles.find((role: { systemKey: string }) => role.systemKey === 'doctor');
  expect(doctor.permissions).toContain('vet.access');
  expect(doctor.permissions).not.toContain('settings.manage');

  const second = await post(prefix, vet.cookie)
    .send({
      ...vetFixture,
      name: 'عيادة الطيور التجريبية',
      clinicType: 'avian',
      doctorName: 'طبيب تجريبي',
      governorate: 'بغداد',
      phone: '07000000000',
    })
    .expect(201);
  const secondPath = prefix + '/' + second.body.id;
  const settings = {
    ...original.settings,
    name: 'عيادة بيطرية محدّثة',
    whatsapp: '07800000000',
    clinicType: 'equine',
    timezone: 'Etc/UTC',
    locale: 'en',
    theme: 'glass-dark',
  };
  await post(initialPath + '/settings', vet.cookie, 'patch')
    .send(settings)
    .expect(200);
  await post(initialPath + '/settings', vet.cookie, 'patch')
    .send(settings)
    .expect(409);
  await post(secondPath + '/settings', vet.cookie, 'patch')
    .send({ ...settings, timezone: 'Invalid/Zone' })
    .expect(400);
  expect((await get(initialPath, vet.cookie).expect(200)).body.settings).toEqual({
    ...settings,
    version: 1,
  });
  expect((await get(secondPath, vet.cookie).expect(200)).body.settings.clinicType).toBe('avian');
  const templatesPath = initialPath + '/visit-templates';
  const defaults = { version: 0, defaultAddons: [], customFields: [] };
  await get(templatesPath, vet.cookie).expect(200, defaults);
  const templateUpdate = {
    ...defaults,
    defaultAddons: ['dermatology'],
    customFields: [{ id: 'vetCustom_' + suffix.replaceAll('-', ''), ar: 'ملاحظة', en: 'Note' }],
  };
  const competing = await Promise.all(
    [templateUpdate, { ...templateUpdate, defaultAddons: ['reproduction'] }].map((body) =>
      post(templatesPath, vet.cookie, 'patch').send(body),
    ),
  );
  expect(competing.map((result) => result.status).sort()).toEqual([200, 409]);
  const winner = competing.find((result) => result.status === 200)!.body;
  const { version: changedVersion, ...winningConfiguration } = winner;
  expect(changedVersion).toBe(1);
  await post(templatesPath, vet.cookie, 'patch')
    .send({ ...winningConfiguration, version: 0 })
    .expect(200, winner);
  await post(templatesPath, vet.cookie, 'patch')
    .send({ ...defaults, version: 1 })
    .expect(200, { ...defaults, version: 2 });
  expect(await service.db.vetVisitTemplateRevision.count({
    where: { organizationId: vet.id, branchId: initial.branchId },
  })).toBe(2);
  expect(await service.db.auditLog.count({
    where: { organizationId: vet.id, branchId: initial.branchId, action: 'vet.visitTemplates.updated' },
  })).toBe(2);
  await get(secondPath + '/visit-templates', vet.cookie).expect(200, defaults);
  expect(
    await service.db.auditLog.count({
      where: { organizationId: vet.id, branchId: initial.branchId, action: 'vet.settings.updated' },
    }),
  ).toBe(1);

  const shared = entities.ClinicOS;
  await get('auth/access?system=VetOS', shared.cookie).expect(403);
  await get(initialPath, shared.cookie).expect(403);
  const invitation = await post('organizations/' + vet.id + '/invitations', vet.cookie)
    .send({
      username: shared.username,
      roleId: doctor.id,
      organizationWide: false,
      branchIds: [second.body.id],
    })
    .expect(201);
  await post('invitations/accept', shared.cookie)
    .send({ token: invitation.body.token })
    .expect(201);
  await get('auth/access?system=VetOS', shared.cookie).expect(200);
  const clinics = await get('vet/clinics', shared.cookie).expect(200);
  expect(clinics.body.map((site: { branchId: string }) => site.branchId)).toEqual([second.body.id]);
  await get(initialPath, shared.cookie).expect(403);
  await get(secondPath, shared.cookie).expect(200);
  await get(secondPath + '/visit-templates', shared.cookie).expect(403);
  await post(secondPath + '/visit-templates', shared.cookie, 'patch').send(defaults).expect(403);
  await post(secondPath + '/settings', shared.cookie, 'patch')
    .send(settings)
    .expect(403);
  await get('vet/' + shared.id + '/branches/' + second.body.id, shared.cookie).expect(403);
  await get(
    'organizations/' + vet.id + '/clinic/' + second.body.id + '/profile',
    vet.cookie,
  ).expect(403);
  const platformSession = 'clinicos_session=' + (await service.newSession(ownerId));
  await get('platform/entities?system=VetOS', platformSession).expect(200);
  const otherVet = await post('platform/entities', platformSession)
    .send({
      system: 'VetOS',
      name: 'Synthetic isolated veterinary clinic',
      governorate: 'بغداد',
      phone: '07000000000',
      accountName: 'Synthetic manager',
      username: 'other-vet-' + suffix,
      password: 'testpass',
      vet: vetFixture,
      period: period(),
    })
    .expect(201);
  const otherBranch = await service.db.branch.findFirstOrThrow({
    where: { organizationId: otherVet.body.id },
  });
  await get('vet/' + otherVet.body.id + '/branches/' + otherBranch.id, vet.cookie).expect(403);
  await get('vet/' + otherVet.body.id + '/branches/' + otherBranch.id + '/visit-templates', vet.cookie)
    .expect(403);
  await post(prefix + '/' + otherBranch.id + '/settings', vet.cookie, 'patch')
    .send(settings)
    .expect(404);

  await post('platform/entities/' + vet.id, platformSession, 'patch')
    .send({ accessEnabled: false })
    .expect(200);
  await get('vet/clinics', shared.cookie).expect(200, []);
  await get('auth/access?system=VetOS', shared.cookie).expect(403);
  await get('auth/access?system=ClinicOS', shared.cookie).expect(200);
  await post('platform/entities/' + vet.id, platformSession, 'patch')
    .send({ accessEnabled: true })
    .expect(200);
});

it('registers veterinary profiles atomically, protects records, and preserves ownership and weights', async () => {
  const clinic = entities.VetOS,
    branch = (await get('vet/clinics', clinic.cookie).expect(200)).body[0].branchId;
  const root = 'vet/' + clinic.id + '/branches/' + branch + '/records';
  const cat = {
    animalName: 'قطة تجريبية',
    species: 'cat',
    breed: 'persian',
    sex: 'female',
    microchipNumber: '١٢٣٤٥٦٧٨٩',
  };
  const owner = { fullName: 'مالك حيوان تجريبي', phone: '+9647712345678' };
  const register = { requestKey: randomUUID(), owner, animal: cat };
  const a = await post(root + '/animals', clinic.cookie)
    .send(register)
    .expect(201);
  const replay = await post(root + '/animals', clinic.cookie)
    .send(register)
    .expect(201);
  expect(replay.body).toEqual(a.body);
  const animalPath = root + '/animals/' + a.body.id;
  const detail = (await get(animalPath, clinic.cookie).expect(200)).body;
  const ownerPath = root + '/owners/' + detail.ownerId;
  expect(
    (
      await get(root + '/owners?q=' + encodeURIComponent('٠٧٧١٢٣٤٥٦٧٨'), clinic.cookie).expect(200)
    ).body.rows.map((r: { id: string }) => r.id),
  ).toContain(detail.ownerId);
  expect(
    (await get(root + '/animals?q=' + encodeURIComponent('١٢٣٤٥٦٧٨٩'), clinic.cookie).expect(200))
      .body.rows[0].id,
  ).toBe(a.body.id);
  expect(
    (await get(root + '/owners?q=' + encodeURIComponent('مالك حيوان'), clinic.cookie).expect(200))
      .body.rows,
  ).toHaveLength(1);
  await post(root + '/owners', clinic.cookie)
    .send({ requestKey: randomUUID(), data: { ...owner, fullName: 'رقم مشترك' } })
    .expect(409);
  await post(ownerPath, clinic.cookie, 'patch')
    .send({ version: 0, data: { ...owner, address: 'عنوان اصطناعي' } })
    .expect(200);
  const mk = (name: string) =>
    post(root + '/animals', clinic.cookie)
      .send({
        requestKey: randomUUID(),
        owner: detail.ownerId,
        animal: { species: 'sheep', animalName: name },
      })
      .expect(201);
  const batch = await Promise.all([mk(''), mk('خروف اصطناعي')]);
  expect(new Set([a.body.animalNumber, ...batch.map((r) => r.body.animalNumber)]).size).toBe(3);
  expect((await get(ownerPath, clinic.cookie).expect(200)).body._count.animals).toBe(3);

  const first = await post(animalPath + '/weights', clinic.cookie)
    .send({ weight: '1.25', unit: 'kg', measurementDate: '2026-01-01' })
    .expect(201);
  const second = await post(animalPath + '/weights', clinic.cookie)
    .send({ weight: '1499.5', unit: 'g', measurementDate: '2026-02-01' })
    .expect(201);
  expect(first.body.grams).toBe('1250');
  expect(second.body.grams).toBe('1499.5');
  await post(animalPath + '/weights', clinic.cookie)
    .send({
      weight: '1500',
      unit: 'g',
      measurementDate: '2026-02-01',
      correctionOfId: second.body.id,
    })
    .expect(201);
  expect(
    (await get(animalPath + '/weights', clinic.cookie).expect(200)).body.rows.map(
      (row: { grams: string }) => row.grams,
    ),
  ).toEqual(['1500', '1250']);
  await post(animalPath + '/medical', clinic.cookie, 'patch')
    .send({ version: 0, data: { alerts: 'تنبيه اصطناعي', reproductiveStatus: 'notPregnant' } })
    .expect(200);

  const image =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2WQAAAAASUVORK5CYII=';
  const picture = await post(animalPath + '/attachments', clinic.cookie)
    .send({
      kind: 'photo',
      avatar: true,
      file: { filename: 'vet.png', mime: 'image/png', contentBase64: image },
    })
    .expect(201);
  await get(animalPath + '/attachments/' + picture.body.id + '?avatar=1', clinic.cookie).expect(
    200,
  );
  await get(animalPath + '/attachments/' + picture.body.id, entities.ClinicOS.cookie).expect(403);
  await post(animalPath + '/attachments', clinic.cookie)
    .send({
      kind: 'medical',
      file: { filename: 'false.pdf', mime: 'application/pdf', contentBase64: image },
    })
    .expect(400);
  const document = await post(animalPath + '/attachments', clinic.cookie)
    .send({
      kind: 'passport',
      file: {
        filename: 'vet.pdf',
        mime: 'application/pdf',
        contentBase64: Buffer.from('%PDF-1.4\n%%EOF').toString('base64'),
      },
    })
    .expect(201);
  await get(animalPath + '/attachments/' + document.body.id, clinic.cookie).expect(200);

  const target = await post(root + '/owners', clinic.cookie)
    .send({
      requestKey: randomUUID(),
      data: { ...owner, fullName: 'مالك جديد صناعي', confirmDuplicate: true },
    })
    .expect(201);
  const transfer = () =>
    post(animalPath + '/ownership', clinic.cookie).send({
      version: 1,
      owner: target.body.id,
      transferDate: '2026-03-01',
    });
  const attempts = await Promise.all([transfer(), transfer()]);
  expect(attempts.map((r) => r.status).sort()).toEqual([201, 409]);
  expect((await get(animalPath + '/ownership', clinic.cookie).expect(200)).body.rows).toHaveLength(
    2,
  );
  expect((await get(animalPath, clinic.cookie).expect(200)).body).toMatchObject({
    ownerId: target.body.id,
    medical: { alerts: 'تنبيه اصطناعي' },
  });
  await post(animalPath + '/status', clinic.cookie, 'patch')
    .send({ version: 2, status: 'deceased', deathDate: '2026-04-01', deathCause: 'سبب موثق صناعي' })
    .expect(200);
  await post(animalPath + '/status', clinic.cookie, 'patch')
    .send({ version: 3, status: 'archived' })
    .expect(200);
  await post(animalPath + '/status', clinic.cookie, 'patch')
    .send({ version: 4, status: 'active' })
    .expect(200, { id: a.body.id, status: 'deceased' });
  await post(ownerPath, clinic.cookie, 'patch').send({ version: 1, archived: true }).expect(200);
  await post(ownerPath, clinic.cookie, 'patch').send({ version: 2, archived: false }).expect(200);

  const team = (await get('organizations/' + clinic.id + '/roles', clinic.cookie).expect(200)).body;
  async function staff(roleKey: string) {
    const user = (
      await service.db.user.create({
        data: { name: 'فريق بيطري تجريبي', username: randomUUID(), passwordHash: 'test' },
      })
    ).id;
    const roleId = team.find((r: { systemKey: string }) => r.systemKey === roleKey).id;
    const membership = await service.db.membership.create({
      data: { organizationId: clinic.id, userId: user, roleId },
    });
    await service.db.membershipBranch.create({
      data: { organizationId: clinic.id, branchId: branch, membershipId: membership.id },
    });
    return 'clinicos_session=' + (await service.newSession(user));
  }
  const reception = await staff('receptionist'),
    doctor = await staff('doctor');
  const receptionRecord = (await get(animalPath, reception).expect(200)).body;
  expect(receptionRecord).not.toHaveProperty('medical');
  expect(receptionRecord).not.toHaveProperty('deathCause');
  await get(animalPath + '/weights', reception).expect(403);
  await get(animalPath + '/attachments/' + document.body.id, reception).expect(403);
  await get(animalPath + '/attachments/' + picture.body.id + '?avatar=1', reception).expect(200);
  await get(animalPath + '/ownership', reception).expect(403);
  await get(animalPath + '/weights', doctor).expect(200);
  await post(animalPath + '/medical', doctor, 'patch')
    .send({ version: 5, data: { alerts: 'مراجعة طبيب صناعية' } })
    .expect(200);
  const otherBranch = (
    await service.db.branch.findMany({
      where: { organizationId: clinic.id, id: { not: branch } },
      select: { id: true },
    })
  )[0].id;
  await get(root.replace(branch, otherBranch) + '/animals/' + a.body.id, reception).expect(403);
  await get(animalPath, entities.ClinicOS.cookie).expect(403);
  await get('organizations/' + clinic.id + '/clinic/' + branch + '/patients', clinic.cookie).expect(
    403,
  );
  await post(animalPath + '/attachments/' + document.body.id, clinic.cookie, 'delete')
    .send({})
    .expect(200);
  await get(animalPath + '/attachments/' + document.body.id, clinic.cookie).expect(404);
});

it('books VetOS batches atomically, serializes daily numbers and scopes reception by branch', async () => {
  const clinic = entities.VetOS;
  const branch = (await get('vet/clinics', clinic.cookie).expect(200)).body[0].branchId;
  const root = 'vet/' + clinic.id + '/branches/' + branch;
  const details = { day: today, time: null, doctorId: null, visitType: 'initial' };
  const newAnimal = (animalName: string) => ({ kind: 'new', animal: { animalName, species: 'cat' }, details });
  const postBooking = (data: unknown) => post(root + '/appointments', clinic.cookie).send(data);
  const booking = {
    requestKey: randomUUID(),
    owner: { fullName: 'Synthetic queue owner', phone: '07700001234' },
    items: [newAnimal('Synthetic queue cat 1'), newAnimal('Synthetic queue cat 2')],
  };
  const [created, replay] = await Promise.all([postBooking(booking), postBooking(booking)]);
  expect(created.status).toBe(201);
  expect(replay.status).toBe(201);
  expect(replay.body).toEqual(created.body);
  expect(created.body.rows.map(({ number }: { number: number }) => number).sort()).toEqual([1, 2]);
  await postBooking({ ...booking, items: [newAnimal('Changed animal')] }).expect(409);
  const schedule = (await get(root + '/appointments?q=' + encodeURIComponent('٠٧٧٠٠٠٠١٢٣٤'), clinic.cookie).expect(200)).body;
  expect(schedule.rows).toHaveLength(2);
  expect(schedule.totals).toEqual({ booked: 2, waiting: 0, inProgress: 0, completed: 0 });
  const [first, second] = schedule.rows;
  const duplicate = await Promise.all([
    postBooking({
      requestKey: randomUUID(), owner: first.ownerId,
      items: [{ kind: 'existing', animalId: first.animalId, details }],
    }),
    postBooking({
      requestKey: randomUUID(), owner: first.ownerId, items: [newAnimal('Synthetic queue cat 3')],
    }),
  ]);
  expect(duplicate.map(({ status }) => status)).toEqual([409, 201]);
  expect(duplicate[1].body.rows[0].number).toBe(3);
  const brokenOwner = 'Rollback owner ' + suffix;
  await postBooking({
    requestKey: randomUUID(), owner: { fullName: brokenOwner, phone: '07700001235' },
    items: [newAnimal('Rollback cat'), { kind: 'existing', animalId: first.animalId, details }],
  }).expect(404);
  expect(await service.db.animalOwner.count({ where: { branchId: branch, fullName: brokenOwner } })).toBe(0);

  const change = (id: string, version: number, action: string) =>
    post(root + '/appointments/' + id, clinic.cookie, 'patch').send({ version, action });
  await change(first.id, first.version, 'call').expect(409);
  await change(first.id, first.version, 'arrive').expect(200);
  await change(first.id, first.version, 'cancel').expect(409);
  await change(first.id, 1, 'call').expect(200);
  await change(first.id, 2, 'call').expect(200);
  await change(second.id, 0, 'arrive').expect(200);
  await change(second.id, 1, 'call').expect(200);
  const waiting = (await get(root + '/appointments/waiting', clinic.cookie).expect(200)).body;
  expect(waiting).toHaveLength(2);
  expect(Object.keys(waiting[0]).sort()).toEqual(['calledAt', 'number']);
  await post(root + '/appointments/' + first.id, clinic.cookie, 'patch')
    .send({ version: 3, action: 'complete' }).expect(400);
  await get(root + '/appointments', ordinary).expect(403);
  const pharmacy = 'clinicos_session=' + (await service.newSession(entities.PharmaOS.userId));
  await get(root + '/appointments', pharmacy).expect(403);
  const other = (await get('vet/clinics', clinic.cookie).expect(200)).body[1];
  const otherRoot = 'vet/' + clinic.id + '/branches/' + other.branchId;
  await get(otherRoot + '/appointments?entry=' + first.id, clinic.cookie)
    .expect(200).expect(({ body }) => expect(body.rows).toEqual([]));
  await post(otherRoot + '/appointments/' + first.id, clinic.cookie, 'patch')
    .send({ version: 3, action: 'cancel' }).expect(404);
});

it('opens parallel veterinary drafts, protects snapshots and completes a visit once', async () => {
  const clinic = entities.VetOS;
  const branch = (await get('vet/clinics', clinic.cookie).expect(200)).body[0].branchId;
  const root = 'vet/' + clinic.id + '/branches/' + branch;
  const baseBooking = { day: today, time: null, doctorId: null, visitType: 'initial' };
  const booking = await post(root + '/appointments', clinic.cookie).send({
    requestKey: randomUUID(),
    owner: { fullName: 'Synthetic owner of clinical visits', phone: '07700003333' },
    items: [
      { kind: 'new', animal: { species: 'cat', animalName: 'Clinical kitten' }, details: baseBooking },
      { kind: 'new', animal: { species: 'cattle', animalName: 'Clinical cow' }, details: { ...baseBooking, visitType: 'pregnancy' } },
    ],
  }).expect(201);
  for (const { id } of booking.body.rows) await post(root + '/appointments/' + id, clinic.cookie, 'patch')
    .send({ version: 0, action: 'arrive' }).expect(200);

  const [a, b] = booking.body.rows;
  const open = (id: string) => post(root + '/appointments/' + id + '/visit', clinic.cookie).send({}).expect(201);
  const [first, replay, second] = await Promise.all([open(a.id), open(a.id), open(b.id)]);
  expect(first.body.id).toBe(replay.body.id);
  expect(first.body.id).not.toBe(second.body.id);
  const cow = [first.body, second.body].find((row) => row.definition.species === 'cattle');
  expect(cow.definition.addons).toContain('reproduction');
  const editing = root + '/visits/' + first.body.id;
  const answers = {
    vet_complaint: 'Fictional symptom', vet_vomiting: 'unknown',
    vet_weight: { value: 1200, unit: 'g' },
    vet_followUpDate: addDays(today, 3),
    vet_followUpReason: 'Synthetic follow-up',
  };
  const save = { version: 0, requestKey: randomUUID(), answers };
  await post(editing, clinic.cookie, 'patch').send(save).expect(200, { version: 1 });
  await post(editing, clinic.cookie, 'patch').send(save).expect(200, { version: 1 });
  await post(editing, clinic.cookie, 'patch').send({ ...save, requestKey: randomUUID() }).expect(409);
  const additional = await post(editing + '/addons', clinic.cookie, 'patch')
    .send({ version: 1, addons: ['dermatology'] }).expect(200);
  expect(additional.body.answers).toEqual(answers);
  expect(additional.body.definition.addons).toContain('dermatology');
  const command = { version: 2, requestKey: randomUUID() };
  const finish = () => post(editing + '/complete', clinic.cookie).send(command).expect(201);
  const [completed, completedRetry] = await Promise.all([finish(), finish()]);
  expect(completed.body.weightRecordId).toBe(completedRetry.body.weightRecordId);
  expect(await service.db.animalWeightRecord.count({ where: { animalId: first.body.animalId } })).toBe(1);
  await get(root + '/appointments?entry=' + a.id, clinic.cookie).expect(({ body }) => {
    expect(body.rows[0]).toMatchObject({ status: 'completed', followUpDay: answers.vet_followUpDate });
  });
  await get(editing, ordinary).expect(403);
  const settings = await get(root + '/visit-templates', clinic.cookie).expect(200);
  await post(root + '/visit-templates', clinic.cookie, 'patch')
    .send({ ...settings.body, defaultAddons: ['prevention'] }).expect(200);
  await get(editing, clinic.cookie).expect(({ body }) => {
    expect(body.definition.settings.version).toBe(first.body.definition.settings.version);
  });
  await post(editing + '/corrections', clinic.cookie)
    .send({ version: 3, requestKey: randomUUID(), reason: 'Synthetic correction', answers: { ...answers, vet_complaint: 'Corrected symptom' } })
    .expect(201);
  const revisions = (await get(editing + '/revisions', clinic.cookie).expect(200)).body;
  expect(revisions.map((row: { answers: typeof answers }) => row.answers.vet_complaint))
    .toEqual(['Corrected symptom', 'Fictional symptom']);

  const role = await service.db.role.findUniqueOrThrow({
    where: { organizationId_systemKey: { organizationId: clinic.id, systemKey: 'receptionist' } },
  });
  const receptionist = await service.db.user.create({ data: {
    name: 'Synthetic veterinary receptionist', username: 'vet-receptionist-' + suffix,
    passwordHash: await hashPassword('testpass'),
  } });
  await service.db.membership.create({ data: {
    userId: receptionist.id, organizationId: clinic.id, roleId: role.id,
    branches: { create: { branchId: branch } },
  } });
  const frontDesk = 'clinicos_session=' + (await service.newSession(receptionist.id));
  await get(root + '/appointments', frontDesk).expect(200);
  await get(editing, frontDesk).expect(403);
  await get(root + '/work-queue', frontDesk).expect(403);
  const doctorTab = randomUUID(), receptionTab = randomUUID();
  await post(root + '/intercom', clinic.cookie).send({ type: 'sync', tab: doctorTab, ready: true }).expect(201);
  await post(root + '/intercom', frontDesk).send({ type: 'sync', tab: receptionTab, ready: true }).expect(201);
  const call = randomUUID();
  await post(root + '/intercom', clinic.cookie).send({ type: 'start', tab: doctorTab, call }).expect(201)
    .expect(({ body }) => expect(body.code).toBe('ok'));
  await post(root + '/intercom', clinic.cookie).send({ type: 'stop', tab: doctorTab, call }).expect(201);
  await post(root + '/intercom', frontDesk).send({ type: 'start', tab: receptionTab, call: randomUUID() }).expect(201)
    .expect(({ body }) => expect(body.code).toBe('ok'));
});

it('records prevention, replaces reminder schedules and limits certificate verification data', async () => {
  const clinic = entities.VetOS;
  const branch = (await get('vet/clinics', clinic.cookie).expect(200)).body[0].branchId;
  const root = 'vet/' + clinic.id + '/branches/' + branch;
  const animal = (await post(root + '/records/animals', clinic.cookie).send({
    requestKey: randomUUID(),
    owner: { fullName: 'Synthetic prevention owner', phone: '07700005555' },
    animal: { animalName: 'Synthetic prevention animal', species: 'cat' },
  }).expect(201)).body;
  const plan = {
    requestKey: randomUUID(), animalId: animal.id, product: 'Synthetic vaccine', kind: 'vaccine',
    source: 'scheduled', day: addDays(today, 7),
  };
  const planned = (await post(root + '/prevention', clinic.cookie).send(plan).expect(201)).body;
  expect(planned.state).toBe('scheduled');
  const reminders = (eventId: string, status: string) => service.db.vetPreventionReminder.count({
    where: { organizationId: clinic.id, branchId: branch, eventId, status },
  });
  expect(await reminders(planned.id, 'pending_configuration')).toBe(5);
  await post(root + '/prevention', clinic.cookie).send(plan).expect(201)
    .expect(({ body }) => expect(body.id).toBe(planned.id));
  const change = { requestKey: randomUUID(), action: 'postpone', version: 0, reason: 'Synthetic delay', day: addDays(today, 14) };
  await post(root + '/prevention/' + planned.id, clinic.cookie, 'patch').send(change).expect(200)
    .expect(({ body }) => expect(body.state).toBe('postponed'));
  await post(root + '/prevention/' + planned.id, clinic.cookie, 'patch').send(change).expect(200);
  expect(await reminders(planned.id, 'pending_configuration')).toBe(5);
  expect(await reminders(planned.id, 'cancelled')).toBe(5);
  const administration = (await post(root + '/prevention', clinic.cookie).send({
    ...plan, requestKey: randomUUID(), source: 'administered', day: today, nextDay: addDays(today, 30),
    supersedesId: planned.id, amount: '0.5', unit: 'mL', route: 'Synthetic route', lot: 'SYN-010',
  }).expect(201)).body;
  expect(await reminders(planned.id, 'pending_configuration')).toBe(0);
  const next = await service.db.vetPreventionEvent.findFirstOrThrow({
    where: { supersedesId: administration.id, source: 'scheduled' },
  });
  expect(await reminders(next.id, 'pending_configuration')).toBe(5);
  const endpoint = root + '/prevention/' + administration.id + '/certificates';
  const certificate = (await post(endpoint, clinic.cookie).send({ requestKey: randomUUID() }).expect(201)).body;
  const verification = '/api/vet/certificates/' + certificate.verificationToken;
  const response = await request(app.getHttpServer()).get(verification).expect(200);
  expect(response.body).toEqual({
    clinic: expect.any(String), serial: certificate.serial,
    revision: 1, issuedAt: certificate.issuedAt, valid: true,
  });
  await post(root + '/prevention/certificates/' + certificate.id, clinic.cookie, 'patch')
    .send({ reason: 'Synthetic revocation' }).expect(200);
  await request(app.getHttpServer()).get(verification).expect(({ body }) => expect(body.valid).toBe(false));
  await post(endpoint, clinic.cookie).send({ requestKey: randomUUID(), reason: 'Synthetic corrected certificate' })
    .expect(201).expect(({ body }) => expect(body.revision).toBe(2));
  const record = await get(root + '/records/animals/' + animal.id, clinic.cookie).expect(200);
  await post(root + '/records/animals/' + animal.id + '/status', clinic.cookie, 'patch')
    .send({ status: 'deceased', deathDate: today, version: record.body.version }).expect(200);
  expect(await reminders(next.id, 'pending_configuration')).toBe(0);
  await get(root + '/prevention', ordinary).expect(403);
});

it('tracks veterinary test results and approved prescriptions with stable revisions', async () => {
  const clinic = entities.VetOS;
  const branch = (await get('vet/clinics', clinic.cookie).expect(200)).body[0].branchId;
  const root = 'vet/' + clinic.id + '/branches/' + branch;
  const booking = await post(root + '/appointments', clinic.cookie).send({
    requestKey: randomUUID(), owner: { fullName: 'Synthetic diagnostics owner', phone: '07700007777' },
    items: [{
      kind: 'new', animal: { species: 'cat', animalName: 'Synthetic diagnosis cat' },
      details: { visitType: 'initial', day: today, time: null, doctorId: null },
    }],
  }).expect(201);
  const appointment = booking.body.rows[0].id;
  await post(root + '/appointments/' + appointment, clinic.cookie, 'patch')
    .send({ version: 0, action: 'arrive' }).expect(200);
  const visit = (await post(root + '/appointments/' + appointment + '/visit', clinic.cookie).send({}).expect(201)).body;
  const order = { requestKey: randomUUID(), visitId: visit.id, tests: ['CBC', 'ALT'], sample: 'Synthetic sample' };
  const asked = (await post(root + '/exams', clinic.cookie).send(order).expect(201)).body;
  await post(root + '/exams', clinic.cookie).send(order).expect(201, asked);
  await post(root + '/exams', clinic.cookie).send({ ...order, requestKey: randomUUID() }).expect(409);
  const exams = (await get(root + '/visits/' + visit.id + '/exams', clinic.cookie).expect(200)).body;
  const alt = exams.find((exam: { test: string }) => exam.test === 'ALT');
  const path = root + '/exams/' + alt.id;
  const result = { reportDay: today, report: 'Synthetic report',
    measurements: [{ name: 'ALT', value: '4.25', unit: 'U/L', reference: 'Synthetic lab reference' }], attachments: [],
  };
  const receive = { action: 'receive', version: 0, requestKey: randomUUID(), result };
  await post(path, clinic.cookie, 'patch').send({
    ...receive, result: { ...result, attachments: [randomUUID()] },
  }).expect(400);
  await post(path, clinic.cookie, 'patch').send(receive).expect(200);
  await post(path, clinic.cookie, 'patch').send(receive).expect(200);
  await get(root + '/exam-notices', clinic.cookie).expect(({ body }) => {
    expect(body.visitIds).toContain(visit.id);
  });
  await post(path, clinic.cookie, 'patch').send({ action: 'review', version: 1, requestKey: randomUUID() }).expect(200);
  await get(root + '/exam-notices', clinic.cookie).expect(({ body }) => {
    expect(body.visitIds).not.toContain(visit.id);
  });
  await get(root + '/visits/' + visit.id + '/exams', ordinary).expect(403);

  const rx = root + '/visits/' + visit.id + '/prescription';
  const prescribed = {
    version: 0, requestKey: randomUUID(), instructions: 'Synthetic instructions for owner',
    lines: [{ drug: 'Synthetic drug', dose: '0.5', doseUnit: 'mL', route: 'Synthetic route',
      frequency: 'Synthetic frequency', duration: 'Synthetic duration', quantity: '2', quantityUnit: 'mL',
      withdrawal: { lastGivenAt: today + 'T00:00:00Z', milk: null, eggs: null, meat: { duration: 0, unit: 'days', source: 'Synthetic reference' } },
    }],
  };
  await post(rx, clinic.cookie, 'patch').send(prescribed).expect(200);
  const approval = { version: 1, requestKey: randomUUID() };
  await post(rx + '/approve', clinic.cookie).send(approval).expect(201);
  await post(rx + '/approve', clinic.cookie).send(approval).expect(201);
  const printed = (await get(rx, clinic.cookie).expect(200)).body;
  expect(printed.revisions).toHaveLength(1);
  expect(printed.revisions[0].snapshot.lines[0].withdrawalEnds).toEqual({ meat: today + 'T00:00:00.000Z' });
  await post(rx, clinic.cookie, 'patch').send({ ...prescribed, version: 2, requestKey: randomUUID() }).expect(409);
  await post(rx + '/correct', clinic.cookie)
    .send({ version: 2, reason: 'Synthetic correction', requestKey: randomUUID() }).expect(201);
  await get(rx, clinic.cookie).expect(({ body }) => {
    expect(body.revisions).toHaveLength(1);
    expect(body.status).toBe('draft');
  });
  await post(root + '/dose-calculation', clinic.cookie)
    .send({ weight: '250', weightUnit: 'g', perKg: '8', doseUnit: 'mg', dosesPerDay: 2, inputBasis: 'perDay' })
    .expect(201, { weightKg: '0.25', doseUnit: 'mg', perDose: '1', daily: '2' });
});

it('dispenses veterinary stock by expiry under concurrency and returns the same lots', async () => {
  const clinic = entities.VetOS;
  const branch = (await get('vet/clinics', clinic.cookie).expect(200)).body[0].branchId;
  const root = 'vet/' + clinic.id + '/branches/' + branch;
  const item = (await post(root + '/stock/items', clinic.cookie).send({
    requestKey: randomUUID(), sku: 'SYN-STOCK', name: 'Synthetic stock product', category: 'vaccine', unit: 'mL',
  }).expect(201)).body.id;
  const move = (data: Record<string, unknown>) => post(root + '/stock/movements', clinic.cookie)
    .send({ itemId: item, requestKey: randomUUID(), ...data });
  for (const [lot, offset] of [['later', 60], ['earlier', 30]] as const) {
    await move({ action: 'receive', lot, quantity: '3', expiry: addDays(today, offset), unitCostIqd: 100 }).expect(201);
  }
  const competing = await Promise.all([1, 2].map(() => move({ action: 'dispense', quantity: '4', reason: 'Synthetic dispense' })));
  expect(competing.map((row) => row.status).sort()).toEqual([201, 409]);
  const dispense = competing.find((row) => row.status === 201)!.body;
  expect(dispense.allocations.map((row: { lot: { lot: string }; delta: string }) => [row.lot.lot, row.delta]))
    .toEqual(expect.arrayContaining([['earlier', '-3'], ['later', '-1']]));
  await move({ action: 'return', movementId: dispense.id, reason: 'Synthetic return' }).expect(201);
  await move({ action: 'return', movementId: dispense.id, reason: 'Second return' }).expect(409);
  await get(root + '/stock?q=SYN-STOCK', clinic.cookie).expect(({ body }) => expect(body.rows[0].available).toBe('6'));
  const animal = (await post(root + '/records/animals', clinic.cookie).send({
    requestKey: randomUUID(), owner: { fullName: 'Synthetic vaccine stock owner', phone: '07700009999' },
    animal: { animalName: 'Synthetic stock cat', species: 'cat' },
  }).expect(201)).body.id;
  const prevention = {
    requestKey: randomUUID(), animalId: animal, source: 'administered', kind: 'vaccine', day: today,
    product: 'Synthetic stock product', stockItemId: item, amount: '1', unit: 'mL', lot: 'earlier', route: 'Synthetic route',
  };
  await post(root + '/prevention', clinic.cookie).send({ ...prevention, lot: 'unknown' }).expect(409);
  expect(await service.db.vetPreventionEvent.count({ where: { animalId: animal } })).toBe(0);
  await post(root + '/prevention', clinic.cookie).send(prevention).expect(201);
  await post(root + '/prevention', clinic.cookie).send(prevention).expect(201);
  await get(root + '/stock?q=SYN-STOCK', clinic.cookie).expect(({ body }) => expect(body.rows[0].available).toBe('5'));
  await get(root + '/stock', ordinary).expect(403);
});

it('keeps veterinary surgical rooms and cages exclusive and records discharge once', async () => {
  const clinic = entities.VetOS;
  const branch = (await get('vet/clinics', clinic.cookie).expect(200)).body[0].branchId;
  const root = 'vet/' + clinic.id + '/branches/' + branch;
  async function createAnimal(name: string, phone: string) {
    return (await post(root + '/records/animals', clinic.cookie).send({
      requestKey: randomUUID(), owner: { fullName: name + ' owner', phone },
      animal: { species: 'cat', animalName: name },
    }).expect(201)).body.id;
  }
  const first = await createAnimal('Synthetic surgical animal', '07701551111');
  const second = await createAnimal('Synthetic second surgical animal', '07701551112');
  const now = Date.now();
  const ts = (minutes: number) => new Date(now + minutes * 60000).toISOString();
  const create = (animalId: string) => post(root + '/surgeries', clinic.cookie).send({
    requestKey: randomUUID(), animalId, operation: 'Synthetic procedure', room: 'Room A',
    startsAt: ts(60), minutes: 50, priority: 'routine', estimatedIqd: 50000, reason: 'Test reason',
  }).expect(201);
  const [caseOne, caseTwo] = await Promise.all([create(first),create(second)]);
  const surgery = (id: string, version: number, data: Record<string,unknown>) =>
    post(root + '/surgeries/' + id, clinic.cookie, 'patch').send({ version, requestKey: randomUUID(), ...data });
  const compete = await Promise.all([caseOne,caseTwo].map((row) =>
    surgery(row.body.id,0,{ action:'transition',status:'scheduled' })));
  expect(compete.map(({status})=>status).sort()).toEqual([200,409]);
  const open = compete.find(({status})=>status===200)!.body.id;
  await surgery(open,1,{action:'transition',status:'preparation'}).expect(200);
  await surgery(open,2,{action:'transition',status:'ready'}).expect(409);
  await surgery(open,2,{action:'consent',signer:'Synthetic signer',signedAt:ts(-1),risks:'Synthetic risks',alternatives:'Synthetic alternatives',estimatedIqd:50000}).expect(200);
  await surgery(open,3,{action:'assessment',history:'Synthetic history',findings:'Synthetic findings',risks:'Synthetic assessment',decision:'Synthetic decision'}).expect(200);
  await surgery(open,4,{action:'transition',status:'ready'}).expect(200);

  const cage = (await post(root + '/cages', clinic.cookie).send({
    number:'SYN-1',kind:'Synthetic cage',size:'Medium',location:'Test wing',priceIqd:15000,
  }).expect(201)).body.id;
  const hold = (animalId: string) => post(root + '/admissions', clinic.cookie).send({
    requestKey: randomUUID(), animalId, cageId:cage, startsAt:ts(-2), expectedEnd:ts(90), reason:'Synthetic admission',
  });
  const reserve = await Promise.all([hold(first),hold(second)]);
  expect(reserve.map(({status})=>status).sort()).toEqual([201,409]);
  const admission = reserve.find(({status})=>status===201)!.body.id;
  const care = (data: Record<string,unknown>)=>post(root + '/admissions/' + admission,clinic.cookie,'patch').send(data);
  await care({requestKey:randomUUID(),version:0,action:'admit'}).expect(200);
  await care({requestKey:randomUUID(),version:1,action:'task',title:'Synthetic scheduled care',dueAt:ts(10),category:'care'}).expect(200);
  const details = (await get(root+'/admissions/'+admission,clinic.cookie).expect(200)).body;
  const taskId=details.events.find((event:{action:string})=>event.action==='task').id;
  await care({requestKey:randomUUID(),version:2,action:'done',taskId,doneAt:ts(0)}).expect(200);
  const discharge={requestKey:randomUUID(),version:3,action:'discharge',report:'Synthetic discharge'};
  await care(discharge).expect(200).expect(({body})=>expect(body.finalIqd).toBe(15000));
  await care(discharge).expect(200).expect(({body})=>expect(body.dischargedAt).not.toBeNull());
  await get(root + '/cages',clinic.cookie).expect(({body})=>expect(body.find((row:{id:string})=>row.id===cage).state).toBe('cleaning'));
  await get(root + '/surgeries/'+open,ordinary).expect(403);
});

it('moves counted herds atomically and records field production and offspring', async () => {
  const clinic=entities.VetOS;
  const branch=(await get('vet/clinics',clinic.cookie).expect(200)).body[0].branchId;
  const root='vet/'+clinic.id+'/branches/'+branch;
  const settings=(await get(root,clinic.cookie).expect(200)).body.settings;
  await post(root+'/settings',clinic.cookie,'patch').send({...settings,farmsEnabled:false}).expect(200);
  await get(root+'/farms',clinic.cookie).expect(403);
  const current=(await get(root,clinic.cookie).expect(200)).body.settings;
  await post(root+'/settings',clinic.cookie,'patch').send({...current,farmsEnabled:true}).expect(200);
  const mother=(await post(root+'/records/animals',clinic.cookie).send({
    requestKey:randomUUID(),owner:{fullName:'Synthetic farm owner',phone:'07701445555'},
    animal:{animalName:'Synthetic ewe',species:'sheep',sex:'female'},
  }).expect(201)).body.id;
  const owner=(await get(root+'/records/animals/'+mother,clinic.cookie).expect(200)).body.owner.id;
  const farm=(await post(root+'/farms',clinic.cookie).send({
    requestKey:randomUUID(),ownerId:owner,number:'SYN-1',name:'Synthetic farm',manager:'Synthetic manager',address:'Synthetic address',
  }).expect(201)).body.id;
  const herd=async (code:string)=>(await post(root+'/herds',clinic.cookie).send({
    requestKey:randomUUID(),farmId:farm,code,name:code,species:'sheep',pen:'Synthetic pen',mode:'counted',
  }).expect(201)).body.id;
  const [first,second]=await Promise.all([herd('H1'),herd('H2')]);
  const motion=(data:Record<string,unknown>)=>post(root+'/herds/movements',clinic.cookie).send({
    requestKey:randomUUID(),farmId:farm,herdId:first,day:today,reason:'Synthetic herd movement',...data,
  });
  await motion({version:0,action:'purchase',count:10}).expect(201);
  const transfers=await Promise.all([1,2].map(()=>motion({version:1,action:'transfer',count:7,targetHerdId:second})));
  expect(transfers.map(({status})=>status).sort()).toEqual([201,409]);
  expect((await service.db.vetHerd.findUniqueOrThrow({where:{id:first}})).headcount).toBe(3);
  expect((await service.db.vetHerd.findUniqueOrThrow({where:{id:second}})).headcount).toBe(7);
  await motion({version:2,action:'death',count:4}).expect(409);
  await post(root+'/farm-events',clinic.cookie).send({requestKey:randomUUID(),farmId:farm,action:'production',day:today,
    metric:'milk',value:'2.25',unit:'L',herdId:first}).expect(201);
  const visit={requestKey:randomUUID(),farmId:farm,action:'visit',day:today,location:'Synthetic farm',reason:'Synthetic check',
    examined:3,procedures:'Synthetic care',feeIqd:40000,transportIqd:10000};
  await post(root+'/farm-events',clinic.cookie).send(visit).expect(201);
  await post(root+'/farm-events',clinic.cookie).send(visit).expect(201);
  const pregnancy=(await post(root+'/reproduction',clinic.cookie).send({
    requestKey:randomUUID(),animalId:mother,day:today,reference:'Synthetic veterinary reference',event:'pregnancy',
  }).expect(201)).body;
  const birth={requestKey:randomUUID(),version:0,action:'birth',day:today,method:'Synthetic birth',live:2,dead:0,
    motherStatus:'Synthetic recovery',createOffspring:true};
  await post(root+'/reproduction/'+pregnancy.id,clinic.cookie,'patch').send(birth).expect(200);
  await post(root+'/reproduction/'+pregnancy.id,clinic.cookie,'patch').send(birth).expect(200);
  expect(await service.db.animal.count({where:{ownerId:owner,species:'sheep'}})).toBe(3);
  await get(root+'/farms/'+farm+'/events?action=production',clinic.cookie).expect(({body})=>expect(body.rows).toHaveLength(1));
  await get(root+'/farms',ordinary).expect(403);
});

it('settles veterinary invoices in IQD and reconciles shifts without billing a source twice', async () => {
  const clinic=entities.VetOS;
  const branch=(await get('vet/clinics',clinic.cookie).expect(200)).body[0].branchId;
  const root='vet/'+clinic.id+'/branches/'+branch;
  const farm=await service.db.vetFarm.findFirstOrThrow({where:{organizationId:clinic.id,branchId:branch,number:'SYN-1'}});
  const visit=await service.db.vetFarmEvent.findFirstOrThrow({where:{farmId:farm.id,action:'visit'}});
  const row={
    requestKey:randomUUID(),ownerId:farm.ownerId,farmId:farm.id,day:today,
    lines:[
      {label:'Synthetic visit invoice',category:'field',quantity:'1',unitPriceIqd:40000,source:{kind:'farm_visit',id:visit.id}},
      {label:'Synthetic fractional supplies',category:'supplies',quantity:'1.5',unitPriceIqd:101},
    ],
  };
  const invoice=await post(root+'/invoices',clinic.cookie).send(row).expect(201);
  expect(invoice.body.totalIqd).toBe(40152);
  await post(root+'/invoices',clinic.cookie).send(row).expect(201).expect(({body})=>expect(body.id).toBe(invoice.body.id));
  await post(root+'/invoices',clinic.cookie).send({...row,requestKey:randomUUID()}).expect(409);
  const change=(data:Record<string,unknown>)=>post(root+'/invoices/'+invoice.body.id,clinic.cookie,'patch').send(data);
  await change({requestKey:randomUUID(),version:0,action:'issue'}).expect(200);
  await change({requestKey:randomUUID(),version:1,action:'pay',amountIqd:10000,method:'cash'}).expect(409);
  const shift=(await post(root+'/cash-shifts',clinic.cookie).send({requestKey:randomUUID(),openingIqd:5000}).expect(201)).body;
  const payment={requestKey:randomUUID(),version:1,action:'pay',amountIqd:10000,method:'cash'};
  await change(payment).expect(200);
  await change(payment).expect(200);
  await change({requestKey:randomUUID(),version:2,action:'pay',amountIqd:40000,method:'card'}).expect(409);
  await change({requestKey:randomUUID(),version:2,action:'pay',amountIqd:5000,method:'card'}).expect(200);
  await change({requestKey:randomUUID(),version:3,action:'refund',amountIqd:2000,method:'cash',notes:'Synthetic refund'}).expect(200);
  await post(root+'/expenses',clinic.cookie).send({
    requestKey:randomUUID(),title:'Synthetic electricity expense',category:'electricity',method:'cash',amountIqd:1500,
  }).expect(201);
  const closing={requestKey:randomUUID(),version:0,actualCashIqd:11500};
  const endpoint=root+'/cash-shifts/'+shift.id+'/close';
  await post(endpoint,clinic.cookie).send(closing).expect(201).expect(({body})=>{
    expect(body).toMatchObject({expectedCashIqd:'11500',actualCashIqd:'11500',differenceIqd:'0'});
  });
  await post(endpoint,clinic.cookie).send(closing).expect(201);
  await post(root+'/cash-shifts/'+shift.id+'/correct',clinic.cookie).send({
    requestKey:randomUUID(),version:1,actualCashIqd:11525,reason:'Synthetic closing recount',
  }).expect(201).expect(({body})=>expect(body.differenceIqd).toBe('25'));
  const reports=(await get(root+'/reports?from='+today+'&to='+today+'&compare=1',clinic.cookie).expect(200)).body;
  expect(reports.branches.length).toBeGreaterThan(1);
  expect(reports.branches.find((row:{branchId:string})=>row.branchId===branch).financial)
    .toMatchObject({received:15000,refunded:2000,expenses:1500,netCash:11500});
  await get(root+'/invoices/'+invoice.body.id,ordinary).expect(403);
  await get(root+'/reports',ordinary).expect(403);
});
