import { expectAlignedControls } from './control-alignment';
import { setTheme } from './theme-helper';
import 'dotenv/config';
import { test, expect, type Page } from '@playwright/test';
import { provisionTestClient } from './client-fixture';
const nav = async (page: Page, label: string) => {
  const menu = page.getByRole('button', { name: 'فتح قائمة المجمع', exact: true });
  if (page.viewportSize()!.width <= 800) {
    await expect(menu).toBeVisible();
    if ((await menu.getAttribute('aria-expanded')) !== 'true') await menu.click();
  }
  await page
    .getByRole('navigation', { name: 'تنقل المجمع' })
    .getByRole('button', { name: label, exact: true })
    .click();
};
const save = async (page: Page) => {
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
};
test('ClinicOS+ manages shared reception, doctor queues, internal lab requests, payments and all nine real screens', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(10000);
  const browserErrors: string[] = [];
  page.on('pageerror', (e) => browserErrors.push(e.message));
  await provisionTestClient(page.context(), baseURL!, {
    clientType: 'medical_complex',
    name: 'مدير تجريبي',
    username: 'complex-ui-' + crypto.randomUUID(),
    password: 'testpass',
    organizationName: 'مجمع الرافدين التجريبي',
    branchName: 'المقر الرئيسي',
  });
  await page.goto('/systems/ClinicOS%2B', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await expect(page).toHaveURL(/\/complex/);
  await expect(page.getByRole('heading', { name: 'نظرة عامة', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const dialog = page.getByRole('dialog');
  for (const [name, room] of [
    ['طبيب تجريبي ١', 'غرفة ١'],
    ['طبيب تجريبي ٢', 'غرفة ٢'],
  ]) {
    await nav(page, 'الأطباء والعيادات');
    await page.getByRole('button', { name: 'إضافة طبيب', exact: true }).click();
    await dialog.getByLabel('الاسم', { exact: true }).fill(name);
    await dialog.getByLabel('الغرفة', { exact: true }).fill(room);
    await dialog.getByLabel('الدوام', { exact: true }).fill('٤–٨ مساءً');
    await dialog.getByLabel('الاختصاص', { exact: true }).fill('طب عام');
    await save(page);
  }
  await nav(page, 'الاستقبال المشترك');
  await expectAlignedControls(page.locator('.cx-toolbar').first().locator('.cx-search, button'), 3);
  await page.getByRole('button', { name: 'تسجيل مراجع جديد', exact: true }).click();
  await dialog.getByLabel('اسم المراجع', { exact: true }).fill('مراجع تجريبي موحد');
  await dialog.getByLabel('الهاتف', { exact: true }).fill('000');
  await save(page);
  for (const doctor of ['طبيب تجريبي ١', 'طبيب تجريبي ٢']) {
    await page.getByRole('button', { name: 'إضافة للدور', exact: true }).first().click();
    await dialog.getByLabel('الطبيب أو القسم', { exact: true }).selectOption({ label: doctor });
    await expect(dialog).toContainText('الغرفة:');
    await save(page);
  }
  const queues = page
    .locator('.cx-panel')
    .filter({ has: page.getByRole('heading', { name: 'جدول الدور', exact: true }) });
  await expect(queues.getByRole('row').filter({ hasText: 'مراجع تجريبي موحد' })).toHaveCount(2);
  for (const row of await queues.getByRole('row').filter({ hasText: 'مراجع تجريبي موحد' }).all())
    await expect(row.getByRole('cell').first()).toHaveText('١');
  await nav(page, 'الأطباء والعيادات');
  await page
    .locator('.cx-doctor')
    .filter({ hasText: 'طبيب تجريبي ١' })
    .getByRole('button', { name: 'إدارة العيادة', exact: true })
    .click();
  await page.getByRole('button', { name: 'تعديل الدوام والغرفة', exact: true }).click();
  await dialog.getByLabel('الغرفة', { exact: true }).fill('غرفة ٣');
  await save(page);
  await page.getByRole('link', { name: 'مساحة الطبيب', exact: true }).first().click();
  await expect(page.locator('.clinic-shell')).toBeVisible();
  if (page.viewportSize()!.width <= 800) {
    const clinicMenu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
    await clinicMenu.click({ timeout: 30000 });
  }
  await page.getByRole('link', { name: 'العودة للمجمع', exact: true }).click();
  await nav(page, 'الأقسام');
  await page.getByRole('button', { name: 'إضافة قسم', exact: true }).click();
  await dialog.getByLabel('الاسم', { exact: true }).fill('مختبر التحاليل التجريبي');
  await dialog.getByLabel('نوع القسم', { exact: true }).selectOption('pathology');
  await dialog.getByLabel('الغرفة', { exact: true }).fill('غرفة المختبر');
  await save(page);
  await page.getByRole('button', { name: 'طلب داخلي جديد', exact: true }).click();
  await dialog
    .getByLabel('العيادة المرسلة', { exact: true })
    .selectOption({ label: 'طبيب تجريبي ١' });
  await dialog.getByLabel('الخدمة المطلوبة', { exact: true }).fill('تحليل تجريبي CBC');
  await save(page);
  await expect(page.getByRole('row').filter({ hasText: 'تحليل تجريبي CBC' })).toContainText(
    'مسجّل',
  );
  await page
    .locator('.cx-department')
    .filter({ hasText: 'مختبر التحاليل التجريبي' })
    .getByRole('link', { name: 'فتح القسم', exact: false })
    .click();
  await expect(
    page.getByRole('heading', { name: 'الطلبات الداخلية الواردة', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('تحليل تجريبي CBC', { exact: false }).first()).toBeVisible();
  const departmentMenu = page.getByRole('button', { name: 'فتح قائمة النظام', exact: true });
  if (page.viewportSize()!.width <= 800) await departmentMenu.click();
  await page.getByRole('link', { name: 'العودة إلى المجمع', exact: true }).click();
  await nav(page, 'الحسابات');
  await page.getByRole('button', { name: 'تسجيل دفعة', exact: true }).click();
  await dialog
    .getByLabel('الموقع أو القسم', { exact: true })
    .selectOption({ label: 'طبيب تجريبي ١ — غرفة ٣' });
  await dialog.getByLabel('المبلغ — د.ع', { exact: true }).fill('25000');
  await dialog.getByLabel('البيان', { exact: true }).fill('مقبوض تجريبي');
  await save(page);
  await expect(page.locator('.cx-metric').filter({ hasText: 'المقبوض' })).toContainText('٢٥٬٠٠٠');
  await nav(page, 'المخزون والمشتريات');
  await page.getByRole('button', { name: 'تسجيل شراء', exact: true }).click();
  await dialog
    .getByLabel('الموقع المصدر', { exact: true })
    .selectOption({ label: 'طبيب تجريبي ١ — غرفة ٣' });
  await dialog.getByLabel('اسم الصنف', { exact: true }).fill('قفازات تجريبية');
  await dialog.getByLabel('الكمية', { exact: true }).fill('10');
  await dialog.getByLabel('تكلفة الوحدة — د.ع', { exact: true }).fill('1000');
  await dialog.getByLabel('المورّد', { exact: true }).fill('مورد تجريبي');
  await save(page);
  await expect(page.getByRole('row').filter({ hasText: 'قفازات تجريبية' })).toContainText('١٠');
  await page.getByRole('button', { name: 'نقل بين الأقسام', exact: true }).click();
  await dialog
    .getByLabel('الموقع المصدر', { exact: true })
    .selectOption({ label: 'طبيب تجريبي ١ — غرفة ٣' });
  await dialog
    .getByLabel('الموقع المستلم', { exact: true })
    .selectOption({ label: 'مختبر التحاليل التجريبي — غرفة المختبر' });
  await dialog.getByLabel('الكمية', { exact: true }).fill('4');
  await save(page);
  await expect(page.getByRole('row').filter({ hasText: 'قفازات تجريبية' })).toHaveCount(2);
  await nav(page, 'إعدادات المجمع');
  await page.getByRole('button', { name: 'تعديل وحفظ الإعدادات', exact: true }).click();
  await dialog.getByLabel('اسم المجمع', { exact: true }).fill('مجمع الرافدين — تجربة محفوظة');
  await dialog.getByLabel('الغرف', { exact: true }).fill('١،٢،٣ والمختبر');
  await dialog.getByLabel('تعليمات الدور', { exact: true }).fill('دور مستقل لكل وجهة');
  await save(page);
  await page.reload();
  await expect(page.locator('.global-theme .workspace-heading')).toContainText(
    'مجمع الرافدين — تجربة محفوظة',
  );
  await nav(page, 'شاشة الانتظار');
  const combined = await page
    .getByRole('link', { name: 'فتح الشاشة الشاملة', exact: true })
    .getAttribute('href');
  const org = new URL('http://localhost' + combined).searchParams.get('org');
  const state = await (await page.request.get('/api/complex/' + org)).json();
  const queued = state.queues[0],
    destination = state.destinations.find((d: any) => d.id === queued.destinationId);
  expect(
    (
      await page.request.post(
        '/api/organizations/' +
          org +
          '/clinic/' +
          destination.branchId +
          '/queue/' +
          queued.clinicalQueueId +
          '/start',
        { headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' }, data: {} },
      )
    ).status(),
  ).toBe(201);
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(combined!);
  await expect(page.locator('.waiting-person')).toHaveCount(2);
  await expect(page.locator('.waiting-person.current')).toHaveCount(1);
  await expect(page.locator('.waiting-person').first()).toContainText('طبيب تجريبي');
  await page.screenshot({ path: info.outputPath('complex-waiting-16-9.png'), fullPage: true });
  await page.getByRole('link', { name: 'العودة لمساحة العمل', exact: true }).click();
  await page.setViewportSize(viewport);
  for (const theme of ['glass', 'light', 'dark']) {
    await setTheme(page, theme);
    for (const label of [
      'نظرة عامة',
      'الاستقبال المشترك',
      'شاشة الانتظار',
      'الأطباء والعيادات',
      'الأقسام',
      'الفريق والصلاحيات',
      'الحسابات',
      'المخزون والمشتريات',
      'سجل النشاط',
      'إعدادات المجمع',
    ]) {
      await nav(page, label);
      if (label === 'سجل النشاط')
        await expectAlignedControls(
          page.locator('.cx-toolbar').first().locator('.cx-search, input[type="date"], select'),
          5,
        );
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(label);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
        false,
      );
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(170);
      await page.screenshot({
        path: info.outputPath(theme + '-' + label + '.png'),
        fullPage: true,
        animations: 'disabled',
      });
    }
  }
  await nav(page, 'إعدادات المجمع');
  await page.getByRole('tab', { name: 'المظهر', exact: true }).click();
  const controls = page.locator('.cx-panel');
  await controls.getByRole('button', { name: 'الوضع الداكن', exact: true }).click();
  await controls.getByRole('button', { name: 'التأثير الزجاجي', exact: true }).click();
  await expect(
    page.locator('.global-theme').getByRole('button', { name: 'التأثير الزجاجي', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'glass');
  expect(browserErrors).toEqual([]);
});
