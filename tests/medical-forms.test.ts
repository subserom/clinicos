import {
  specialtyTemplates,
  specialtyPreviewValues,
} from '../packages/contracts/src/specialty-templates';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
import { requireTestDatabaseURL } from './test-database';
import { baghdadDay } from '../packages/config/src/clinic-time';
import * as c from '../packages/contracts/src/medical-forms';
let app: INestApplication,
  s: ClinicService,
  owner: string,
  other: string,
  doctor: string,
  secretary: string,
  org: string,
  branch: string,
  root: string,
  doctorId: string;
const suffix = randomUUID(),
  today = baghdadDay();
const call = (method: 'get' | 'post' | 'patch', path: string, body?: unknown, cookie = owner) =>
  request(app.getHttpServer())
    [method](path)
    .set('Cookie', cookie)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1')
    .send(body);
const definition = (label = 'ضغط الدم') =>
  c.medicalFormSchema.parse({
    schemaVersion: 1,
    title: 'نموذج صناعي',
    fields: [
      {
        id: 'reason',
        label: 'سبب الزيارة المخصص',
        type: 'long_text',
        legacyKey: 'reason',
        required: true,
      },
      { id: 'pressure', label, type: 'measurement', units: ['mmHg'], required: true },
      { id: 'comment', label: 'ملاحظة صناعية', type: 'short_text' },
    ],
  });
async function custom(b = branch, def = definition()) {
  const base = `/api/organizations/${org}/clinic/${b}`;
  const t = (
    await call('post', base + '/medical-forms/templates', {
      name: 'قالب صناعي',
      definition: def,
    }).expect(201)
  ).body;
  const published = (
    await call('post', base + '/medical-forms/versions/' + t.version.id + '/publish', {
      revision: 0,
    }).expect(201)
  ).body;
  const assigned = (
    await call('post', base + '/medical-forms/assignments', { versionId: published.id }).expect(201)
  ).body;
  return { base, t, published, assigned };
}
async function visit(
  customized = true,
  def = definition(),
  builtin?: (typeof specialtyTemplates)[number],
) {
  const b = await s.db.branch.create({
    data: { organizationId: org, name: 'Forms ' + randomUUID(), address: 'Synthetic' },
  });
  const base = `/api/organizations/${org}/clinic/${b.id}`;
  const { clinicName, branchName, branchId, organizationId, ...profile } = (
    await call('get', base + '/profile').expect(200)
  ).body;
  await call('patch', base + '/profile', {
    ...profile, ...(builtin ? { specialty: builtin.name } : {}), workdays: [0, 1, 2, 3, 4, 5, 6],
  }).expect(200);
  if (builtin) {
    const ownerMember = await s.db.membership.findFirstOrThrow({
      where: { organizationId: org, role: { systemKey: 'owner' } },
    });
    for (const doctor of [null, ownerMember.userId])
      await call('post', base + '/medical-forms/assignments', {
        versionId: builtin.versionId, specialty: builtin.code, doctorId: doctor,
      }).expect(201);
  }
  const form = customized && !builtin ? await custom(b.id, def) : null;
  const p = (
    await call('post', base + '/patients', { name: 'مراجع صناعي', phone: '07000000000' }).expect(
      201,
    )
  ).body;
  const q = (
    await call('post', base + '/queue', { patientId: p.id, day: today, walkIn: true }).expect(201)
  ).body;
  const v = (
    await call(
      'post',
      base + '/queue/' + q.id + '/start',
      form ? { formAssignmentId: form.assigned.id } : builtin ? { useDefaultForm: true } : {},
    ).expect(201)
  ).body;
  return { base, b, p, q, v, form };
}
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', requireTestDatabaseURL());
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('APP_ORIGIN', 'http://localhost:3000');
  vi.stubEnv('COOKIE_SECURE', 'false');
  vi.stubEnv('DEV_DEMO_ACCESS', 'false');
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  s = app.get(ClinicService);
  owner =
    'clinicos_session=' +
    (await s.register({
      name: 'Synthetic forms owner',
      username: 'form-owner-' + suffix,
      password: 'testpass',
      organizationName: 'Synthetic forms',
      branchName: 'Main',
    }));
  other =
    'clinicos_session=' +
    (await s.register({
      name: 'Synthetic other',
      username: 'form-other-' + suffix,
      password: 'testpass',
      organizationName: 'Other',
      branchName: 'Main',
    }));
  const me = (await call('get', '/api/auth/me')).body;
  org = me.workspaces[0].id;
  branch = me.workspaces[0].branches[0].id;
  root = `/api/organizations/${org}/clinic/${branch}`;
  for (const key of ['doctor', 'receptionist']) {
    const user = await s.db.user.create({
      data: {
        name: key,
        username: key + '-form-' + suffix,
        passwordHash: await hashPassword('testpass'),
      },
    });
    const role = await s.db.role.findUniqueOrThrow({
      where: { organizationId_systemKey: { organizationId: org, systemKey: key } },
    });
    const m = await s.db.membership.create({
      data: { organizationId: org, userId: user.id, roleId: role.id, organizationWide: false },
    });
    await s.db.membershipBranch.create({
      data: { organizationId: org, membershipId: m.id, branchId: branch },
    });
    const cookie =
      'clinicos_session=' +
      (await s.login({ username: user.username, password: 'testpass' }, 'forms-' + key));
    if (key === 'doctor') {
      doctor = cookie;
      doctorId = user.id;
    } else secretary = cookie;
  }
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
describe('medical forms schemas', () => {
  it('validates every safe field type and structured answer', () => {
    const d = c.medicalFormSchema.parse({
      schemaVersion: 1,
      title: 'All fields',
      fields: [
        { id: 'short', label: 'Short', type: 'short_text' },
        { id: 'long', label: 'Long', type: 'long_text' },
        { id: 'num', label: 'Number', type: 'number' },
        { id: 'date', label: 'Date', type: 'date' },
        { id: 'time', label: 'Time', type: 'time' },
        ...(['select', 'multi_select', 'radio'] as const).map((type) => ({
          id: type,
          label: type,
          type,
          options: [{ value: 'yes', label: 'Yes' }],
        })),
        { id: 'check', label: 'Check', type: 'checkbox', required: true },
        { id: 'measure', label: 'Measure', type: 'measurement', units: ['kg'] },
        { id: 'vitals', label: 'Vitals', type: 'vitals', metrics: ['pulse', 'oxygen'] },
        {
          id: 'rows',
          label: 'Rows',
          type: 'repeating_table',
          columns: [{ id: 'item', label: 'Item', type: 'short_text', required: true }],
        },
        { id: 'note', label: 'Section', type: 'note', text: 'Plain text only' },
        { id: 'file', label: 'Attachment', type: 'attachment' },
        {
          id: 'widget',
          label: 'Custom',
          type: 'custom',
          widget: 'segmented',
          options: [{ value: 'low', label: 'Low' }],
        },
      ],
    });
    const values = {
      short: 'text',
      long: '<script>not executable</script>',
      num: 2,
      date: today,
      time: '10:15',
      select: 'yes',
      multi_select: ['yes'],
      radio: 'yes',
      check: false,
      measure: { value: 70, unit: 'kg' },
      vitals: { pulse: 70, oxygen: 98 },
      rows: [{ item: 'synthetic' }],
      file: randomUUID(),
      widget: 'low',
    };
    expect(c.valuesSchema(d, true).safeParse(values).success).toBe(true);
    expect(c.valuesSchema(d).safeParse({ ...values, num: 'two' }).success).toBe(false);
    expect(
      c.valuesSchema(d).safeParse({ ...values, measure: { value: 70, unit: 'invalid' } }).success,
    ).toBe(false);
    expect(c.valuesSchema(d).safeParse({ ...values, unexpected: 'code' }).success).toBe(false);
  });
  it.each([
    { id: 'script', label: 'Code', type: 'custom', widget: 'javascript', code: 'alert(1)' },
    { id: 'constructor', label: 'Reserved', type: 'short_text' },
    { id: 'range', label: 'Bad', type: 'number', min: 10, max: 1 },
    {
      id: 'table',
      label: 'Nested',
      type: 'repeating_table',
      columns: [{ id: 'nested', label: 'Bad', type: 'repeating_table', columns: [] }],
    },
  ])('rejects unsafe or unsupported schema %#', (field) => {
    expect(
      c.medicalFormSchema.safeParse({ schemaVersion: 1, title: 'Unsafe', fields: [field] }).success,
    ).toBe(false);
  });
  it('allows incomplete drafts but enforces required table/vital values at completion', () => {
    const d = c.medicalFormSchema.parse({
      schemaVersion: 1,
      title: 'Required',
      fields: [
        {
          id: 'table',
          label: 'Table',
          type: 'repeating_table',
          required: true,
          columns: [{ id: 'text', label: 'Required text', type: 'short_text', required: true }],
        },
        { id: 'vitals', label: 'Vitals', type: 'vitals', required: true, metrics: ['pulse'] },
      ],
    });
    expect(c.valuesSchema(d).safeParse({ table: [{}], vitals: {} }).success).toBe(true);
    expect(c.valuesSchema(d, true).safeParse({ table: [{}], vitals: {} }).success).toBe(false);
  });
});
describe('scoped medical forms API and persistence', () => {
  it('exposes immutable built-ins and permits cloning without editing the original', async () => {
    const rows = (await call('get', root + '/medical-forms/templates').expect(200)).body;
    expect(rows.some((t: any) => t.id === c.generalTemplateId)).toBe(true);
    await call('patch', root + '/medical-forms/versions/' + c.generalVersionId, {
      revision: 0,
      definition: definition(),
    }).expect(403);
    const clone = (
      await call('post', root + '/medical-forms/templates/' + c.generalTemplateId + '/clone', {
        name: 'Clinic copy',
        versionId: c.generalVersionId,
      }).expect(201)
    ).body;
    expect(clone.builtInKey).toBeNull();
    expect(clone.version.status).toBe('draft');
    expect(clone.version.definition).toEqual(c.generalMedicalForm);
    await expect(
      s.db.medicalFormVersion.update({
        where: { id: c.generalVersionId },
        data: { definition: {} },
      }),
    ).rejects.toThrow();
  });
  it('denies secretary, another tenant, another branch and non-editor doctors', async () => {
    const { t, published } = await custom();
    await call('get', root + '/medical-forms/templates', undefined, secretary).expect(403);
    await call(
      'post',
      root + '/medical-forms/templates',
      { name: 'Forbidden', definition: definition() },
      doctor,
    ).expect(403);
    await call('get', root + '/medical-forms/versions/' + published.id, undefined, other).expect(
      403,
    );
    const b = await s.db.branch.create({
      data: { organizationId: org, name: 'Other ' + randomUUID() },
    });
    await call(
      'get',
      `/api/organizations/${org}/clinic/${b.id}/medical-forms/versions/${published.id}`,
    ).expect(404);
    await call(
      'get',
      `/api/organizations/${org}/clinic/${b.id}/medical-forms/templates`,
      undefined,
      doctor,
    ).expect(403);
    await call('post', `/api/organizations/${org}/clinic/${b.id}/medical-forms/assignments`, {
      versionId: published.id,
    }).expect(404);
    await call(
      'post',
      root + '/medical-forms/templates/' + t.id + '/versions',
      { sourceVersionId: published.id },
      doctor,
    ).expect(403);
  });
  it('persists only an authorized personal preference and scopes patient history', async () => {
    const { assigned } = await custom();
    await call('patch', root + '/medical-forms/preference', { assignmentId: assigned.id }).expect(
      200,
    );
    expect(
      (await call('get', root + '/medical-forms/preference').expect(200)).body.assignmentId,
    ).toBe(assigned.id);
    await call('patch', root + '/medical-forms/preference', { assignmentId: randomUUID() }).expect(
      404,
    );
    await call('get', root + '/medical-forms/preference', undefined, secretary).expect(403);
    const x = await visit(false);
    const h = (await call('get', x.base + '/visits/' + x.v.id + '/patient-history').expect(200))
      .body;
    expect(h.total).toBe(1);
    expect(h.rows[0].id).toBe(x.v.id);
    await call(
      'get',
      x.base + '/visits/' + x.v.id + '/patient-history',
      undefined,
      secretary,
    ).expect(403);
    await call('get', root + '/visits/' + x.v.id + '/patient-history').expect(404);
  });
  it.each(specialtyTemplates)(
    'persists the $code specialty through the existing visit engine',
    async (t) => {
      const builtin = await s.db.medicalFormTemplate.findUniqueOrThrow({
        where: { id: t.templateId },
      });
      const released = await s.db.medicalFormVersion.findUniqueOrThrow({
        where: { id: t.versionId },
      });
      expect(builtin.groupKey).toBe(t.group);
      expect(builtin.specialtyKey).toBe(t.code);
      expect(released.status).toBe('published');
      expect(released.definition).toEqual(t.definition);
      const x = await visit(true, t.definition, t);
      const endpoint = x.base + '/visits/' + x.v.id + '/medical-form';
      const initial = (await call('get', endpoint).expect(200)).body;
      expect(initial.form.versionId).toBe(t.versionId);
      const saved = (
        await call('patch', endpoint, {
          revision: 0,
          visitVersion: 0,
          values: specialtyPreviewValues[t.code] || { reason: 'معاينة صناعية' },
        }).expect(200)
      ).body;
      expect(saved.form.definitionSnapshot).toEqual(t.definition);
      await call('post', x.base + '/visits/' + x.v.id + '/complete', {
        version: saved.visitVersion,
      }).expect(201);
      expect((await call('get', endpoint).expect(200)).body.form.definitionSnapshot).toEqual(
        initial.form.definitionSnapshot,
      );
    },
  );
  it('validates private image pairs and preserves longitudinal pediatric points by visit', async () => {
    const derm = specialtyTemplates.find((t) => t.code === 'dermatologyCosmetics')!,
      x = await visit(true, derm.definition),
      endpoint = x.base + '/visits/' + x.v.id + '/medical-form';
    await call('patch', endpoint, {
      revision: 0,
      visitVersion: 0,
      values: { beforeAfter: { beforeId: crypto.randomUUID(), afterId: null, note: '' } },
    }).expect(400);
    const pdf = (
      await call('post', x.base + '/patients/' + x.p.id + '/attachments', {
        filename: 'synthetic.pdf',
        mime: 'application/pdf',
        contentBase64: Buffer.from('%PDF-1.4\nSynthetic').toString('base64'),
      }).expect(201)
    ).body;
    await call('patch', endpoint, {
      revision: 0,
      visitVersion: 0,
      values: { beforeAfter: { beforeId: pdf.id, afterId: null, note: '' } },
    }).expect(400);
    const unrelated = (
      await call('post', x.base + '/patients', {
        name: 'صورة مريض صناعي آخر',
        phone: '07000000001',
      }).expect(201)
    ).body;
    const foreignImage = (
      await call('post', x.base + '/patients/' + unrelated.id + '/attachments', {
        filename: 'other-synthetic.png',
        mime: 'image/png',
        contentBase64:
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l4cAAAAASUVORK5CYII=',
      }).expect(201)
    ).body;
    await call('patch', endpoint, {
      revision: 0,
      visitVersion: 0,
      values: { beforeAfter: { beforeId: foreignImage.id, afterId: null, note: '' } },
    }).expect(400);
    const peds = specialtyTemplates.find((t) => t.code === 'pediatrics')!,
      p = await visit(true, peds.definition),
      old = p.base + '/visits/' + p.v.id + '/medical-form';
    const saved = (
      await call('patch', old, {
        revision: 0,
        visitVersion: 0,
        values: specialtyPreviewValues.pediatrics,
      }).expect(200)
    ).body;
    await call('post', p.base + '/visits/' + p.v.id + '/complete', {
      version: saved.visitVersion,
    }).expect(201);
    const q = (
      await call('post', p.base + '/queue', { patientId: p.p.id, day: today, walkIn: true }).expect(
        201,
      )
    ).body;
    const next = (
      await call('post', p.base + '/queue/' + q.id + '/start', {
        formAssignmentId: p.form!.assigned.id,
      }).expect(201)
    ).body;
    const current = (await call('get', p.base + '/visits/' + next.id + '/medical-form').expect(200))
      .body;
    expect(current.growthHistory).toEqual(specialtyPreviewValues.pediatrics.growth);
    expect((await call('get', old).expect(200)).body.growthHistory).toEqual([]);
    expect((await call('get', old).expect(200)).body.form.values.growth).toEqual(
      specialtyPreviewValues.pediatrics.growth,
    );
  });
  it('enforces psychiatry grants through schemas, legacy visits, lists, history and export', async () => {
    const t = specialtyTemplates.find((t) => t.code === 'psychiatry')!;
    const catalog = (
      await call('get', root + '/medical-forms/templates', undefined, doctor).expect(200)
    ).body;
    expect(catalog.some((v: any) => v.id === t.templateId)).toBe(false);
    await call('get', root + '/medical-forms/versions/' + t.versionId, undefined, doctor).expect(
      403,
    );
    const clone = (
      await call('post', root + '/medical-forms/templates/' + t.templateId + '/clone', {
        name: 'نسخة نفسية صناعية',
        versionId: t.versionId,
      }).expect(201)
    ).body;
    const { confidentiality, ...downgraded } = t.definition;
    await call('patch', root + '/medical-forms/versions/' + clone.version.id, {
      revision: 0,
      definition: downgraded,
    }).expect(400);
    await call('post', root + '/medical-forms/assignments', {
      versionId: t.versionId,
      doctorId,
    }).expect(403);
    const x = await visit(true, t.definition),
      endpoint = x.base + '/visits/' + x.v.id + '/medical-form';
    // Grant this branch to the synthetic doctor; then isolate mental permission from branch scope.
    const m = await s.db.membership.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: org, userId: doctorId } },
    });
    await s.db.membershipBranch.create({
      data: { organizationId: org, membershipId: m.id, branchId: x.b.id },
    });
    const saved = (
      await call('patch', endpoint, {
        revision: 0,
        visitVersion: 0,
        values: { reason: 'سر نفسي صناعي', psychiatricHistory: 'تاريخ نفسي صناعي' },
      }).expect(200)
    ).body;
    const body = {
      version: saved.visitVersion,
      reason: 'سبب نفسي خاص',
      examination: '',
      diagnosis: 'تشخيص نفسي خاص',
      plan: '',
      prescription: 'وصفة خاصة صناعية',
      followUpPeriod: '',
      followUpDay: null,
      materials: [],
    };
    await call('patch', x.base + '/visits/' + x.v.id, body).expect(200);
    for (const path of [
      endpoint,
      x.base + '/visits/' + x.v.id,
      x.base + '/visits/' + x.v.id + '/patient-history',
    ])
      await call('get', path, undefined, doctor).expect(403);
    const list = (await call('get', x.base + '/visits', undefined, doctor).expect(200)).body;
    expect(list.some((v: any) => v.id === x.v.id)).toBe(false);
    const patient = (
      await call('get', x.base + '/patients/' + x.p.id, undefined, doctor).expect(200)
    ).body;
    expect(patient.visits).toHaveLength(0);
    expect(
      JSON.stringify((await call('get', x.base + '/queue', undefined, doctor).expect(200)).body),
    ).not.toContain('سر نفسي');
    const role = await s.db.role.findUniqueOrThrow({
      where: { organizationId_systemKey: { organizationId: org, systemKey: 'doctor' } },
    });
    await s.db.role.update({
      where: { id: role.id },
      data: { permissions: [...role.permissions, 'clinical.mental.read'] },
    });
    try {
      await call('get', endpoint, undefined, doctor).expect(200);
      await call(
        'patch',
        endpoint,
        { revision: 1, visitVersion: 2, values: { reason: 'غير مسموح' } },
        doctor,
      ).expect(403);
      await call('patch', x.base + '/visits/' + x.v.id, { ...body, version: 2 }, doctor).expect(
        403,
      );
      await call('post', x.base + '/visits/' + x.v.id + '/complete', { version: 2 }, doctor).expect(
        403,
      );
    } finally {
      await s.db.role.update({ where: { id: role.id }, data: { permissions: role.permissions } });
    }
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
    await expect(
      s.db.visit.update({ where: { id: x.v.id }, data: { mentalHealth: false } }),
    ).rejects.toThrow();
  });
  it('applies a branch specialty change and keeps an older specialty snapshot stable', async () => {
    const t = specialtyTemplates.find((t) => t.code === 'dentistry')!,
      x = await visit(true, t.definition);
    const { clinicName, branchName, branchId, organizationId, ...p } = (
      await call('get', x.base + '/profile').expect(200)
    ).body;
    await call('patch', x.base + '/profile', { ...p, specialty: 'dentistry' }).expect(200);
    await call('patch', x.base + '/medical-forms/assignments/' + x.form!.assigned.id, {
      revision: 0,
      specialty: 'dentistry',
    }).expect(200);
    const old = (await call('get', x.base + '/visits/' + x.v.id + '/medical-form').expect(200))
      .body;
    const next = (
      await call('post', x.base + '/medical-forms/templates/' + x.form!.t.id + '/versions', {
        sourceVersionId: x.form!.published.id,
      }).expect(201)
    ).body;
    await call('patch', x.base + '/medical-forms/versions/' + next.id, {
      revision: 0,
      definition: { ...t.definition, title: 'أسنان إصدار جديد' },
    }).expect(200);
    await call('post', x.base + '/medical-forms/versions/' + next.id + '/publish', {
      revision: 1,
    }).expect(201);
    await call('patch', x.base + '/medical-forms/assignments/' + x.form!.assigned.id, {
      revision: 1,
      versionId: next.id,
    }).expect(200);
    await call('patch', x.base + '/profile', {
      ...p,
      specialty: 'nephrology',
      version: p.version + 1,
    }).expect(200);
    expect(
      (await call('get', x.base + '/medical-forms/assignments?available=1').expect(200)).body,
    ).toHaveLength(0);
    expect(
      (await call('get', x.base + '/visits/' + x.v.id + '/medical-form').expect(200)).body.form
        .definitionSnapshot,
    ).toEqual(old.form.definitionSnapshot);
    const saved = await call('patch', x.base + '/visits/' + x.v.id + '/medical-form', {
      revision: old.form.revision, visitVersion: old.visitVersion,
      values: { reason: 'استمرار الزيارة السابقة', teeth: [] },
    }).expect(200);
    expect(saved.body.form.definitionSnapshot).toEqual(old.form.definitionSnapshot);
  });
  it('rejects invalid JSON schema, stale draft edits and modifications of published versions', async () => {
    await call('post', root + '/medical-forms/templates', {
      name: 'Bad',
      definition: { ...definition(), javascript: 'alert(1)' },
    }).expect(400);
    const t = (
      await call('post', root + '/medical-forms/templates', {
        name: 'Versioned',
        definition: definition(),
      }).expect(201)
    ).body;
    const edits = await Promise.all([
      call('patch', root + '/medical-forms/versions/' + t.version.id, {
        revision: 0,
        definition: definition('الأول'),
      }),
      call('patch', root + '/medical-forms/versions/' + t.version.id, {
        revision: 0,
        definition: definition('الثاني'),
      }),
    ]);
    expect(edits.map((r) => r.status).sort()).toEqual([200, 409]);
    await call('post', root + '/medical-forms/versions/' + t.version.id + '/publish', {
      revision: 1,
    }).expect(201);
    await call('patch', root + '/medical-forms/versions/' + t.version.id, {
      revision: 2,
      definition: definition(),
    }).expect(409);
    await expect(s.db.medicalFormVersion.delete({ where: { id: t.version.id } })).rejects.toThrow();
  });
  it('uses only assignments permitted for this doctor and validates specialty and doctor membership', async () => {
    const { published, assigned } = await custom();
    await call('patch', root + '/medical-forms/assignments/' + assigned.id, {
      revision: 0,
      doctorId: doctorId,
    }).expect(200);
    const available = (
      await call('get', root + '/medical-forms/assignments?available=1', undefined, doctor).expect(
        200,
      )
    ).body;
    expect(available.some((a: any) => a.id === assigned.id)).toBe(true);
    const owners = (await call('get', root + '/medical-forms/assignments?available=1').expect(200))
      .body;
    expect(owners.some((a: any) => a.id === assigned.id)).toBe(false);
    await call('post', root + '/medical-forms/assignments', {
      versionId: published.id,
      doctorId: randomUUID(),
    }).expect(400);
    await call('post', root + '/medical-forms/assignments', {
      versionId: published.id,
      specialty: 'another-specialty',
    }).expect(400);
    const { clinicName, branchName, branchId, organizationId, ...profile } = (
      await call('get', root + '/profile')
    ).body;
    await call('patch', root + '/profile', { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] }).expect(
      200,
    );
    const p = (
      await call('post', root + '/patients', {
        name: 'Assignment patient',
        phone: '07000000000',
      }).expect(201)
    ).body;
    const q = (
      await call('post', root + '/queue', { patientId: p.id, day: today, walkIn: true }).expect(201)
    ).body;
    await call('post', root + '/queue/' + q.id + '/start', {
      formAssignmentId: assigned.id,
    }).expect(403);
    expect(await s.db.visit.count({ where: { queueId: q.id } })).toBe(0);
    const started = (
      await call(
        'post',
        root + '/queue/' + q.id + '/start',
        { formAssignmentId: assigned.id },
        doctor,
      ).expect(201)
    ).body;
    const role = await s.db.role.findUniqueOrThrow({
      where: { organizationId_systemKey: { organizationId: org, systemKey: 'doctor' } },
    });
    await s.db.role.update({
      where: { id: role.id },
      data: { permissions: role.permissions.filter((p) => p !== 'forms.use') },
    });
    try {
      await call(
        'patch',
        root + '/visits/' + started.id + '/medical-form',
        { revision: 0, visitVersion: 0, values: { reason: 'Denied' } },
        doctor,
      ).expect(403);
      await call(
        'patch',
        root + '/visits/' + started.id,
        {
          version: 0,
          reason: 'Denied',
          examination: '',
          diagnosis: '',
          plan: '',
          prescription: '',
          followUpPeriod: '',
          followUpDay: null,
          materials: [],
        },
        doctor,
      ).expect(403);
      expect((await s.db.visit.findUniqueOrThrow({ where: { id: started.id } })).reason).toBe('');
    } finally {
      await s.db.role.update({ where: { id: role.id }, data: { permissions: role.permissions } });
    }
  });
  it('pins a snapshot, supports versioned answers, rejects bad values and keeps old meanings after publication', async () => {
    const x = await visit(),
      endpoint = x.base + '/visits/' + x.v.id + '/medical-form';
    const initial = (await call('get', endpoint).expect(200)).body;
    await call('patch', endpoint, {
      revision: initial.form.revision,
      visitVersion: initial.visitVersion,
      values: { pressure: { value: 'bad', unit: 'mmHg' } },
    }).expect(400);
    const saved = (
      await call('patch', endpoint, {
        revision: 0,
        visitVersion: 0,
        values: { reason: 'سبب صناعي', pressure: { value: 120, unit: 'mmHg' } },
      }).expect(200)
    ).body;
    await call('patch', endpoint, {
      revision: 0,
      visitVersion: 0,
      values: { reason: 'stale' },
    }).expect(409);
    const next = (
      await call('post', x.base + '/medical-forms/templates/' + x.form!.t.id + '/versions', {
        sourceVersionId: x.form!.published.id,
      }).expect(201)
    ).body;
    await call('patch', x.base + '/medical-forms/versions/' + next.id, {
      revision: 0,
      definition: definition('ضغط بمعنى جديد'),
    }).expect(200);
    await call('post', x.base + '/medical-forms/versions/' + next.id + '/publish', {
      revision: 1,
    }).expect(201);
    await call('patch', x.base + '/medical-forms/assignments/' + x.form!.assigned.id, {
      revision: 0,
      versionId: next.id,
    }).expect(200);
    const historical = (await call('get', endpoint).expect(200)).body;
    expect(historical.form.definitionSnapshot).toEqual(initial.form.definitionSnapshot);
    expect(historical.form.versionId).toBe(x.form!.published.id);
    expect(historical.form.values.reason).toBe('سبب صناعي');
    const merged = (
      await call('patch', endpoint, {
        revision: saved.form.revision,
        visitVersion: saved.visitVersion,
        values: { comment: 'إضافة بدون مسح' },
      }).expect(200)
    ).body;
    expect(merged.form.values.reason).toBe('سبب صناعي');
    await call('post', x.base + '/visits/' + x.v.id + '/complete', {
      version: merged.visitVersion,
    }).expect(201);
    await call('patch', endpoint, {
      revision: merged.form.revision,
      visitVersion: merged.visitVersion + 1,
      values: { reason: 'forbidden' },
    }).expect(409);
    await expect(
      s.db.visitMedicalForm.update({ where: { visitId: x.v.id }, data: { values: {} } }),
    ).rejects.toThrow();
    await expect(
      s.db.visitMedicalForm.update({
        where: { visitId: x.v.id },
        data: { definitionSnapshot: {} },
      }),
    ).rejects.toThrow();
  });
  it('enforces required fields before completion and denies clinical answers to reception', async () => {
    const x = await visit();
    await call('post', x.base + '/visits/' + x.v.id + '/complete', { version: 0 }).expect(400);
    await call('get', x.base + '/visits/' + x.v.id + '/medical-form', undefined, secretary).expect(
      403,
    );
    await call(
      'patch',
      x.base + '/visits/' + x.v.id + '/medical-form',
      { revision: 0, visitVersion: 0, values: {} },
      secretary,
    ).expect(403);
  });
  it('synchronizes the default form with legacy Visit drafts and preserves ordinary completion', async () => {
    const x = await visit(false);
    await call('patch', x.base + '/visits/' + x.v.id, {
      version: 0,
      reason: 'السبب القديم',
      examination: 'فحص قديم',
      diagnosis: 'تشخيص قديم',
      plan: 'خطة',
      prescription: 'وصفة',
      followUpPeriod: 'أسبوع',
      followUpDay: null,
      materials: [],
    }).expect(200);
    const form = (await call('get', x.base + '/visits/' + x.v.id + '/medical-form').expect(200))
      .body;
    expect(form.form.templateId).toBe(c.generalTemplateId);
    expect(form.form.values.reason).toBe('السبب القديم');
    const saved = (
      await call('patch', x.base + '/visits/' + x.v.id + '/medical-form', {
        revision: form.form.revision,
        visitVersion: form.visitVersion,
        values: { diagnosis: 'تصحيح مسودة' },
      }).expect(200)
    ).body;
    const v = (await call('get', x.base + '/visits/' + x.v.id).expect(200)).body;
    expect(v.reason).toBe('السبب القديم');
    expect(v.diagnosis).toBe('تصحيح مسودة');
    await call('post', x.base + '/visits/' + x.v.id + '/complete', {
      version: saved.visitVersion,
    }).expect(201);
  });
  it('validates attachment references against the same tenant, branch and patient', async () => {
    const def = c.medicalFormSchema.parse({
      schemaVersion: 1,
      title: 'Attachments',
      fields: [{ id: 'file', label: 'مرفق', type: 'attachment' }],
    });
    const x = await visit(true, def),
      endpoint = x.base + '/visits/' + x.v.id + '/medical-form';
    await call('patch', endpoint, {
      revision: 0,
      visitVersion: 0,
      values: { file: randomUUID() },
    }).expect(400);
    const foreign = await s.db.clinicalAttachment.create({
      data: {
        organizationId: org,
        branchId: branch,
        patientId: (
          await s.db.patient.create({
            data: { organizationId: org, branchId: branch, fileNumber: 900, name: 'Other patient' },
          })
        ).id,
        filename: 'other.pdf',
        mime: 'application/pdf',
        contentBase64: 'JVBERg==',
        uploadedBy: x.v.doctorId,
      },
    });
    await call('patch', endpoint, {
      revision: 0,
      visitVersion: 0,
      values: { file: foreign.id },
    }).expect(400);
    const own = (
      await call('post', x.base + '/patients/' + x.p.id + '/attachments', {
        filename: 'synthetic.pdf',
        mime: 'application/pdf',
        contentBase64: Buffer.from('%PDF-1.4\nSynthetic only').toString('base64'),
      }).expect(201)
    ).body;
    const saved = (
      await call('patch', endpoint, {
        revision: 0,
        visitVersion: 0,
        values: { file: own.id },
      }).expect(200)
    ).body;
    expect(saved.form.values.file).toBe(own.id);
  });
  it('provides stable read-only compatibility for legacy completed visits lacking an engine row', async () => {
    const x = await visit(false);
    const q = await s.db.queueEntry.create({
      data: {
        organizationId: org,
        branchId: x.b.id,
        patientId: x.p.id,
        day: today,
        number: 2,
        status: 'completed',
      },
    });
    const old = await s.db.visit.create({
      data: {
        organizationId: org,
        branchId: x.b.id,
        patientId: x.p.id,
        queueId: q.id,
        doctorId: x.v.doctorId,
        doctorName: 'Synthetic legacy',
        reason: 'Legacy reason',
        diagnosis: 'Legacy diagnosis',
        completedAt: new Date(),
        completedDay: today,
      },
    });
    x.v = old;
    const read = (await call('get', x.base + '/visits/' + x.v.id + '/medical-form').expect(200))
      .body;
    expect(read.legacy).toBe(true);
    expect(read.form.definitionSnapshot).toEqual(c.generalMedicalForm);
    expect(read.form.values.reason).toBe('Legacy reason');
    await call('patch', x.base + '/visits/' + x.v.id + '/medical-form', {
      revision: 0,
      visitVersion: 0,
      values: { reason: 'changed' },
    }).expect(409);
  });
});
