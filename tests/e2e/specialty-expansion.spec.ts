import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { setTheme } from './theme-helper';
import { baghdadDay } from '../../packages/config/src/clinic-time';
import {
  specialtyTemplates,
  specialtyPreviewValues,
} from '../../packages/contracts/src/specialty-templates';

const samples = {
  neurology: ['التاريخ العصبي', 'بداية الأعراض'],
  hematology: ['تعداد الدم الكامل CBC', 'إضافة صف — CBC — التعداد والهيموغلوبين'],
  medicalOncology: ['معلومات الورم', 'موقع الورم الأساسي'],
  familyMedicine: ['التاريخ الصحي الشامل', 'الأمراض المزمنة'],
  clinicalNutritionObesity: ['التاريخ الغذائي', 'عدد الوجبات'],
  pulmonology: ['تاريخ التدخين', 'عدد السجائر يومياً'],
  cardiothoracicVascularSurgery: ['التقييم القلبي', 'التاريخ القلبي'],
  plasticReconstructiveSurgery: ['تقييم المنطقة', 'المنطقة التشريحية'],
  gastrointestinalBariatricSurgery: ['تقييم جراحة السمنة والقياسات', 'أعلى وزن مسجّل — القيمة'],
} as const;

for (const [code, [section, field]] of Object.entries(samples)) {
  test(
    code + ' uses the assigned template and preserves completed answers',
    async ({ page, baseURL }, info) => {
      const template = specialtyTemplates.find((item) => item.code === code)!;
      await provisionTestClient(page.context(), baseURL!, {
        name: 'طبيب تجريبي',
        username: 'specialty-' + randomUUID(),
        password: 'testpass',
        organizationName: 'عيادة تجريبية — ' + template.name,
        branchName: 'موقع تجريبي',
      });
      const me = await (await page.request.get('/api/auth/me')).json();
      const org = me.workspaces[0];
      const root = '/api/organizations/' + org.id + '/clinic/' + org.branches[0].id;
      const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
      const send = async (path: string, data: object, method = 'POST') => {
        const response = await page.request.fetch(root + '/' + path, { method, headers, data });
        expect(response.ok(), path + ': ' + (await response.text())).toBeTruthy();
        return response.json();
      };
      const { branchId, organizationId, branchName, clinicName, ...profile } = await (
        await page.request.get(root + '/profile')
      ).json();
      await send(
        'profile',
        { ...profile, specialty: code, workdays: [0, 1, 2, 3, 4, 5, 6] },
        'PATCH',
      );
      await send('medical-forms/assignments', { versionId: template.versionId, specialty: code });
      const patient = await send('patients', {
        name: 'مراجع صناعي ' + template.name,
        phone: '07000000000',
      });
      if (code === 'clinicalNutritionObesity') {
        const booking = await send('queue', {
          patientId: patient.id,
          day: baghdadDay(),
          walkIn: true,
        });
        const old = await send('queue/' + booking.id + '/start', { useDefaultForm: true });
        const saved = await send(
          'visits/' + old.id + '/medical-form',
          {
            revision: 0,
            visitVersion: 0,
            values: { reason: 'متابعة صناعية سابقة', vitalSigns: { weight: 81, height: 180 } },
          },
          'PATCH',
        );
        await send('visits/' + old.id + '/complete', { version: saved.visitVersion });
      }
      const booking = await send('queue', {
        patientId: patient.id,
        day: baghdadDay(),
        walkIn: true,
      });
      await page.goto('/clinic');
      const pick = () =>
        page
          .locator('.workbench-queue-row')
          .getByTitle(patient.name, { exact: true })
          .last()
          .click();
      await pick();
      const active = page.locator('.workbench-visit:not([hidden])');
      for (const label of ['التاريخ المرضي', 'الفحص السريري', 'التشخيص', 'العلاج'])
        await expect(active.getByLabel(label, { exact: true })).toHaveCount(1);
      const form = active.locator('.dynamic-medical-form');
      await form.getByText(section, { exact: true }).click();
      if (code === 'hematology')
        await expect(form.getByRole('button', { name: field, exact: true })).toBeVisible();
      else await expect(form.getByLabel(field, { exact: true })).toBeVisible();
      const queue = await (await page.request.get(root + '/work-queue')).json();
      const visitId = queue.rows.find((row: { id: string }) => row.id === booking.id).visit.id;
      const path = 'visits/' + visitId + '/medical-form';
      const doc = await (await page.request.get(root + '/' + path)).json();
      expect(doc.form.versionId).toBe(template.versionId);
      const values = { ...specialtyPreviewValues[code], reason: 'قصة مرضية صناعية' };
      const saved = await send(
        path,
        { revision: doc.form.revision, visitVersion: doc.visitVersion, values },
        'PATCH',
      );
      await page.reload();
      await pick();
      await expect(active.getByLabel('التاريخ المرضي', { exact: true })).toHaveValue(values.reason);
      await form.getByText(section, { exact: true }).click();
      if (code === 'clinicalNutritionObesity') {
        await form.getByText('القياسات ومتابعة التقدّم', { exact: true }).click();
        await expect(form.getByRole('img', { name: 'منحنى الوزن', exact: true })).toBeVisible();
        await expect(form.getByText('زيارة سابقة', { exact: false })).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      for (const theme of ['light', 'dark']) {
        await setTheme(page, theme);
        await page.screenshot({
          path: info.outputPath(code + '-' + theme + '.png'),
          animations: 'disabled',
        });
      }
      let version = saved.visitVersion;
      if (code === 'neurology') {
        await form.getByLabel(field, { exact: true }).fill('بداية أعراض صناعية جديدة');
        const loaded = async () => (await page.request.get(root + '/' + path)).json();
        await expect.poll(async () => (await loaded()).form.values.onset).toBe('بداية أعراض صناعية جديدة');
        values.onset = 'بداية أعراض صناعية جديدة';
        version = (await loaded()).visitVersion;
      }
      await send('visits/' + visitId + '/complete', { version });
      const archived = await (await page.request.get(root + '/' + path)).json();
      expect(archived.completed).toBe(true);
      expect(archived.form.values).toMatchObject(values);
      await page.reload();
      await page.getByRole('button', { name: 'سجل الزيارات', exact: true }).click();
      await page.getByRole('row').filter({ hasText: patient.name }).first().getByRole('button').click();
      const historical = page.locator('.workbench-visit:not([hidden]) .dynamic-medical-form');
      await historical.getByText(section, { exact: true }).click();
      if (code !== 'hematology') await expect(historical.getByLabel(field, { exact: true })).toBeDisabled();

    },
  );
}
