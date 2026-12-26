import 'dotenv/config';
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { baghdadDay } from '../../packages/config/src/clinic-time';
import { specialtyTemplates } from '../../packages/contracts/src/specialty-templates';
import { setTheme } from './theme-helper';

test('doctor keeps visit drafts and result acknowledgements scoped while switching patients', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب تجريبي',
    username: 'workbench-' + randomUUID(),
    password: 'testpass',
    organizationName: 'عيادة تجريبية',
    branchName: 'الموقع التجريبي',
  });
  const me = await (await page.request.get('/api/auth/me')).json();
  const org = me.workspaces[0].id,
    branch = me.workspaces[0].branches[0].id;
  const root = `/api/organizations/${org}/clinic/${branch}`;
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  const send = async (path: string, data: object, method = 'POST') => {
    const response = await page.request.fetch(root + '/' + path, { method, headers, data });
    expect(response.ok(), `${path}: ${await response.text()}`).toBeTruthy();
    return response.json();
  };
  const { clinicName, branchName, branchId, organizationId, ...profile } = await (
    await page.request.get(root + '/profile')
  ).json();
  await send('profile', { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] }, 'PATCH');
  const patient = (name: string) => send('patients', { name, phone: '07000000000' });
  const book = (id: string) => send('queue', { patientId: id, day: baghdadDay(), walkIn: true });
  const zaid = await patient('زيد عادل حسن');
  const oldBooking = await book(zaid.id);
  const old = await send('queue/' + oldBooking.id + '/start', {});
  const saved = await send(
    `visits/${old.id}`,
    {
      version: old.version,
      reason: 'تاريخ سابق',
      examination: '',
      diagnosis: 'تشخيص تجريبي سابق',
      plan: '',
      prescription: 'وصفة تجريبية سابقة',
      followUpPeriod: '',
      followUpDay: null,
      materials: [],
    },
    'PATCH',
  );
  await send(`visits/${old.id}/complete`, { version: saved.version });
  const assignment = await send('medical-forms/assignments', {
    versionId: specialtyTemplates.find((template) => template.code === 'cardiology')!.versionId,
    doctorId: me.user.id,
  });
  await send('medical-forms/preference', { assignmentId: assignment.id }, 'PATCH');
  const samer = await patient('سامر عادل محمود');
  const samerBooking = await book(samer.id);
  const zaidBooking = await book(zaid.id);

  await page.goto('/clinic');
  const active = page.locator('.workbench-visit:not([hidden])');
  const pick = (name: string) =>
    page
      .locator('.workbench-queue-row')
      .filter({ hasText: name })
      .locator('.workbench-queue-name')
      .click();
  const samerRow = page.locator('.workbench-queue-row').filter({ hasText: 'سامر عادل' });
  const zaidRow = page.locator('.workbench-queue-row').filter({ hasText: 'زيد عادل' }).last();
  await samerRow.getByRole('button', { name: 'نداء', exact: true }).click();
  await expect(samerRow.getByRole('button', { name: 'إعادة النداء', exact: true })).toBeVisible();
  await pick('سامر عادل');
  await expect(
    active.getByRole('heading', { name: 'الزيارة الحالية — سامر عادل محمود' }),
  ).toBeVisible();
  await expect(active.getByText('الزيارة الأولى', { exact: true })).toBeVisible();
  await expect(active.getByText('لم تُطلب فحوص لهذه الزيارة بعد')).toBeVisible();
  await expect(active.locator('nav[aria-label="أقسام ملف المريض"] button')).toHaveCount(1);
  await expect(active.getByLabel('التاريخ المرضي', { exact: true })).toHaveCount(1);
  const savedVisit = async (bookingId: string) => {
    const data = await (await page.request.get(root + '/work-queue')).json();
    return data.rows.find((row: { id: string }) => row.id === bookingId).visit.id as string;
  };
  const samerVisit = await savedVisit(samerBooking.id);
  await page.screenshot({ path: info.outputPath('first-visit.png'), fullPage: true });
  const heading = active.locator('.workbench-visit-title');
  const savingIcon = heading.locator('.workbench-visit-actions .autosave');
  await expect(savingIcon).toHaveAttribute('title', 'تم الحفظ');
  if (info.project.name === 'desktop') {
    await setTheme(page, 'glass-dark');
    await heading.screenshot({ path: info.outputPath('save-complete.png') });
  }
  const savedColor = await savingIcon.evaluate((icon) => getComputedStyle(icon).color);
  const savedBackground = await savingIcon.evaluate(
    (icon) => getComputedStyle(icon).backgroundColor,
  );
  await zaidRow.getByRole('button', { name: 'نداء', exact: true }).click();
  await expect(zaidRow.getByRole('button', { name: 'إعادة النداء', exact: true })).toBeVisible();
  await expect(
    active.getByRole('heading', { name: 'الزيارة الحالية — سامر عادل محمود' }),
  ).toBeVisible();
  let release: () => void = () => {};
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const draftResponse = page.waitForResponse(
    (r) => r.url().endsWith('/visits/' + samerVisit) && r.request().method() === 'PATCH',
  );
  await page.route('**/visits/' + samerVisit, async (route) => {
    if (route.request().method() === 'PATCH') await hold;
    await route.continue();
  });
  await active.getByLabel('التاريخ المرضي', { exact: true }).fill('ملاحظة سامر الخاصة');
  await expect(savingIcon).toHaveAttribute('title', 'جارٍ الحفظ…');
  await expect(savingIcon).toHaveCSS('color', savedColor);
  await expect(savingIcon).toHaveCSS('background-color', savedBackground);
  await expect(savingIcon.locator('svg')).toHaveCSS('animation-name', 'workbench-save-spin');
  if (info.project.name === 'desktop') {
    await heading.screenshot({ path: info.outputPath('save-in-progress.png') });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(savingIcon.locator('svg')).toHaveCSS('animation-name', 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }
  await zaidRow.locator('.workbench-queue-name').click();
  await expect(
    active.getByRole('heading', { name: 'الزيارة الحالية — زيد عادل حسن' }),
  ).toBeVisible();
  await expect(active.getByLabel('التاريخ المرضي', { exact: true })).toHaveValue('');
  await expect(samerRow).toContainText('جارٍ الكشف');
  await expect(zaidRow).toContainText('جارٍ الكشف');
  await expect(active.getByText('تشخيص تجريبي سابق')).toBeVisible();
  await expect(active.getByText('وصفة تجريبية سابقة')).toBeVisible();
  await page.screenshot({ path: info.outputPath('returning-patient.png'), fullPage: true });
  release();
  expect((await draftResponse).ok()).toBeTruthy();
  const zaidVisit = await savedVisit(zaidBooking.id);
  await active.getByRole('button', { name: 'الزيارات', exact: true }).click();
  await active.locator('.workbench-patient .workbench-scroll').getByRole('button').first().click();
  const history = page.getByRole('dialog', { name: 'تفاصيل آخر زيارة' });
  await expect(history.getByText('تاريخ سابق', { exact: true })).toBeVisible();
  await history.getByRole('button', { name: 'إغلاق آخر زيارة' }).click();
  await active.getByRole('button', { name: 'معاينة الوصفة', exact: true }).click();
  const preview = page.getByRole('dialog', { name: 'معاينة الوصفة' });
  await expect(preview.getByText('زيد عادل حسن', { exact: true })).toBeVisible();
  await expect(preview.getByText('وصفة تجريبية سابقة', { exact: true })).toHaveCount(0);
  await preview.getByRole('button', { name: 'إغلاق المعاينة' }).click();
  await active.getByRole('button', { name: 'الملخّص', exact: true }).click();
  await active.getByLabel('التشخيص', { exact: true }).fill('تشخيص زيد الحالي');
  await pick('سامر عادل');
  await expect(active.getByLabel('التاريخ المرضي', { exact: true })).toHaveValue(
    'ملاحظة سامر الخاصة',
  );
  await expect(active.locator('.dynamic-medical-form')).toBeVisible();
  await expect(
    active.locator('.dynamic-medical-form').getByRole('heading', {
      name: /^(القلب|بيانات الزيارة المسجلة)$/,
    }),
  ).toHaveCount(0);
  await expect(active.getByRole('group', { name: 'العلامات الحيوية' })).toBeVisible();
  await active.getByLabel('ECG — وصف تخطيط القلب', { exact: true }).fill('ملاحظات تخطيط تجريبية');
  await expect(active.locator('.autosave')).toHaveText('تم الحفظ');
  const savedForm = await (
    await page.request.get(root + `/visits/${samerVisit}/medical-form`)
  ).json();
  expect(savedForm.form.values.ecg).toBe('ملاحظات تخطيط تجريبية');
  expect(savedForm.form.values.history).toBe('ملاحظة سامر الخاصة');
  await page.unroute('**/visits/' + samerVisit);
  await page.route('**/visits/' + samerVisit, async (route) => {
    if (route.request().method() === 'PATCH') return route.abort();
    await route.continue();
  });
  await active.getByLabel('العلاج', { exact: true }).fill('ملاحظة تبقى عند تعذّر الحفظ');
  await expect(active.locator('.autosave')).toHaveText('تعذّر الحفظ');
  await expect(active.getByLabel('العلاج', { exact: true })).toHaveValue(
    'ملاحظة تبقى عند تعذّر الحفظ',
  );
  await active.getByRole('button', { name: 'إكمال الزيارة', exact: true }).click();
  await expect(samerRow).toContainText('جارٍ الكشف');
  await expect(active.locator('.autosave')).toHaveText('تعذّر الحفظ');
  await page.unroute('**/visits/' + samerVisit);
  await active.getByRole('button', { name: 'إعادة المحاولة', exact: true }).click();
  await expect(active.locator('.autosave')).toHaveText('تم الحفظ');
  await setTheme(page, 'dark');
  const form = active.locator('.workbench-form-body');
  await form.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await expect(active.getByRole('button', { name: 'إكمال الزيارة', exact: true })).toBeInViewport();
  if (info.project.name === 'desktop') {
    const savedPosition = await form.evaluate((node) => node.scrollTop);
    expect(savedPosition).toBeGreaterThan(0);
    await zaidRow.locator('.workbench-queue-name').click();
    await expect(
      active.getByRole('heading', { name: 'الزيارة الحالية — زيد عادل حسن' }),
    ).toBeVisible();
    await pick('سامر عادل');
    await expect.poll(() => form.evaluate((node) => node.scrollTop)).toBeCloseTo(savedPosition, -1);
    await expect(page.locator('.workbench-queue h2')).toBeInViewport();
    await expect(active.getByRole('heading', { name: 'ملف المريض', exact: true })).toBeInViewport();
    const grip = page.getByRole('separator', { name: 'تغيير عرض القائمة', exact: true });
    await grip.press('Home');
    await expect
      .poll(async () => (await page.locator('.workspace-sidebar').boundingBox())!.width)
      .toBe(76);
    await page.screenshot({ path: info.outputPath('workbench-compact-dark.png'), fullPage: true });
    await grip.press('End');
    await expect(grip).toHaveAttribute('aria-valuenow', '220');
    await expect(page.locator('.workspace-sidebar')).toHaveCSS('width', '220px');
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight))
      .toBe(0);
    const sidebar = (await page.locator('.workspace-sidebar').boundingBox())!;
    for (const selector of ['.global-theme', '.workbench-queue']) {
      await expect
        .poll(async () => {
          const rect = (await page.locator(selector).boundingBox())!;
          return rect.x + rect.width;
        })
        .toBeLessThan(sidebar.x);
    }
  }
  await setTheme(page, 'glass-dark');
  await page.screenshot({ path: info.outputPath('workbench-glass-dark.png'), fullPage: true });
  await setTheme(page, 'glass');
  await page.screenshot({ path: info.outputPath('workbench-glass.png'), fullPage: true });
  await setTheme(page, 'light');
  await page.screenshot({ path: info.outputPath('workbench-light.png'), fullPage: true });
  await active.getByRole('button', { name: 'طلب فحص', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'طلب فحص — سامر عادل محمود' });
  await expect(dialog.getByLabel('البحث في دليل الفحوص')).toBeFocused();
  for (const name of ['فحص تجريبي أول', 'فحص تجريبي ثان']) {
    await dialog.getByLabel('البحث في دليل الفحوص').fill(name);
    await dialog.getByLabel('البحث في دليل الفحوص').press('Enter');
  }
  await dialog.getByRole('button', { name: 'تأكيد الطلب', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(active.getByText('بانتظار النتيجة', { exact: true })).toHaveCount(2);
  await zaidRow.locator('.workbench-queue-name').click();
  const resultsTab = await page.context().newPage();
  await resultsTab.goto('/clinic');
  await resultsTab.getByTitle('سامر عادل محمود', { exact: true }).click();
  await resultsTab.getByText('إدارة الطلبات والربط بالجهات', { exact: true }).click();
  for (const title of ['فحص تجريبي أول', 'فحص تجريبي ثان']) {
    const order = resultsTab.getByRole('region', { name: 'طلب ' + title });
    await order.getByLabel('نص النتيجة — ' + title).fill('نتيجة تجريبية — ' + title);
    await order.getByRole('button', { name: 'إضافة نتيجة مرتبطة بالطلب' }).click();
    await expect(order.getByLabel('نص النتيجة — ' + title)).toHaveValue('');
  }
  await resultsTab.close();
  await expect(samerRow.getByRole('img', { name: 'نتائج جديدة' })).toBeVisible({ timeout: 25000 });
  await expect(page.getByRole('button', { name: /الإشعارات · .* غير مقروء/ })).toBeVisible();
  await expect(
    active.getByRole('heading', { name: 'الزيارة الحالية — زيد عادل حسن' }),
  ).toBeVisible();
  await expect(page.locator('main > .notice.error')).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath('result-arrived-while-on-other-visit.png'),
    fullPage: true,
  });
  await active.getByRole('button', { name: 'إكمال الزيارة', exact: true }).click();
  await expect(zaidRow).toContainText('تم الكشف');
  await expect(samerRow).toContainText('جارٍ الكشف');
  await zaidRow.locator('.workbench-queue-name').dblclick();
  expect(await savedVisit(zaidBooking.id)).toBe(zaidVisit);
  await pick('سامر عادل');
  await expect(active.getByRole('button', { name: /^الفحوص\s*٢$/ })).toBeVisible();
  await active.getByRole('button', { name: 'عرض النتيجة', exact: true }).first().click();
  await expect(page.getByRole('dialog').getByText(/نتيجة تجريبية/)).toBeVisible();
  await expect(active.getByRole('button', { name: /^الفحوص\s*١$/ })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'إغلاق', exact: true }).click();
  await expect(samerRow.getByRole('img', { name: 'نتائج جديدة' })).toBeVisible();
  await page.reload();
  await pick('سامر عادل');
  await expect(active.getByRole('button', { name: /^الفحوص\s*١$/ })).toBeVisible();
  await active.getByRole('button', { name: 'عرض النتيجة', exact: true }).last().click();
  await expect(active.getByRole('button', { name: 'الفحوص', exact: true })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'إغلاق', exact: true }).click();
  await expect(samerRow.getByRole('img', { name: 'نتائج جديدة' })).toHaveCount(0);
  await page.reload();
  await expect(samerRow.getByRole('img', { name: 'نتائج جديدة' })).toHaveCount(0);
});
