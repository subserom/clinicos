import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../apps/api/src/app';
import { ClinicService } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
import { requireTestDatabaseURL } from './test-database';
import { baghdadDay } from '../packages/config/src/clinic-time';
import * as c from '../packages/contracts/src/clinical-documents';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import PrescriptionLines from '../apps/web/app/clinic/prescription-lines';
import PrintSheet from '../apps/web/app/clinic/print-sheet';
import { LocalAttachmentStorage } from '../apps/api/src/storage/local';
import { ClinicalService } from '../apps/api/src/clinic-service';
let app: INestApplication,
  s: ClinicService,
  owner: string,
  other: string,
  doctor: string,
  secretary: string,
  noPermission: string,
  org: string,
  branch: string,
  doctorId: string;
const suffix = randomUUID();
const call = (method: 'get' | 'post' | 'patch', path: string, body?: unknown, cookie = owner) =>
  request(app.getHttpServer())
    [method](path)
    .set('Cookie', cookie)
    .set('Origin', 'http://localhost:3000')
    .set('X-Clinicos-CSRF', '1')
    .send(body);
const item = (name = 'دواء صناعي فقط') => ({
  id: randomUUID(),
  name,
  form: 'شكل مسجل',
  strength: 'تركيز مسجل',
  dose: 'جرعة كتبها الطبيب للاختبار',
  frequency: 'تكرار مسجل',
  duration: 'مدة مسجلة',
  instructions: 'تعليمات صناعية',
});
const key = () => randomUUID();
async function visit(mental = false) {
  const b = await s.db.branch.create({
      data: { organizationId: org, name: 'Documents ' + key(), address: 'Synthetic' },
    }),
    base = `/api/organizations/${org}/clinic/${b.id}`;
  const { clinicName, branchName, branchId, organizationId, ...profile } = (
    await call('get', base + '/profile').expect(200)
  ).body;
  await call('patch', base + '/profile', { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] }).expect(
    200,
  );
  const p = (
    await call('post', base + '/patients', {
      name: 'مراجع وصفة صناعي',
      phone: '07000000000',
    }).expect(201)
  ).body;
  const q = (
    await call('post', base + '/queue', {
      patientId: p.id,
      day: baghdadDay(),
      walkIn: true,
    }).expect(201)
  ).body;
  const assignment = mental
    ? (
        await call('post', base + '/medical-forms/assignments', {
          versionId: '00000000-0000-4000-8000-000000001217',
        }).expect(201)
      ).body
    : null;
  const v = (
    await call(
      'post',
      base + '/queue/' + q.id + '/start',
      assignment ? { formAssignmentId: assignment.id } : {},
    ).expect(201)
  ).body;
  return { b, base, p, v, url: base + '/visits/' + v.id };
}
async function complete(x: Awaited<ReturnType<typeof visit>>, legacy = 'وصفة نصية قديمة صناعية') {
  const saved = (
    await call('patch', x.url, {
      version: 0,
      reason: 'كشف صناعي',
      examination: '',
      diagnosis: '',
      plan: '',
      prescription: legacy,
      followUpPeriod: '',
      followUpDay: null,
      materials: [],
    }).expect(200)
  ).body;
  await call('post', x.url + '/complete', { version: saved.version }).expect(201);
}
async function order(
  x: Awaited<ReturnType<typeof visit>>,
  kind: keyof typeof c.orderKinds = 'lab',
) {
  return (
    await call('post', x.url + '/orders', {
      requestKey: key(),
      kind,
      title: 'فحص صناعي ' + kind,
      details: 'تفاصيل سريرية سرية صناعية',
    }).expect(201)
  ).body;
}
async function status(x: Awaited<ReturnType<typeof visit>>, row: any, value: string, comment = '') {
  return (
    await call('patch', x.url + '/orders/' + row.id + '/status', {
      requestKey: key(),
      revision: row.revision,
      status: value,
      comment,
    }).expect(200)
  ).body;
}
async function grant(b: string) {
  const m = await s.db.membership.findUniqueOrThrow({
    where: { organizationId_userId: { organizationId: org, userId: doctorId } },
  });
  await s.db.membershipBranch.create({
    data: { organizationId: org, membershipId: m.id, branchId: b },
  });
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
  for (const name of ['owner', 'other']) {
    const cookie =
      'clinicos_session=' +
      (await s.register({
        name: 'Synthetic ' + name,
        username: name + '-doc-' + suffix,
        password: 'testpass',
        organizationName: 'Synthetic documents ' + name,
        branchName: 'Main',
      }));
    if (name === 'owner') owner = cookie;
    else other = cookie;
  }
  const me = (await call('get', '/api/auth/me')).body;
  org = me.workspaces[0].id;
  branch = me.workspaces[0].branches[0].id;
  for (const roleKey of ['doctor', 'receptionist', 'auditor']) {
    const u = await s.db.user.create({
      data: {
        name: 'Synthetic ' + roleKey,
        username: roleKey + '-doc-' + suffix,
        passwordHash: await hashPassword('testpass'),
      },
    });
    const role = await s.db.role.findUniqueOrThrow({
      where: { organizationId_systemKey: { organizationId: org, systemKey: roleKey } },
    });
    const m = await s.db.membership.create({
      data: {
        organizationId: org,
        userId: u.id,
        roleId: role.id,
        organizationWide: roleKey === 'receptionist',
      },
    });
    if (roleKey === 'doctor')
      await s.db.membershipBranch.create({
        data: { organizationId: org, membershipId: m.id, branchId: branch },
      });
    const cookie =
      'clinicos_session=' +
      (await s.login({ username: u.username, password: 'testpass' }, roleKey + suffix));
    if (roleKey === 'doctor') {
      doctor = cookie;
      doctorId = u.id;
    } else if (roleKey === 'receptionist') secretary = cookie;
    else noPermission = cookie;
  }
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});
describe('strict clinical document contracts and print compatibility', () => {
  it('accepts physician-written medication fields and rejects unknown, excessive and duplicate rows', () => {
    const a = item();
    expect(
      c.prescriptionWrite.safeParse({ requestKey: key(), revision: 0, items: [a] }).success,
    ).toBe(true);
    expect(c.prescriptionItems.safeParse([a, a]).success).toBe(false);
    expect(c.prescriptionItems.safeParse(Array.from({ length: 31 }, () => item())).success).toBe(
      false,
    );
    expect(c.prescriptionItems.safeParse([{ ...a, script: 'alert(1)' }]).success).toBe(false);
    expect(c.prescriptionItems.safeParse([{ ...a, dose: '' }]).success).toBe(false);
  });
  it('prints escaped structured Arabic fields and preserves old textual prescription', () => {
    const html = renderToStaticMarkup(
      createElement(PrescriptionLines, { items: [item('<script>synthetic</script>')] }),
    );
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('الجرعة');
    const legacy = renderToStaticMarkup(
      createElement(PrintSheet, {
        visit: {
          prescription: 'وصفة نصية تاريخية',
          doctorName: 'طبيب أصلي',
          createdAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          corrections: [],
        } as any,
        clinic: { name: 'عيادة صناعية', doctorName: 'اسم أحدث' } as any,
        patient: {
          name: 'مراجع صناعي',
          fileNumber: 1,
          ageValue: 30,
          ageUnit: 'years',
          ageRecordedOn: baghdadDay(),
        } as any,
        close: () => {},
      }),
    );
    expect(legacy).toContain('وصفة نصية تاريخية');
    expect(legacy).toContain('طبيب أصلي');
    expect(legacy).not.toContain('اسم أحدث');
  });
});
describe('scoped clinical documents and immutable history', () => {
  it('downloads legacy and metadata-backed files through the same scoped routes, with idempotent uploads', async () => {
    const x = await visit(),
      y = await visit();
    const bytes = Buffer.alloc(1024 * 1024);
    bytes.write('%PDF-1.4\nSynthetic protected attachment');
    const body = {
      filename: 'synthetic-private.pdf',
      mime: 'application/pdf',
      contentBase64: bytes.toString('base64'),
      requestKey: key(),
    };
    const modern = (
      await call('post', x.base + '/patients/' + x.p.id + '/attachments', body).expect(201)
    ).body;
    const retry = (
      await call('post', x.base + '/patients/' + x.p.id + '/attachments', body).expect(201)
    ).body;
    expect(retry.id).toBe(modern.id);
    await call('post', x.base + '/patients/' + x.p.id + '/attachments', {
      ...body,
      filename: 'changed.pdf',
    }).expect(409);
    const stored = await s.db.clinicalAttachment.findUniqueOrThrow({ where: { id: modern.id } });
    expect(stored.contentBase64).toBeNull();
    expect(stored.storageKind).toBe('local');
    expect(stored.byteSize).toBe(bytes.length);
    expect(stored.sha256).toHaveLength(64);
    const legacy = await s.db.clinicalAttachment.create({
      data: {
        organizationId: org,
        branchId: x.b.id,
        patientId: x.p.id,
        uploadedBy: doctorId,
        filename: 'legacy.pdf',
        mime: 'application/pdf',
        contentBase64: bytes.toString('base64'),
      },
    });
    await grant(x.b.id);
    for (const row of [modern, legacy]) {
      const path = x.base + '/attachments/' + row.id;
      const json = (await call('get', path + '?format=json', undefined, doctor).expect(200)).body;
      // Compare every byte without expanding a 1 MiB Buffer into a million properties.
      expect(Buffer.from(json.downloadBase64, 'base64').equals(bytes)).toBe(true);
      const raw = await call('get', path, undefined, doctor).expect(200);
      expect(Buffer.isBuffer(raw.body)).toBe(true);
      expect(raw.body.equals(bytes)).toBe(true);
      for (const cookie of [secretary, other, noPermission])
        await call('get', path, undefined, cookie).expect(403);
      await call('get', y.base + '/attachments/' + row.id).expect(404);
      // A doctor in this organization but without permission for the other branch.
      await call('get', y.base + '/attachments/' + row.id, undefined, doctor).expect(403);
    }
    expect(
      (await s.db.clinicalAttachment.findUniqueOrThrow({ where: { id: legacy.id } })).contentBase64,
    ).toBe(bytes.toString('base64'));
    const exported = (await call('post', `/api/organizations/${org}/export`, {}).expect(201)).body;
    for (const row of [modern, legacy])
      expect(
        exported.tables.clinicalAttachment.find((f: any) => f.id === row.id).contentBase64,
      ).toBe(bytes.toString('base64'));
    expect(
      (await s.db.clinicalAttachment.findUniqueOrThrow({ where: { id: modern.id } })).contentBase64,
    ).toBeNull();
  });
  it.each([false, true])(
    'keeps storage consistent when transaction acknowledgement fails (committed=%s)',
    async (committed) => {
      const x = await visit(),
        body = {
          filename: 'synthetic-commit.pdf',
          mime: 'application/pdf',
          contentBase64: Buffer.from('%PDF-1.4\nSynthetic commit only').toString('base64'),
          requestKey: key(),
        };
      const clinical = app.get(ClinicalService),
        locked = clinical.locked.bind(clinical);
      const spy = vi.spyOn(clinical, 'locked').mockImplementationOnce(async (branch, operation) => {
        if (committed) await locked(branch, operation);
        throw Error('Synthetic database acknowledgement failure');
      });
      try {
        await call('post', x.base + '/patients/' + x.p.id + '/attachments', body).expect(503);
      } finally {
        spy.mockRestore();
      }
      expect(await s.db.clinicalAttachment.count({ where: { branchId: x.b.id } })).toBe(
        committed ? 1 : 0,
      );
      const row = (
        await call('post', x.base + '/patients/' + x.p.id + '/attachments', body).expect(201)
      ).body;
      await call('get', x.base + '/attachments/' + row.id + '?format=json').expect(200);
      expect(await s.db.clinicalAttachment.count({ where: { branchId: x.b.id } })).toBe(1);
    },
  );
  it('cleans partial uploads and verification failures before committing metadata; retries succeed and activity is metadata only', async () => {
    const x = await visit(),
      bytes = Buffer.from('%PDF-1.4\nSynthetic failure case');
    const body = {
      filename: 'sensitive-filename.pdf',
      mime: 'application/pdf',
      contentBase64: bytes.toString('base64'),
      requestKey: key(),
    };
    const put = LocalAttachmentStorage.prototype.put;
    let failedKey = '';
    const spy = vi
      .spyOn(LocalAttachmentStorage.prototype, 'put')
      .mockImplementationOnce(async function (this: LocalAttachmentStorage, k, b, mime) {
        failedKey = k;
        await put.call(this, k, b, mime);
        throw Error('Synthetic provider disconnect after writing');
      });
    try {
      await call('post', x.base + '/patients/' + x.p.id + '/attachments', body).expect(503);
    } finally {
      spy.mockRestore();
    }
    expect(await s.db.clinicalAttachment.count({ where: { branchId: x.b.id } })).toBe(0);
    const storage = (await import('../apps/api/src/storage')).attachmentStorage('local');
    await expect(storage.get(failedKey)).rejects.toThrow();
    const corrupt = vi
      .spyOn(LocalAttachmentStorage.prototype, 'get')
      .mockResolvedValueOnce(Buffer.from('corrupt'));
    try {
      await call('post', x.base + '/patients/' + x.p.id + '/attachments', body).expect(503);
    } finally {
      corrupt.mockRestore();
    }
    expect(await s.db.clinicalAttachment.count({ where: { branchId: x.b.id } })).toBe(0);
    const row = (
      await call('post', x.base + '/patients/' + x.p.id + '/attachments', body).expect(201)
    ).body;
    await call('get', x.base + '/attachments/' + row.id + '?format=json').expect(200);
    const events = await s.db.auditLog.findMany({
      where: { organizationId: org, branchId: x.b.id, action: { startsWith: 'attachment.' } },
    });
    expect(events.map((e) => e.outcome).sort()).toEqual([
      'failure',
      'failure',
      'success',
      'success',
    ]);
    for (const event of events) {
      expect(event.actorId).toBe((await call('get', '/api/auth/me')).body.user.id);
      expect(event.targetId).toBeTruthy();
      expect(event.createdAt).toBeInstanceOf(Date);
      expect(JSON.stringify(event)).not.toMatch(
        /sensitive-filename|Synthetic failure|contentBase64|provider disconnect/,
      );
    }
  });
  it('freezes originals and print context at completion, appends corrections and rejects concurrent stale/replayed content', async () => {
    const x = await visit(),
      items = [item()],
      body = { requestKey: key(), revision: 0, items };
    await call('patch', x.url + '/prescription', body).expect(200);
    await call('patch', x.url + '/prescription', body).expect(200);
    await call('patch', x.url + '/prescription', { ...body, items: [item()] }).expect(409);
    await call('patch', x.url + '/prescription', { ...body, requestKey: key() }).expect(409);
    await complete(x);
    const frozen = (await call('get', x.url + '/prescription/print').expect(200)).body;
    expect(frozen.original.items).toEqual(items);
    expect(frozen.original.finalizedAt).toBeTruthy();
    expect(frozen.legacyText).toBe('وصفة نصية قديمة صناعية');
    await call('patch', x.url + '/prescription', {
      requestKey: key(),
      revision: 1,
      items: [],
    }).expect(409);
    const corrected = {
      requestKey: key(),
      revision: 1,
      items: [item('تصحيح صناعي')],
      reason: 'تصحيح موثق منفصل',
    };
    await call('post', x.url + '/prescription/corrections', corrected).expect(201);
    await call('post', x.url + '/prescription/corrections', corrected).expect(201);
    await s.db.patient.update({ where: { id: x.p.id }, data: { name: 'اسم أحدث' } });
    const after = (await call('get', x.url + '/prescription/print').expect(200)).body;
    expect(after.original).toEqual(frozen.original);
    expect(after.context.patient.name).toBe('مراجع وصفة صناعي');
    expect(after.changes.filter((v: any) => v.kind === 'correction')).toHaveLength(1);
    expect(after.revision).toBe(2);
    const exported = (await call('post', `/api/organizations/${org}/export`, {}).expect(201)).body;
    expect(exported.tables.clinicPrescription.find((r: any) => r.visitId === x.v.id).items).toEqual(
      items,
    );
    expect(
      exported.tables.clinicPrescriptionChange.filter((r: any) => r.visitId === x.v.id),
    ).toHaveLength(2);
    await expect(
      s.db.clinicPrescription.update({ where: { id: frozen.original.id }, data: { items: [] } }),
    ).rejects.toThrow();
    await expect(
      s.db.clinicPrescriptionChange.update({
        where: { id: after.changes[0].id },
        data: { reason: 'overwrite' },
      }),
    ).rejects.toThrow();
    expect((await s.db.visit.findUniqueOrThrow({ where: { id: x.v.id } })).prescription).toBe(
      frozen.legacyText,
    );
  });
  it('retains and prints legacy-only completed visits without migrating their prescription', async () => {
    const x = await visit();
    await complete(x, 'وصفة قديمة بدون عناصر منظمة');
    const old = (await call('get', x.url + '/prescription/print').expect(200)).body;
    expect(old.original).toBeNull();
    expect(old.legacyText).toBe('وصفة قديمة بدون عناصر منظمة');
    await call('post', x.url + '/prescription/corrections', {
      requestKey: key(),
      revision: 0,
      items: [item()],
      reason: 'توضيح لاحق',
    }).expect(201);
    const next = (await call('get', x.url + '/prescription/print').expect(200)).body;
    expect(next.original.items).toEqual([]);
    expect(next.original.legacyText).toBe(old.legacyText);
  });
  it.each(Object.keys(c.orderKinds))(
    'records %s orders, draft edits, manual dispatch, late results and reviewed history',
    async (kind) => {
      const x = await visit();
      let row = await order(x, kind as keyof typeof c.orderKinds);
      const edit = {
        requestKey: key(),
        revision: 0,
        kind,
        title: 'اسم فحص مصحح',
        details: 'تفاصيل مصححة',
      };
      row = (await call('patch', x.url + '/orders/' + row.id, edit).expect(200)).body;
      row = await status(x, row, 'requested');
      await call('patch', x.url + '/orders/' + row.id, {
        ...edit,
        requestKey: key(),
        revision: row.revision,
      }).expect(409);
      const admin = (
        await call('get', x.url + '/orders-administration', undefined, secretary).expect(200)
      ).body;
      expect(Object.keys(admin[0]).sort()).toEqual(
        ['id', 'status', 'revision', 'createdAt', 'updatedAt'].sort(),
      );
      expect(JSON.stringify(admin)).not.toContain('اسم فحص مصحح');
      const sent = { requestKey: key(), revision: row.revision };
      row = (
        await call(
          'post',
          x.url + '/orders/' + row.id + '/manual-dispatch',
          sent,
          secretary,
        ).expect(201)
      ).body;
      await call('post', x.url + '/orders/' + row.id + '/manual-dispatch', sent, secretary).expect(
        201,
      );
      await complete(x);
      const body = {
        requestKey: key(),
        revision: row.revision,
        text: 'نتيجة صناعية بعد إكمال الزيارة',
        attachmentId: null,
        comment: 'تعليق الطبيب',
      };
      row = (await call('post', x.url + '/orders/' + row.id + '/results', body).expect(201)).body;
      await call('post', x.url + '/orders/' + row.id + '/results', body).expect(201);
      expect(row.status).toBe('result_received');
      await call('patch', x.url + '/orders/' + row.id + '/status', {
        requestKey: key(),
        revision: row.revision,
        status: 'reviewed',
        comment: '',
      }).expect(400);
      row = await status(x, row, 'reviewed', 'راجعت النتيجة الصناعية');
      const read = (await call('get', x.url + '/orders').expect(200)).body.rows[0];
      expect(read.results).toHaveLength(1);
      expect(read.results[0].comment).toBe('تعليق الطبيب');
      expect(read.events.map((e: any) => e.action)).toEqual([
        'created',
        'draft.edited',
        'status.changed',
        'dispatched.manually',
        'result.received',
        'status.changed',
      ]);
      expect(read.events.at(-1).after.doctorComment).toBe('راجعت النتيجة الصناعية');
      const activity = await s.db.auditLog.findMany({
        where: { organizationId: org, branchId: x.b.id },
      });
      for (const action of [
        'clinical_order.created',
        'clinical_order.draft.edited',
        'clinical_order.result.received',
      ])
        expect(
          activity.some(
            (e) =>
              e.action === action &&
              e.outcome === 'success' &&
              !!e.actorId &&
              !!e.targetId &&
              !!e.createdAt,
          ),
        ).toBe(true);
      expect(JSON.stringify(activity)).not.toMatch(
        /نتيجة صناعية|تعليق الطبيب|تفاصيل مصححة|راجعت النتيجة|وصفة نصية/,
      );
      await expect(
        s.db.clinicalOrderResult.update({
          where: { id: read.results[0].id },
          data: { text: 'overwrite' },
        }),
      ).rejects.toThrow();
    },
  );
  it('rejects invalid transitions, missing results, bad schemas and cancelled late results', async () => {
    const x = await visit();
    let row = await order(x);
    for (const state of ['sent', 'reviewed'])
      await call('patch', x.url + '/orders/' + row.id + '/status', {
        requestKey: key(),
        revision: 0,
        status: state,
        comment: 'مراجعة',
      }).expect(409);
    await call('post', x.url + '/orders/' + row.id + '/results', {
      requestKey: key(),
      revision: 0,
      text: 'bad',
      attachmentId: null,
      comment: '',
    }).expect(409);
    row = await status(x, row, 'cancelled');
    await call('post', x.url + '/orders/' + row.id + '/results', {
      requestKey: key(),
      revision: row.revision,
      text: 'bad',
      attachmentId: null,
      comment: '',
    }).expect(409);
    await call('post', x.url + '/orders', {
      requestKey: key(),
      kind: 'javascript',
      title: 'bad',
      details: '',
    }).expect(400);
  });
  it('enforces tenant, branch and secretary clinical read/write/print isolation', async () => {
    const x = await visit(),
      row = await order(x);
    for (const cookie of [secretary, doctor, other])
      for (const path of ['/prescription', '/prescription/print', '/orders'])
        await call('get', x.url + path, undefined, cookie).expect(403);
    for (const cookie of [secretary, doctor, other]) {
      await call(
        'patch',
        x.url + '/prescription',
        { requestKey: key(), revision: 0, items: [item()] },
        cookie,
      ).expect(403);
      await call(
        'post',
        x.url + '/orders/' + row.id + '/results',
        { requestKey: key(), revision: 0, text: 'denied', attachmentId: null, comment: '' },
        cookie,
      ).expect(403);
    }
    await call('get', `/api/organizations/${org}/clinic/${branch}/visits/${x.v.id}/orders`).expect(
      404,
    );
    await grant(x.b.id);
    await call('get', x.url + '/orders', undefined, doctor).expect(200);
    await call(
      'patch',
      x.url + '/prescription',
      { requestKey: key(), revision: 0, items: [item()] },
      doctor,
    ).expect(200);
  });
  it('requires the manual-dispatch grant even through the clinical status route', async () => {
    const x = await visit();
    await grant(x.b.id);
    const row = await status(x, await order(x), 'requested');
    const role = await s.db.role.findUniqueOrThrow({
      where: { organizationId_systemKey: { organizationId: org, systemKey: 'doctor' } },
    });
    await s.db.role.update({
      where: { id: role.id },
      data: { permissions: role.permissions.filter((p) => p !== 'orders.dispatch') },
    });
    try {
      await call(
        'patch',
        x.url + '/orders/' + row.id + '/status',
        { requestKey: key(), revision: row.revision, status: 'sent', comment: '' },
        doctor,
      ).expect(403);
      await call(
        'post',
        x.url + '/orders/' + row.id + '/manual-dispatch',
        { requestKey: key(), revision: row.revision },
        doctor,
      ).expect(403);
    } finally {
      await s.db.role.update({ where: { id: role.id }, data: { permissions: role.permissions } });
    }
  });
  it('validates attachment organization, branch and patient and keeps private files behind clinical access', async () => {
    const x = await visit(),
      y = await visit();
    let row = await status(x, await order(x), 'requested');
    const upload = async (base: string, p: string) =>
      (
        await call('post', base + '/patients/' + p + '/attachments', {
          filename: 'synthetic.pdf',
          mime: 'application/pdf',
          contentBase64: Buffer.from('%PDF-1.4\nSynthetic').toString('base64'),
        }).expect(201)
      ).body;
    const foreign = await upload(y.base, y.p.id);
    const p2 = (
      await call('post', x.base + '/patients', { name: 'صناعي آخر', phone: '07000000001' }).expect(
        201,
      )
    ).body;
    const wrongPatient = await upload(x.base, p2.id);
    for (const id of [foreign.id, wrongPatient.id, key()])
      await call('post', x.url + '/orders/' + row.id + '/results', {
        requestKey: key(),
        revision: row.revision,
        text: 'نتيجة',
        attachmentId: id,
        comment: '',
      }).expect(400);
    const own = await upload(x.base, x.p.id);
    await call('post', x.url + '/orders/' + row.id + '/results', {
      requestKey: key(),
      revision: row.revision,
      text: 'نتيجة',
      attachmentId: own.id,
      comment: 'تعليق',
    }).expect(201);
    await call(
      'get',
      x.base + '/attachments/' + own.id + '?format=json',
      undefined,
      secretary,
    ).expect(403);
    await call('get', x.base + '/attachments/' + foreign.id + '?format=json').expect(404);
  });
  it('applies psychiatric read/write/print/export restrictions and refuses all restricted result files', async () => {
    const x = await visit(true);
    await grant(x.b.id);
    let row = await status(x, await order(x), 'requested');
    const rx = { requestKey: key(), revision: 0, items: [item('وصفة نفسية صناعية')] };
    await call('patch', x.url + '/prescription', rx).expect(200);
    for (const path of ['/prescription', '/prescription/print', '/orders'])
      await call('get', x.url + path, undefined, doctor).expect(403);
    const role = await s.db.role.findUniqueOrThrow({
      where: { organizationId_systemKey: { organizationId: org, systemKey: 'doctor' } },
    });
    await s.db.role.update({
      where: { id: role.id },
      data: { permissions: [...role.permissions, 'clinical.mental.read'] },
    });
    try {
      for (const path of ['/prescription', '/prescription/print', '/orders'])
        await call('get', x.url + path, undefined, doctor).expect(200);
      await call(
        'patch',
        x.url + '/prescription',
        { ...rx, requestKey: key(), revision: 1 },
        doctor,
      ).expect(403);
      await call(
        'post',
        x.url + '/orders/' + row.id + '/results',
        {
          requestKey: key(),
          revision: row.revision,
          text: 'غير مسموح',
          attachmentId: null,
          comment: '',
        },
        doctor,
      ).expect(403);
      const files = (await call('get', x.url + '/orders').expect(200)).body;
      expect(files.attachments).toEqual([]);
      expect(files.restricted).toBe(true);
      await call('post', x.url + '/orders/' + row.id + '/results', {
        requestKey: key(),
        revision: row.revision,
        text: 'نتيجة نصية محمية',
        attachmentId: key(),
        comment: '',
      }).expect(400);
      await complete(x);
      await call('post', x.url + '/orders/' + row.id + '/results', {
        requestKey: key(),
        revision: row.revision,
        text: 'نتيجة نصية محمية',
        attachmentId: null,
        comment: 'تعليق محمي',
      }).expect(201);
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
    } finally {
      await s.db.role.update({ where: { id: role.id }, data: { permissions: role.permissions } });
    }
  });
  it('serializes completion and prescription writes so no acknowledged draft can be lost', async () => {
    const x = await visit();
    const saved = (
      await call('patch', x.url, {
        version: 0,
        reason: 'سباق صناعي',
        examination: '',
        diagnosis: '',
        plan: '',
        prescription: 'legacy',
        followUpPeriod: '',
        followUpDay: null,
        materials: [],
      }).expect(200)
    ).body;
    const items = [item()];
    const [rx, done] = await Promise.all([
      call('patch', x.url + '/prescription', { requestKey: key(), revision: 0, items }),
      call('post', x.url + '/complete', { version: saved.version }),
    ]);
    expect(done.status).toBe(201);
    expect([200, 409]).toContain(rx.status);
    const final = (await call('get', x.url + '/prescription').expect(200)).body;
    if (rx.status === 200) {
      expect(final.original.items).toEqual(items);
      expect(final.original.finalizedAt).toBeTruthy();
    } else expect(final.original).toBeNull();
  });
});
