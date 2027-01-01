import 'dotenv/config';
import PizZip from 'pizzip';
import { sampleTemplate, wordType } from './word-template-fixture';
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { provisionSpecialist } from './specialist-fixture';
import { baghdadDay, addDays } from '../../packages/config/src/clinic-time';
import { setTheme } from './theme-helper';
const headers = (origin: string) => ({ Origin: origin, 'X-Clinicos-CSRF': '1' });
async function scopes(context: BrowserContext) {
  const me = await (await context.request.get('/api/auth/me')).json();
  return { org: me.workspaces[0].id, branch: me.workspaces[0].branches[0].id };
}
async function post(context: BrowserContext, origin: string, path: string, data: unknown) {
  const r = await context.request.post(path, { headers: headers(origin), data });
  expect(r.status(), path + ': ' + (await r.text())).toBe(201);
  return r.json();
}
async function clinicNav(page: Page, label: string) {
  const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.locator('.clinic-sidebar').getByRole('button', { name: label, exact: true }).click();
}
async function pairUI(source: Page, target: Page) {
  const targetTab = target.url().includes('/PharmaOS') ? 'الفريق والدعوات' : 'الربط مع الأنظمة';
  await target.getByRole('tab', { name: targetTab, exact: true }).click();
  await target.getByRole('button', { name: 'إنشاء رمز ربط مؤقت', exact: true }).click();
  const field = target.getByRole('textbox', { name: 'رمز الربط المؤقت', exact: true });
  await expect(field).toHaveValue(/^[a-f0-9]{64}$/);
  const code = await field.inputValue();
  await clinicNav(source, 'إعدادات العيادة');
  await expect(source.getByRole('tab', { name: 'الربط مع الأنظمة', exact: true })).toHaveCount(0);
  await source.getByRole('tab', { name: 'الفريق والدعوات', exact: true }).click();
  const team = source.getByRole('tabpanel', { name: 'الفريق والدعوات', exact: true });
  await expect(team.getByRole('heading', { name: 'إضافة سكرتير', exact: true })).toBeVisible();
  const panel = team.getByRole('region', { name: 'ربط الأنظمة', exact: true });
  await panel.getByRole('textbox', { name: 'رمز ربط الجهة المستقبلة', exact: true }).fill(code);
  await panel.getByRole('button', { name: 'معاينة الجهة', exact: true }).click();
  await panel.getByRole('checkbox').check();
  await panel.getByRole('button', { name: 'تفعيل الربط', exact: true }).click();
  await expect(panel.getByRole('status')).toContainText('تم تفعيل الربط');
}
async function provisionClinic(page: Page, origin: string) {
  await provisionTestClient(page.context(), origin, {
    name: 'طبيب ربط صناعي',
    username: 'link-ui-' + randomUUID(),
    password: randomBytes(6).toString('hex'),
    organizationName: 'عيادة ربط صناعية',
    branchName: 'موقع العيادة الصناعي',
  });
  const { org, branch } = await scopes(page.context()),
    root = `/api/organizations/${org}/clinic/${branch}`;
  const { clinicName, branchName, branchId, organizationId, ...profile } = await (
    await page.request.get(root + '/profile')
  ).json();
  expect(
    (
      await page.request.patch(root + '/profile', {
        headers: headers(origin),
        data: { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] },
      })
    ).status(),
  ).toBe(200);
  const p = await post(page.context(), origin, root + '/patients', {
      name: 'مريض ربط صناعي',
      phone: '000',
      sex: 'male',
      ageValue: 30,
      ageUnit: 'years',
    }),
    q = await post(page.context(), origin, root + '/queue', {
      patientId: p.id,
      day: baghdadDay(),
      walkIn: true,
    }),
    v = await post(page.context(), origin, root + '/queue/' + q.id + '/start', {});
  await page.goto('/clinic');
  return { root, visit: v, org, branch };
}
async function shots(page: Page, region: string, info: any, prefix: string) {
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    // Hide only fixed chrome while capturing a scrolled component; application styles are unchanged.
    const chrome = await page.addStyleTag({
      content: '.global-theme { visibility: hidden !important; }',
    });
    try {
      await page
        .getByRole('region', { name: region, exact: true })
        .screenshot({ path: info.outputPath(prefix + '-' + theme + '.png') });
    } finally {
      await chrome.evaluate((e) => e.remove());
    }
  }
}
test('ClinicOS pairs with LabOS, sends once after a lost reply, and receives an approved late result in the same visit', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(12000);
  const source = await provisionClinic(page, baseURL!),
    ctx = await browser.newContext({
      baseURL,
      viewport: page.viewportSize(),
      isMobile: info.project.name !== 'desktop',
      hasTouch: info.project.name !== 'desktop',
    });
  try {
    await provisionSpecialist(ctx, baseURL!, 'LabOS');
    const target = await scopes(ctx),
      base = '/api/specialist/LabOS/' + target.branch,
      lab = await ctx.newPage();
    lab.setDefaultTimeout(12000);
    await lab.goto('/systems/LabOS?specialty=pathology&view=settings');
    await lab.getByRole('tab', { name: 'إعدادات الاختصاص', exact: true }).click();
    await lab.getByLabel('رمز الخدمة', { exact: true }).fill('LINKED_TEST');
    await lab.getByLabel('اسم الخدمة', { exact: true }).fill('فحص ربط صناعي');
    await lab.getByLabel('السعر الافتراضي (د.ع)', { exact: true }).fill('1000');
    await lab.getByRole('button', { name: 'حفظ الخدمة ونشر قالبها', exact: true }).click();
    await expect(lab.getByRole('status').filter({ hasText: 'تم حفظ العملية' })).toBeVisible();
    await pairUI(page, lab);
    const links = await (
      await page.request.get(source.root + '/visits/' + source.visit.id + '/transfers/connections')
    ).json();
    expect(links).toHaveLength(1);
    await clinicNav(page, 'مساحة العمل');
    await page.getByLabel('التاريخ المرضي', { exact: true }).fill('كشف ربط صناعي');
    await page.getByText('إدارة الطلبات والربط بالجهات', { exact: true }).click();
    await page.getByLabel('اسم الفحص المطلوب', { exact: true }).fill('فحص صناعي يصل للمختبر');
    await page
      .getByLabel('تفاصيل طلب الفحص', { exact: true })
      .fill('تفاصيل صناعية محددة للجهة المختارة');
    await page.getByRole('button', { name: 'حفظ مسودة طلب الفحص', exact: true }).click();
    const order = page.getByRole('region', { name: 'طلب فحص صناعي يصل للمختبر', exact: true });
    await order.getByRole('button', { name: 'اعتماد الطلب', exact: true }).click();
    const current = await (
      await page.request.get(source.root + '/visits/' + source.visit.id + '/orders')
    ).json();
    const o = current.rows[0];
    await page.getByText('إرسال طلب أو وصفة إلى جهة مرتبطة', { exact: true }).click();
    const transfer = page.getByRole('region', { name: 'إرسال واستلام بين الأنظمة', exact: true });
    await transfer.getByLabel('مستند التحويل', { exact: true }).selectOption(o.id);
    await transfer.getByLabel('جهة التحويل', { exact: true }).selectOption(links[0].id);
    await transfer.getByRole('checkbox').check();
    let firstKey = '';
    await page.route(
      '**/visits/*/transfers',
      async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        firstKey = route.request().postDataJSON().requestKey;
        expect((await route.fetch()).status()).toBe(201);
        await route.abort('failed');
      },
      { times: 1 },
    );
    await transfer.getByRole('button', { name: 'إرسال إلى الجهة المرتبطة', exact: true }).click();
    await expect(transfer.getByRole('alert')).toContainText('إذا انقطع الرد');
    const retry = page.waitForRequest(
      (r) => r.method() === 'POST' && r.url().endsWith('/transfers'),
    );
    await transfer.getByRole('button', { name: 'إرسال إلى الجهة المرتبطة', exact: true }).click();
    expect((await retry).postDataJSON().requestKey).toBe(firstKey);
    await expect(transfer.getByRole('status')).toContainText('تم إرسال المستند');
    const sent = (
      await (
        await page.request.get(source.root + '/visits/' + source.visit.id + '/transfers')
      ).json()
    )[0];
    await page.getByRole('button', { name: 'إكمال الزيارة', exact: true }).click();
    await expect(
      page.locator('.workbench-visit-title').getByText('تم الكشف', { exact: true }),
    ).toBeVisible();
    await lab.goto('/systems/LabOS?specialty=pathology&view=requests');
    const inbox = lab.getByRole('region', { name: 'التحويلات الواردة من العيادات', exact: true });
    await expect(inbox).toContainText('مريض ربط صناعي');
    const catalog = await (await ctx.request.get(base + '/operations?specialty=pathology')).json();
    await inbox
      .getByLabel('خدمة التحويل ' + sent.reference, { exact: true })
      .selectOption(catalog.catalog[0].versions[0].id);
    await inbox.getByRole('checkbox').check();
    await inbox.getByRole('button', { name: 'قبول وإنشاء طلب الفحص', exact: true }).click();
    await expect(inbox.getByRole('status')).toContainText('تم حفظ حالة التحويل');
    await lab.getByRole('button', { name: 'فتح الطلب', exact: true }).click();
    await lab
      .getByLabel('الفحوصات والنتائج والوحدات', { exact: true })
      .first()
      .fill('نتيجة ربط صناعية معتمدة بعد إكمال الزيارة');
    await lab.getByRole('button', { name: 'بدء الإجراء', exact: true }).click();
    await lab.getByRole('button', { name: 'إرسال للاعتماد', exact: true }).click();
    await lab.getByRole('button', { name: 'اعتماد التقرير', exact: true }).click();
    await expect(
      inbox.getByRole('button', { name: 'إرسال النتيجة المعتمدة للطبيب', exact: true }),
    ).toBeEnabled();
    lab.once('dialog', (d) => d.accept());
    await inbox.getByRole('button', { name: 'إرسال النتيجة المعتمدة للطبيب', exact: true }).click();
    await expect(inbox).toContainText('مكتمل');
    await shots(lab, 'التحويلات الواردة من العيادات', info, 'lab-incoming');
    await page.getByRole('button', { name: 'عرض النتيجة', exact: true }).click();
    const resultDialog = page.getByRole('dialog');
    await expect(resultDialog).toContainText('نتيجة ربط صناعية معتمدة بعد إكمال الزيارة');
    await resultDialog.getByRole('button', { name: 'إغلاق', exact: true }).click();
    if (!(await transfer.isVisible()))
      await page.getByText('إرسال طلب أو وصفة إلى جهة مرتبطة', { exact: true }).click();
    await transfer.getByRole('button', { name: 'تحديث التحويلات والنتائج', exact: true }).click();
    await expect(transfer).toContainText('مكتمل');
    await shots(page, 'إرسال واستلام بين الأنظمة', info, 'doctor-transfer');
    const data = await (
      await page.request.get(source.root + '/notifications?status=all&category=clinical&page=1')
    ).json();
    expect(data.rows.filter((r: any) => r.orderId === o.id)).toHaveLength(1);
  } finally {
    await ctx.close();
  }
});
test('ClinicOS sends a finalized prescription and PharmaOS links an explicit normal checkout without a second stock deduction', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(12000);
  const source = await provisionClinic(page, baseURL!),
    ctx = await browser.newContext({
      baseURL,
      viewport: page.viewportSize(),
      isMobile: info.project.name !== 'desktop',
      hasTouch: info.project.name !== 'desktop',
    });
  try {
    await provisionSpecialist(ctx, baseURL!, 'PharmaOS');
    const target = await scopes(ctx),
      base = '/api/specialist/PharmaOS/' + target.branch,
      pharma = await ctx.newPage();
    pharma.setDefaultTimeout(12000);
    await pharma.goto('/systems/PharmaOS?view=settings');
    await pharma.getByLabel('ملف قالب الوصفة', { exact: true }).setInputFiles({
      name: 'pharmacy-prescription.docx',
      mimeType: wordType,
      buffer: sampleTemplate(),
    });
    await pharma.getByRole('button', { name: 'حفظ قالب الوصفة', exact: true }).click();
    await expect(pharma.getByText('تم حفظ قالب الوصفة.', { exact: true })).toBeVisible();
    await pairUI(page, pharma);
    const p = await post(ctx, baseURL!, base + '/products', {
        name: 'دواء ربط صناعي',
        barcode: randomUUID(),
        unit: 'حبة',
        price: 100,
      }),
      supplier = await post(ctx, baseURL!, base + '/contacts', {
        name: 'مورد ربط صناعي',
        kind: 'supplier',
      });
    await post(ctx, baseURL!, base + '/purchases', {
      requestKey: randomUUID(),
      contactId: supplier.id,
      day: baghdadDay(),
      paid: 0,
      lines: [
        {
          productId: p.id,
          batch: 'SYNTHETIC-LINK',
          expiresOn: addDays(baghdadDay(), 90),
          quantity: 10,
          unitCost: 50,
        },
      ],
    });
    await clinicNav(page, 'مساحة العمل');
    await page.getByLabel('التاريخ المرضي', { exact: true }).fill('كشف وصفة صناعية للربط');
    await page.getByText('الوصفة والمتابعة والمواد', { exact: true }).click();
    await page.getByRole('button', { name: 'إضافة دواء', exact: true }).click();
    await page.getByLabel('اسم الدواء 1', { exact: true }).fill('دواء ربط صناعي');
    await page
      .getByLabel('الجرعة المكتوبة من الطبيب 1', { exact: true })
      .fill('جرعة مكتوبة يدوياً للاختبار');
    await page.getByRole('button', { name: 'حفظ الوصفة المنظمة', exact: true }).click();
    await expect(page.getByText('تم حفظ الوصفة', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'إكمال الزيارة', exact: true }).click();
    await expect(
      page.locator('.workbench-visit-title').getByText('تم الكشف', { exact: true }),
    ).toBeVisible();
    await page.getByText('إدارة الطلبات والربط بالجهات', { exact: true }).click();
    await page.getByText('إرسال طلب أو وصفة إلى جهة مرتبطة', { exact: true }).click();
    const transfer = page.getByRole('region', { name: 'إرسال واستلام بين الأنظمة', exact: true });
    await transfer.getByLabel('مستند التحويل', { exact: true }).selectOption('prescription');
    const links = await (
      await page.request.get(source.root + '/visits/' + source.visit.id + '/transfers/connections')
    ).json();
    await transfer.getByLabel('جهة التحويل', { exact: true }).selectOption(links[0].id);
    await transfer.getByRole('checkbox').check();
    await transfer.getByRole('button', { name: 'إرسال إلى الجهة المرتبطة', exact: true }).click();
    await expect(transfer.getByRole('status')).toContainText('تم إرسال المستند');
    const sent = (
      await (
        await page.request.get(source.root + '/visits/' + source.visit.id + '/transfers')
      ).json()
    )[0];
    await pharma.goto('/systems/PharmaOS?view=sales');
    const inbox = pharma.getByRole('region', {
      name: 'التحويلات الواردة من العيادات',
      exact: true,
    });
    await expect(inbox).toContainText('جرعة مكتوبة يدوياً للاختبار');
    expect((await ctx.request.get(base + '/transfers/' + sent.id + '/prescription-document')).status()).toBe(404);
    await inbox.getByRole('checkbox').check();
    await inbox.getByRole('button', { name: 'استلام الوصفة', exact: true }).click();
    await expect(inbox.getByRole('status')).toContainText('تم حفظ حالة التحويل');
    const received = (await (await ctx.request.get(base + '/transfers')).json())[0];
    const [download] = await Promise.all([
      pharma.waitForEvent('download'),
      inbox.getByRole('button', { name: 'تنزيل الوصفة بصيغة Word', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`prescription-${received.id}.docx`);
    const wordResponse = await ctx.request.get(base + '/transfers/' + received.id + '/prescription-document');
    expect(wordResponse.status()).toBe(200);
    const { document } = await wordResponse.json();
    const text = new PizZip(Buffer.from(document, 'base64')).file('word/document.xml')!.asText();
    expect(text).toContain('جرعة مكتوبة يدوياً للاختبار');
    await pharma
      .getByLabel('عميل الفاتورة', { exact: true })
      .selectOption(received.targetContactId);
    await pharma.getByRole('button', { name: 'إضافة دواء ربط صناعي', exact: true }).click();
    await pharma.evaluate(() => { window.print = () => {}; });
    await pharma.getByRole('button', { name: 'إتمام البيع', exact: true }).click();
    const saved = pharma.waitForResponse(
      (r) => r.url().endsWith('/sales') && r.request().method() === 'POST',
    );
    await pharma.getByRole('dialog').getByRole('button', { name: 'حفظ', exact: true }).click();
    const sale = await (await saved).json();
    await pharma
      .getByRole('dialog')
      .filter({ hasText: 'طباعة الفاتورة' })
      .getByRole('button', { name: 'إغلاق', exact: true })
      .click();
    await expect(pharma.getByRole('dialog')).not.toBeVisible();
    await inbox
      .getByLabel('فاتورة التحويل ' + sent.reference, { exact: true })
      .selectOption(sale.id);
    await inbox.getByRole('checkbox').check();
    await inbox
      .getByRole('button', { name: 'توثيق صرف الوصفة وإبلاغ الطبيب', exact: true })
      .click();
    await expect(inbox).toContainText('مكتمل');
    const data = await (await ctx.request.get(base)).json();
    expect(data.products.find((v: any) => v.id === p.id).batches[0].quantity).toBe(9);
    await shots(pharma, 'التحويلات الواردة من العيادات', info, 'pharmacy-incoming');
    if (!(await transfer.isVisible()))
      await page.getByText('إرسال طلب أو وصفة إلى جهة مرتبطة', { exact: true }).click();
    await transfer.getByRole('button', { name: 'تحديث التحويلات والنتائج', exact: true }).click();
    await expect(transfer).toContainText('مكتمل');
    await shots(page, 'إرسال واستلام بين الأنظمة', info, 'doctor-prescription-transfer');
  } finally {
    await ctx.close();
  }
});
