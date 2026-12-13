import 'dotenv/config';
import { test, expect, type Page } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { provisionTestClient } from './client-fixture';
import {
  specialtyTemplates,
  specialtyPreviewValues,
} from '../../packages/contracts/src/specialty-templates';
import { baghdadDay } from '../../packages/config/src/clinic-time';
import { setTheme } from './theme-helper';
test('all specialty templates share one workspace; specialized widgets save and psychiatric access is enforced', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(240000);
  page.setDefaultTimeout(12000);
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
    username = 'specialty-' + randomUUID();
  await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب اختصاصات صناعي',
    username,
    password: randomBytes(6).toString('hex'),
    organizationName: 'عيادة جميع الاختصاصات الصناعية',
    branchName: 'العيادة المشتركة',
  });
  if (info.project.name === 'desktop')
    writeFileSync('/tmp/specialty-preview-owner.txt', username, { mode: 0o600 });
  const me = await (await page.request.get('/api/auth/me')).json(),
    o = me.workspaces[0].id,
    b = me.workspaces[0].branches[0].id,
    root = `/api/organizations/${o}/clinic/${b}`;
  const post = async (path: string, data: unknown) => {
    const r = await page.request.post(root + '/' + path, { headers, data });
    expect(r.status(), path).toBe(201);
    return r.json();
  };
  const patch = async (path: string, data: unknown) => {
    const r = await page.request.patch(root + '/' + path, { headers, data });
    expect(r.status(), path).toBe(200);
    return r.json();
  };
  const { clinicName, branchName, branchId, organizationId, ...profile } = await (
    await page.request.get(root + '/profile')
  ).json();
  await patch('profile', { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] });
  const go = async (p: Page, label: string) => {
    const m = p.getByRole('button', { name: 'فتح القائمة', exact: true });
    if (await m.isVisible()) await m.click();
    await p.locator('.clinic-sidebar').getByRole('button', { name: label, exact: true }).click();
  };
  await page.goto('/clinic');
  await go(page, 'إعدادات العيادة');
  await expect(page.getByLabel('إدارة القالب', { exact: true }).locator('optgroup')).toHaveCount(
    10,
  );
  const shots = new Set([
    'dentistry',
    'dermatologyCosmetics',
    'pediatrics',
    'obstetricsGynecology',
    'psychiatry',
    'cardiology',
  ]);
  for (const t of specialtyTemplates) {
    let versionId = t.versionId,
      templateId = t.templateId;
    if (t.code === 'dentistry') {
      const copy = await post(`medical-forms/templates/${t.templateId}/clone`, {
        name: 'أسنان نسخة صناعية',
        versionId,
      });
      templateId = copy.id;
      versionId = copy.version.id;
      await post('medical-forms/versions/' + versionId + '/publish', { revision: 0 });
    }
    const assignment = await post('medical-forms/assignments', { versionId, doctorId: me.user.id });
    const patient = await post('patients', {
      name: 'مراجع صناعي — ' + t.name,
      phone: '07000000000',
    });
    let beforeId: string | undefined, afterId: string | undefined;
    if (t.code === 'dermatologyCosmetics') {
      const png =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l4cAAAAASUVORK5CYII=';
      beforeId = (
        await post('patients/' + patient.id + '/attachments', {
          filename: 'synthetic-before.png',
          mime: 'image/png',
          contentBase64: png,
        })
      ).id;
      afterId = (
        await post('patients/' + patient.id + '/attachments', {
          filename: 'synthetic-after.png',
          mime: 'image/png',
          contentBase64: png,
        })
      ).id;
    }
    const queued = await post('queue', { patientId: patient.id, day: baghdadDay(), walkIn: true });
    const visit = await post('queue/' + queued.id + '/start', { formAssignmentId: assignment.id });
    await go(page, 'مساحة العمل');
    await page.getByTitle(patient.name, { exact: true }).click();
    const active = page.locator('.workbench-visit:not([hidden])').filter({
      has: page.getByRole('heading', { name: 'الزيارة الحالية — ' + patient.name, exact: true }),
    });
    const panel = active.locator('.dynamic-medical-form');
    await expect(panel).toBeVisible();
    await active.getByLabel('التاريخ المرضي', { exact: true }).fill('بيانات اختصاص صناعية ' + t.code);
    if (t.code === 'dentistry') {
      await panel.getByRole('button', { name: 'السن 16', exact: true }).click();
      await panel.getByLabel('حالة السن 16', { exact: true }).selectOption('caries');
      await panel.getByLabel('إجراء السن 16', { exact: true }).fill('إجراء صناعي مسجل');
      await panel.getByLabel('كلفة السن 16', { exact: true }).fill('25000');
    }
    if (t.code === 'dermatologyCosmetics') {
      await panel.getByRole('button', { name: 'موضع الذراع الأيمن', exact: true }).press('Enter');
      await panel.getByLabel('وصف الموضع 1', { exact: true }).fill('وصف صناعي للموضع');
      await panel.getByRole('button', { name: 'خلف الجسم', exact: true }).click();
      const right = Number(
        await panel
          .getByRole('button', { name: 'موضع الساق اليمنى', exact: true })
          .locator('rect')
          .getAttribute('x'),
      );
      const left = Number(
        await panel
          .getByRole('button', { name: 'موضع الساق اليسرى', exact: true })
          .locator('rect')
          .getAttribute('x'),
      );
      expect(right).toBeGreaterThan(left);
      await panel.getByRole('button', { name: 'موضع الساق اليمنى', exact: true }).press('Enter');
      await panel.getByLabel('وصف الموضع 2', { exact: true }).fill('موضع خلفي صناعي');
      await panel.getByRole('button', { name: 'أمام الجسم', exact: true }).click();

      await panel.getByLabel('صور قبل وبعد — قبل', { exact: true }).selectOption(beforeId!);
      await panel.getByLabel('صور قبل وبعد — بعد', { exact: true }).selectOption(afterId!);
      await expect(panel.getByAltText('الصورة قبل', { exact: true })).toBeVisible();
      await expect
        .poll(() =>
          panel
            .getByAltText('الصورة قبل', { exact: true })
            .evaluate((i: HTMLImageElement) => i.naturalWidth),
        )
        .toBe(1);
    }
    if (t.code === 'pediatrics') {
      await panel.getByRole('button', { name: 'إضافة قياس نمو', exact: true }).click();
      await panel.getByLabel('العمر بالأشهر 1', { exact: true }).fill('12');
      await panel.getByLabel('الوزن kg 1', { exact: true }).fill('9');
      await panel.getByLabel('الطول cm 1', { exact: true }).fill('74');
      await panel.getByLabel('محيط الرأس cm 1', { exact: true }).fill('45');
      await expect(panel.getByRole('img', { name: 'منحنى الوزن (kg)', exact: true })).toBeVisible();
    }
    if (t.code === 'obstetricsGynecology') {
      await panel
        .getByLabel('LMP وعمر الحمل وموعد الولادة المتوقع — LMP', { exact: true })
        .fill('2026-06-01');
      await panel
        .getByLabel('LMP وعمر الحمل وموعد الولادة المتوقع — تاريخ التقييم', { exact: true })
        .fill('2026-11-01');
      await expect(panel.getByText(/2027-03-08/)).toBeVisible();
    }
    if (t.code === 'psychiatry')
      await panel.getByLabel('التاريخ النفسي', { exact: true }).fill('معلومة نفسية خاصة صناعية');
    await expect(active.locator('.autosave')).toHaveAttribute('title', 'تم الحفظ');
    const visitId = visit.id,
      endpoint = root + '/visits/' + visitId + '/medical-form';
    const initial = await (await page.request.get(endpoint)).json();
    expect(initial.form.versionId).toBe(versionId);
    if (t.code === 'psychiatry') {
      const roles = await (await page.request.get(`/api/organizations/${o}/roles`)).json(),
        doctor = roles.find((r: any) => r.systemKey === 'doctor');
      const staff = async (roleId: string) => {
        const ctx = await browser.newContext({
            baseURL,
            viewport:
              info.project.name === 'mobile'
                ? { width: 390, height: 844 }
                : { width: 1280, height: 900 },
          }),
          u = 'mental-staff-' + randomUUID();
        expect(
          (
            await ctx.request.post('/api/auth/signup', {
              headers,
              data: {
                name: 'طبيب صلاحيات صناعي',
                username: u,
                password: randomBytes(6).toString('hex'),
              },
            })
          ).status(),
        ).toBe(201);
        const invite = await (
          await page.request.post(`/api/organizations/${o}/invitations`, {
            headers,
            data: { username: u, roleId, organizationWide: false, branchIds: [b] },
          })
        ).json();
        expect(
          (
            await ctx.request.post('/api/invitations/accept', {
              headers,
              data: { token: invite.token },
            })
          ).status(),
        ).toBe(201);
        return ctx;
      };
      const denied = await staff(doctor.id);
      expect((await denied.request.get(endpoint)).status()).toBe(403);
      expect((await denied.request.get(root + '/visits/' + visitId)).status()).toBe(403);
      const dp = await denied.newPage();
      await dp.goto('/clinic');
      await go(dp, 'إعدادات العيادة');
      await expect(
        dp.getByLabel('إدارة القالب').locator(`option[value="${t.templateId}"]`),
      ).toHaveCount(0);
      await go(dp, 'مساحة العمل');
      await expect(dp.getByText('معلومة نفسية خاصة صناعية', { exact: true })).toHaveCount(0);
      await denied.close();
      const readRole = await (
        await page.request.post(`/api/organizations/${o}/roles`, {
          headers,
          data: {
            name: 'عرض نفسي فقط ' + randomUUID().slice(0, 8),
            permissions: [...doctor.permissions, 'clinical.mental.read'],
          },
        })
      ).json();
      const readonly = await staff(readRole.id);
      expect((await readonly.request.get(endpoint)).status()).toBe(200);
      expect(
        (
          await readonly.request.patch(endpoint, {
            headers,
            data: {
              revision: initial.form.revision,
              visitVersion: initial.visitVersion,
              values: { reason: 'محاولة مرفوضة' },
            },
          })
        ).status(),
      ).toBe(403);
      const rp = await readonly.newPage();
      await rp.goto('/clinic');
      await go(rp, 'مساحة العمل');
      await rp.getByTitle(patient.name, { exact: true }).click();
      await expect(rp.getByLabel('التاريخ النفسي', { exact: true })).toHaveValue(
        'معلومة نفسية خاصة صناعية',
      );
      await expect(rp.getByLabel('التاريخ النفسي', { exact: true })).toBeDisabled();
      await expect(rp.getByRole('button', { name: 'إكمال الزيارة', exact: true })).toBeDisabled();
      await readonly.close();
    }
    if (shots.has(t.code))
      for (const theme of ['light', 'dark']) {
        await setTheme(page, theme);
        await page.evaluate(() => window.scrollTo(0, 0));
        expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
          false,
        );
        await page.screenshot({
          path: info.outputPath(t.code + '-' + theme + '.png'),
          fullPage: true,
        });
      }
    if (t.code === 'dentistry') {
      const v = await post('medical-forms/templates/' + templateId + '/versions', {
        sourceVersionId: versionId,
      });
      await patch('medical-forms/versions/' + v.id, {
        revision: 0,
        definition: {
          ...t.definition,
          title: 'إصدار أسنان جديد',
          fields: t.definition.fields.map((f) =>
            f.id === 'teeth' ? { ...f, label: 'مخطط إصدار أحدث' } : f,
          ),
        },
      });
      await post('medical-forms/versions/' + v.id + '/publish', { revision: 1 });
      await patch('medical-forms/assignments/' + assignment.id, { revision: 0, versionId: v.id });
      await page.reload();
      await go(page, 'مساحة العمل');
      await page.getByTitle(patient.name, { exact: true }).click();
      await expect(panel.getByText('مخطط الأسنان وحالة كل سن', { exact: true })).toBeVisible();
      await panel.getByRole('button', { name: 'السن 16', exact: true }).click();
      await expect(panel.getByLabel('حالة السن 16', { exact: true })).toHaveValue('caries');
      expect((await (await page.request.get(endpoint)).json()).form.definitionSnapshot).toEqual(
        initial.form.definitionSnapshot,
      );
    }
    await active.getByRole('button', { name: 'إكمال الزيارة', exact: true }).click();
    await expect(active.locator('.workbench-visit-title').getByText('تم الكشف', { exact: true })).toBeVisible();

    if (t.code === 'dentistry') {
      await panel.getByRole('button', { name: 'السن 16', exact: true }).click();
      await expect(panel.getByLabel('حالة السن 16', { exact: true })).toHaveValue('caries');
      await expect(panel.getByLabel('حالة السن 16', { exact: true })).toBeDisabled();
    }
    if (t.code === 'dermatologyCosmetics') {
      await panel.getByRole('button', { name: 'خلف الجسم', exact: true }).click();
      await expect(panel.getByLabel('وصف الموضع 2', { exact: true })).toHaveValue(
        'موضع خلفي صناعي',
      );
      await expect(panel.getByLabel('وصف الموضع 2', { exact: true })).toBeDisabled();
    }
  }
});
