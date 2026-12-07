import 'dotenv/config';
import { test, expect } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { generalTemplateId, generalVersionId } from '../../packages/contracts/src/medical-forms';
import { baghdadDay } from '../../packages/config/src/clinic-time';
import { setTheme } from './theme-helper';
test('doctor manages templates, autosaves, retries offline, resolves two-tab conflict and completes', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  page.setDefaultTimeout(10000);
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب مساحة صناعي',
    username: 'workspace-' + randomUUID(),
    password: randomBytes(6).toString('hex'),
    organizationName: 'عيادة مساحة صناعية',
    branchName: 'موقع صناعي',
  });
  const me = await (await page.request.get('/api/auth/me')).json(),
    o = me.workspaces[0].id,
    b = me.workspaces[0].branches[0].id,
    root = `/api/organizations/${o}/clinic/${b}`;
  const post = async (path: string, data: unknown) => {
    const r = await page.request.post(root + '/' + path, { headers, data });
    expect(r.status()).toBe(201);
    return r.json();
  };
  const { clinicName, branchName, branchId, organizationId, ...profile } = await (
    await page.request.get(root + '/profile')
  ).json();
  expect(
    (
      await page.request.patch(root + '/profile', {
        headers,
        data: { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] },
      })
    ).status(),
  ).toBe(200);
  await page.goto('/clinic?view=settings');
  // Existing router uses local screen state; use the sidebar on all devices.
  const go = async (label: string) => {
    const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
    if (await menu.isVisible()) await menu.click();
    await page.locator('.clinic-sidebar').getByRole('button', { name: label, exact: true }).click();
  };
  await go('الإعدادات');
  const manager = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'إدارة القوالب الطبية', exact: true }) })
    .last();
  await page.getByLabel('إدارة القالب', { exact: true }).selectOption(generalTemplateId);
  await page.getByLabel('اسم النسخة الجديدة', { exact: true }).fill('قالب مساحة صناعي');
  await page.getByRole('button', { name: 'إنشاء نسخة مخصصة', exact: true }).click();
  await page.getByLabel('اسم الحقل الجديد', { exact: true }).fill('ملاحظة اختصاص صناعية');
  await page.getByRole('button', { name: 'إضافة حقل', exact: true }).click();
  await page.getByRole('checkbox', { name: 'مطلوب — ملاحظة اختصاص صناعية', exact: true }).check();
  await page.getByRole('button', { name: 'معاينة القالب', exact: true }).click();
  await expect(page.getByRole('region', { name: 'معاينة القالب' })).toBeVisible();
  await page.getByRole('button', { name: 'حفظ مسودة القالب', exact: true }).click();
  await expect(page.getByText('تم حفظ مسودة القالب', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'نشر إصدار جديد', exact: true }).click();
  await page.getByRole('button', { name: 'حفظ قالب مفضل وتفعيله لي', exact: true }).click();
  await expect(
    page.getByText('تم حفظ القالب المفضل لحسابك في هذه العيادة', { exact: true }),
  ).toBeVisible();
  const pref = await (await page.request.get(root + '/medical-forms/preference')).json();
  expect(pref.assignmentId).toBeTruthy();
  await page.getByRole('button', { name: 'إنشاء إصدار جديد', exact: true }).click();
  await page.getByRole('checkbox', { name: 'إخفاء — الفحص', exact: true }).check();
  await page
    .getByRole('button', { name: 'نقل للأعلى — ملاحظة اختصاص صناعية', exact: true })
    .click();
  await page.getByRole('button', { name: 'نشر إصدار جديد', exact: true }).click();
  await page.getByRole('button', { name: 'حفظ قالب مفضل وتفعيله لي', exact: true }).click();
  await expect(
    page.getByText('تم حفظ القالب المفضل لحسابك في هذه العيادة', { exact: true }),
  ).toBeVisible();
  expect(
    (await (await page.request.get(root + '/medical-forms/preference')).json()).assignmentId,
  ).toBe(pref.assignmentId);

  const patient = await post('patients', {
    name: 'مراجع مساحة صناعي',
    phone: '07000000000',
    sex: 'male',
    ageValue: 32,
    ageUnit: 'years',
  });
  await post('queue', { patientId: patient.id, day: baghdadDay(), walkIn: true });
  await go('جدول المراجعين');
  await expect(page.getByLabel('النموذج الطبي للزيارة الجديدة', { exact: true })).toHaveValue(
    pref.assignmentId,
  );
  await page.getByRole('button', { name: 'بدء كشف التالي', exact: true }).click();
  const panel = page.locator('.dynamic-medical-form');
  await panel.getByLabel('سبب الزيارة', { exact: true }).fill('سبب صناعي');
  await panel.getByLabel('ملاحظة اختصاص صناعية', { exact: true }).fill('مسودة مؤكدة');
  await expect(panel.getByText('تم الحفظ', { exact: true })).toBeVisible();
  const q = await (await page.request.get(root + '/queue')).json(),
    id = q.current.visit.id,
    endpoint = root + '/visits/' + id + '/medical-form';
  const next = await post('patients', { name: 'المراجع الصناعي التالي', phone: '07000000001' });
  await post('queue', { patientId: next.id, day: baghdadDay(), walkIn: true });
  const values = async () => (await (await page.request.get(endpoint)).json()).form.values;
  await expect.poll(async () => Object.values(await values())).toContain('مسودة مؤكدة');
  // Intercept only this visit's form mutations: ordinary reads and auth remain available.
  await page.route('**/visits/' + id + '/medical-form', async (route) => {
    if (route.request().method() === 'PATCH') await route.abort('failed');
    else await route.continue();
  });
  await panel.getByLabel('ملاحظة اختصاص صناعية', { exact: true }).fill('تعديل دون اتصال');
  await expect(panel.getByText(/فشل الحفظ/)).toBeVisible();
  await expect(panel.getByLabel('ملاحظة اختصاص صناعية', { exact: true })).toHaveValue(
    'تعديل دون اتصال',
  );
  await expect(page.getByRole('button', { name: 'إنهاء الزيارة', exact: true })).toBeDisabled();
  let warned = false;
  page.once('dialog', async (d) => {
    warned = d.type() === 'beforeunload';
    await d.dismiss();
  });
  await page.reload({ timeout: 5000 }).catch(() => {});
  expect(warned).toBe(true);
  await expect(panel.getByLabel('ملاحظة اختصاص صناعية', { exact: true })).toHaveValue(
    'تعديل دون اتصال',
  );
  await page.unroute('**/visits/' + id + '/medical-form');
  await panel.getByRole('button', { name: 'إعادة محاولة الحفظ', exact: true }).click();
  await expect(panel.getByText('تم الحفظ', { exact: true })).toBeVisible();
  // Edits made during a delayed save must drain in sequence without losing focus.
  let release!: () => void;
  const held = new Promise<void>((r) => {
    release = r;
  });
  let entered = false;
  await page.route('**/visits/' + id + '/medical-form', async (route) => {
    if (route.request().method() === 'PATCH' && !entered) {
      entered = true;
      await held;
    }
    await route.continue();
  });
  await panel.getByLabel('ملاحظة اختصاص صناعية', { exact: true }).fill('أثناء الطلب الأول');
  await expect.poll(() => entered).toBe(true);
  await panel.getByLabel('ملاحظة اختصاص صناعية', { exact: true }).fill('آخر تعديل أثناء الطلب');
  release();
  await expect.poll(async () => Object.values(await values())).toContain('آخر تعديل أثناء الطلب');
  await expect(panel.getByText('تم الحفظ', { exact: true })).toBeVisible();
  await expect(panel.getByLabel('ملاحظة اختصاص صناعية', { exact: true })).toBeFocused();
  await page.unroute('**/visits/' + id + '/medical-form');
  // Simulate a committed write whose acknowledgement is lost on the connection.
  let lost = false;
  await page.route('**/visits/' + id + '/medical-form', async (route) => {
    if (route.request().method() === 'PATCH' && !lost) {
      lost = true;
      await route.fetch();
      await route.abort('failed');
    } else await route.continue();
  });
  await panel.getByLabel('ملاحظة اختصاص صناعية', { exact: true }).fill('حفظ مؤكد ورد مفقود');
  await expect(panel.getByText(/فشل الحفظ/)).toBeVisible();
  await expect.poll(async () => Object.values(await values())).toContain('حفظ مؤكد ورد مفقود');
  await panel.getByRole('button', { name: 'إعادة محاولة الحفظ', exact: true }).click();
  await expect(panel.getByText('تم الحفظ', { exact: true })).toBeVisible();
  await page.unroute('**/visits/' + id + '/medical-form');
  // A second authenticated tab saves first; the stale tab must never overwrite it.
  const second = await page.context().newPage();
  await second.goto('/clinic?view=work');
  const secondGo = async () => {
    const m = second.getByRole('button', { name: 'فتح القائمة', exact: true });
    if (await m.isVisible()) await m.click();
    await second
      .locator('.clinic-sidebar')
      .getByRole('button', { name: 'مساحة العمل', exact: true })
      .click();
  };
  await secondGo();
  const other = second.locator('.dynamic-medical-form');
  await other.getByLabel('ملاحظة اختصاص صناعية', { exact: true }).fill('من التبويب الثاني');
  await expect(other.getByText('تم الحفظ', { exact: true })).toBeVisible();
  await panel.getByLabel('ملاحظة اختصاص صناعية', { exact: true }).fill('تعديل متعارض');
  await expect(panel.getByText(/تعارض بالإصدار/)).toBeVisible();
  await panel.getByText('مراجعة النسخة المحفوظة في الخادم', { exact: true }).click();
  await expect(
    panel.getByRole('textbox', { name: 'ملاحظة اختصاص صناعية', exact: true }).last(),
  ).toHaveValue('من التبويب الثاني');
  page.once('dialog', (d) => d.accept());
  await panel.getByRole('button', { name: 'إعادة تحميل النموذج', exact: true }).click();
  await expect(panel.getByLabel('ملاحظة اختصاص صناعية', { exact: true }).first()).toHaveValue(
    'من التبويب الثاني',
  );
  await second.close();
  // Refresh restores the acknowledged server revision, with no browser clinical cache.
  await page.reload();
  await go('مساحة العمل');
  await expect(panel.getByLabel('ملاحظة اختصاص صناعية', { exact: true })).toHaveValue(
    'من التبويب الثاني',
  );
  await page.getByRole('button', { name: 'كتابة وصفة', exact: true }).click();
  await page.getByLabel('الوصفة', { exact: true }).fill('وصفة نصية صناعية');
  await expect(page.locator('.autosave')).toContainText('تم الحفظ');
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo(0, 0);
    });
    await page.screenshot({ path: info.outputPath('workspace-' + theme + '.png'), fullPage: true });
  }
  if (info.project.name === 'desktop') {
    await page.setViewportSize({ width: 768, height: 1024 });
    await setTheme(page, 'light');
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: info.outputPath('workspace-tablet.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  await page.getByRole('button', { name: 'معاينة الوصفة', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'معاينة الوصفة', exact: true })).toContainText(
    'وصفة نصية صناعية',
  );
  await page.getByRole('button', { name: 'إغلاق المعاينة', exact: true }).click();
  await page.getByRole('button', { name: 'إنهاء الزيارة', exact: true }).click();
  await expect(
    page.getByText(
      'تم إكمال الزيارة وتحديث الدور والمخزون. التعديلات التالية تُحفظ كتصحيح موثّق.',
      { exact: true },
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'الانتقال للمريض التالي', exact: true }).click();
  await expect(page.locator('.patient-banner')).toContainText('المراجع الصناعي التالي');
  await expect(
    page.locator('.dynamic-medical-form').getByLabel('ملاحظة اختصاص صناعية', { exact: true }),
  ).toBeVisible();
});
