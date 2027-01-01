import 'dotenv/config';
import { test, expect, type Page } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { provisionSpecialist } from './specialist-fixture';
import { provisionTestClient } from './client-fixture';
import { reportGo, openNotifications } from './clinic-report-fixture';
import { baghdadDay, addDays } from '../../packages/config/src/clinic-time';
import { setTheme } from './theme-helper';
import { expectAlignedControls } from './control-alignment';
import { database } from '../../apps/api/src/database';
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(12000);
});
const headers = (origin: string) => ({ Origin: origin, 'X-Clinicos-CSRF': '1' });
async function specialistNav(page: Page, label: string) {
  const toggle = page.getByRole('button', { name: 'فتح قائمة النظام', exact: true });
  if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) !== 'true')
    await toggle.click();
  await page.getByRole('navigation').getByRole('button', { name: label, exact: true }).click();
}
async function complexNav(page: Page, label: string) {
  await expect(page.locator('.cx-shell')).not.toHaveAttribute('inert', '');
  const toggle = page.getByRole('button', { name: 'فتح قائمة المجمع', exact: true });
  if (page.viewportSize()!.width <= 800) {
    await expect(toggle).toBeVisible();
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  }
  await page
    .getByRole('navigation', { name: 'تنقل المجمع' })
    .getByRole('button', { name: label, exact: true })
    .click();
}
async function scopes(page: Page) {
  const me = await (await page.request.get('/api/auth/me')).json(),
    org = me.workspaces[0],
    branch = org.branches[0];
  return { org: org.id, branch: branch.id };
}
async function post(page: Page, origin: string, path: string, data: unknown) {
  const r = await page.request.post(path, { headers: headers(origin), data });
  expect(r.status(), path + ': ' + (await r.text())).toBe(201);
  return r.json();
}
async function shot(page: Page, info: any, prefix: string) {
  const sidebar = page.locator('.workspace-sidebar');
  await expect(sidebar).toHaveCSS('width', '220px');
  await expect(sidebar.locator('.workspace-sidebar-nav')).toHaveCSS('overflow-y', 'auto');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-size', '18px');
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(120);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    await page.screenshot({ path: info.outputPath(prefix + '-' + theme + '.png'), fullPage: true });
  }
}
test('PharmaOS verifies unit checkout, returns, counts, expense payments and a frozen cash shift in the actual interface', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(150000);
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  const { branch } = await scopes(page),
    base = '/api/specialist/PharmaOS/' + branch;
  const p = await post(page, baseURL!, base + '/products', {
      name: 'دواء صناعي للتجربة',
      barcode: 'SYNTHETIC-' + randomUUID(),
      unit: 'حبة',
      price: 100,
      units: [{ label: 'شريط', factor: 10, price: 900 }],
    }),
    supplier = await post(page, baseURL!, base + '/contacts', {
      name: 'مورد صناعي',
      kind: 'supplier',
    });
  const free = await post(page, baseURL!, base + '/products', {
    name: 'هدية صناعية بسعر صفر',
    barcode: 'SYNTHETIC-FREE-' + randomUUID(),
    unit: 'حبة',
    price: 0,
  });
  await post(page, baseURL!, base + '/purchases', {
    contactId: supplier.id,
    requestKey: randomUUID(),
    day: baghdadDay(),
    paid: 0,
    lines: [
      {
        productId: p.id,
        batch: 'SYNTHETIC-BATCH',
        expiresOn: addDays(baghdadDay(), 90),
        quantity: 100,
        unitCost: 50,
      },
      {
        productId: free.id,
        batch: 'SYNTHETIC-FREE',
        expiresOn: addDays(baghdadDay(), 90),
        quantity: 2,
        unitCost: 0,
      },
    ],
  });
  await page.goto('/systems/PharmaOS?view=sales');
  await page.getByRole('button', { name: 'إدارة الدخل', exact: true }).click();
  await page.getByLabel('رصيد افتتاح الوردية', { exact: true }).fill('1000');
  await page.getByRole('button', { name: 'فتح وردية', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'تم حفظ العملية' })).toBeVisible();
  await page.getByRole('button', { name: 'إضافة دواء صناعي للتجربة', exact: true }).click();
  await page.getByLabel('وحدة البيع — دواء صناعي للتجربة', { exact: true }).selectOption('شريط');
  await page.getByRole('button', { name: 'إضافة هدية صناعية بسعر صفر', exact: true }).click();
  await page.evaluate(() => { window.print = () => {}; });
  await page.getByRole('button', { name: 'إتمام البيع', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('٩٠٠');
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ', exact: true }).click();
  await page
    .getByRole('dialog')
    .filter({ hasText: 'طباعة الفاتورة' })
    .getByRole('button', { name: 'إغلاق', exact: true })
    .click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await specialistNav(page, 'البيع');
  const ops = await (
      await page.request.get(base + '/operations?from=' + baghdadDay() + '&to=' + baghdadDay())
    ).json(),
    line = ops.lines.find((l: any) => l.unitPrice === 900);
  await page.getByRole('tab', { name: 'المرتجعات', exact: true }).click();
  await page.getByLabel('فاتورة المرتجع', { exact: true }).selectOption(line.invoiceId);
  await page.getByLabel('كمية مرتجع ' + line.id, { exact: true }).fill('1');
  await page.getByLabel('سبب المرتجع', { exact: true }).fill('مرتجع صناعي كامل');
  await page.getByRole('button', { name: 'تسجيل المرتجع', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'تم حفظ العملية' })).toBeVisible();
  const freeLine = ops.lines.find(
    (l: any) => l.productId === free.id && l.invoiceId === line.invoiceId,
  );
  await page.getByLabel('فاتورة المرتجع', { exact: true }).selectOption(line.invoiceId);
  await page.getByLabel('كمية مرتجع ' + freeLine.id, { exact: true }).fill('1');
  await page.getByLabel('سبب المرتجع', { exact: true }).fill('مرتجع صنف صناعي مجاني');
  await expect(page.getByRole('button', { name: 'تسجيل المرتجع', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'تسجيل المرتجع', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'تم حفظ العملية' })).toBeVisible();
  await specialistNav(page, 'الأدوية والمخزون');
  const batch = (await (await page.request.get(base)).json()).products[0].batches[0];
  await page.getByRole('tab', { name: 'الجرد', exact: true }).click();
  await page.getByLabel('تشغيلة الجرد', { exact: true }).selectOption(batch.id);
  await page.getByRole('button', { name: 'إضافة تشغيلة للجرد', exact: true }).click();
  await page.getByLabel('الكمية الفعلية بالجرد ' + batch.batch, { exact: true }).fill('99');
  await page.getByLabel('سبب تسوية المخزون', { exact: true }).fill('جرد صناعي بفارق واحد');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'اعتماد التسوية', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'تم حفظ العملية' })).toBeVisible();
  await shot(page, info, 'pharmacy-inventory');
  await specialistNav(page, 'التقارير');
  await page.getByRole('button', { name: 'العمليات المالية والمطابقة', exact: true }).click();
  await page.getByLabel('وصف المصروف', { exact: true }).fill('مصروف صناعي');
  await page.getByLabel('قيمة التزام المصروف', { exact: true }).fill('200');
  await page.getByRole('button', { name: 'حفظ التزام المصروف', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'تم حفظ العملية' })).toBeVisible();
  const expense = (
    await (
      await page.request.get(base + '/operations?from=' + baghdadDay() + '&to=' + baghdadDay())
    ).json()
  ).expenses[0];
  await page.getByLabel('المصروف المراد تسديده', { exact: true }).selectOption(expense.id);
  await page.getByLabel('دفعة المصروف', { exact: true }).fill('100');
  await page.getByRole('button', { name: 'تسجيل دفعة المصروف', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'تم حفظ العملية' })).toBeVisible();
  await page.getByLabel('النقد المعدود عند الإغلاق', { exact: true }).fill('900');
  await page.getByRole('button', { name: 'إغلاق الوردية وتثبيت الصندوق', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'تم حفظ العملية' })).toBeVisible();
  await shot(page, info, 'pharmacy-finance');
});
test('LabOS publishes a versioned manual report, books a capacity-limited appointment, approves and prints its original snapshot', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(150000);
  await provisionSpecialist(page.context(), baseURL!, 'LabOS');
  const { branch } = await scopes(page),
    base = '/api/specialist/LabOS/' + branch;
  await page.goto('/systems/LabOS?specialty=pathology&view=settings');
  await page.getByRole('tab', { name: 'إعدادات الاختصاص', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'الخدمات وقوالب التقارير', exact: true }),
  ).toBeVisible();
  await page.getByLabel('رمز الخدمة', { exact: true }).fill('SYNTHETIC_CBC');
  await page.getByLabel('اسم الخدمة', { exact: true }).fill('فحص صناعي للعرض');
  await page.getByLabel('السعر الافتراضي (د.ع)', { exact: true }).fill('1000');
  await page.getByRole('button', { name: 'حفظ الخدمة ونشر قالبها', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'تم حفظ العملية' })).toBeVisible();
  await shot(page, info, 'lab-catalog');
  const ops = await (await page.request.get(base + '/operations?specialty=pathology')).json(),
    version = ops.catalog[0].versions[0],
    day = addDays(baghdadDay(), 1),
    weekday = new Date(day + 'T12:00:00+03:00').getUTCDay();
  const setting = await page.request.patch(base + '/operations/schedule?specialty=pathology', {
    headers: headers(baseURL!),
    data: {
      version: 0,
      schedule: {
        slotMinutes: 30,
        capacity: 1,
        windows: [{ weekday, start: '09:00', end: '10:00' }],
      },
    },
  });
  expect(setting.status()).toBe(200);
  await specialistNav(page, 'المواعيد');
  await page.getByLabel('اسم أو رمز صاحب الموعد', { exact: true }).fill('مراجع صناعي للمختبر');
  await page.getByLabel('خدمة الموعد', { exact: true }).selectOption(version.id);
  await expectAlignedControls(
    page
      .getByLabel('وقت الموعد', { exact: true })
      .or(page.getByRole('button', { name: 'حفظ الموعد', exact: true })),
    2,
  );
  await page.getByRole('button', { name: 'حفظ الموعد', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'مراجع صناعي للمختبر' })).toContainText(
    'محجوز',
  );
  await shot(page, info, 'lab-appointments');
  await page.getByRole('button', { name: 'تسجيل طلب من الحجز', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button', { name: 'فتح الطلب', exact: true }).click();
  await page
    .getByLabel('الفحوصات والنتائج والوحدات', { exact: true })
    .first()
    .fill('نتيجة صناعية ضمن النموذج الأصلي');
  await page.getByLabel('ملف نتيجة أو صورة', { exact: true }).setInputFiles({
    name: 'synthetic-lab.png',
    mimeType: 'image/png',
    buffer: Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(64000)]),
  });
  await page.getByRole('button', { name: 'رفع ملف خاص', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'تنزيل synthetic-lab.png', exact: true }),
  ).toBeVisible();
  const privateDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'تنزيل synthetic-lab.png', exact: true }).click();
  await (await privateDownload).saveAs(info.outputPath('synthetic-lab.png'));
  await page.getByRole('button', { name: 'بدء الإجراء', exact: true }).click();
  await page.getByRole('button', { name: 'إرسال للاعتماد', exact: true }).click();
  await page.getByRole('button', { name: 'اعتماد التقرير', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'طباعة التقرير المعتمد', exact: true }),
  ).toBeVisible();
  await shot(page, info, 'lab-report');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.special-print-document')).toContainText('SYNTHETIC_CBC');
  await page.pdf({ path: info.outputPath('lab-versioned-report.pdf'), format: 'A4' });
  await page.emulateMedia({ media: 'screen' });
});
test('ClinicOS advanced reports and personal waiting alerts remain scoped and match CSV', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب صناعي',
    username: 'ops-report-' + randomUUID(),
    password: randomBytes(6).toString('hex'),
    organizationName: 'عيادة صناعية للتقارير',
    branchName: 'موقع صناعي',
  });
  const { org, branch } = await scopes(page),
    base = `/api/organizations/${org}/clinic/${branch}`;
  const patient = await post(page, baseURL!, base + '/patients', {
    name: 'مريض صناعي للانتظار',
    phone: '000',
    ageValue: 30,
    ageUnit: 'years',
    sex: 'male',
    maritalStatus: 'single',
    occupation: 'employee',
  });
  const profile = await (await page.request.get(base + '/profile')).json();
  const { clinicName, branchName, branchId, organizationId, ...settings } = profile;
  const saved = await page.request.patch(base + '/profile', {
    headers: headers(baseURL!),
    data: { ...settings, workdays: [0, 1, 2, 3, 4, 5, 6], waitingAlertMinutes: 1 },
  });
  expect(saved.status()).toBe(200);
  await post(page, baseURL!, base + '/queue', {
    patientId: patient.id,
    day: baghdadDay(),
    walkIn: true,
  });
  const db = (await import('../../apps/api/src/database')).database();
  try {
    await db.queueEntry.updateMany({
      where: { branchId: branch, patientId: patient.id },
      data: { arrivedAt: new Date(Date.now() - 120000) },
    });
  } finally {
    await db.$disconnect();
  }
  await post(page, baseURL!, base + '/notifications/refresh-alerts', {});
  await page.goto('/clinic?org=' + org + '&branch=' + branch);
  await openNotifications(page);
  await page.getByLabel('نوع الإشعار', { exact: true }).selectOption('operations');
  await expect(page.getByText('مريض صناعي للانتظار', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'تحديد كمقروء', exact: true }).first().click();
  await reportGo(page, 'التقارير');
  await expect(page.getByLabel('نوع زيارة التقرير', { exact: true })).toBeVisible();
  await page.getByLabel('حالة زيارة التقرير', { exact: true }).selectOption('all');
  await page.getByRole('button', { name: 'تطبيق فلاتر التقرير', exact: true }).click();
  await page.getByRole('button', { name: 'تقرير المتابعات', exact: true }).click();
  await expect(
    page.getByText('لا توجد سجلات تطابق الفلاتر الحالية.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'تقرير المخزون والاستهلاك', exact: true }).click();
  const response = page.waitForResponse(
      (r) => r.url().includes('reports/export.csv') && r.request().method() === 'GET',
    ),
    download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'تصدير CSV مطابق للتقرير', exact: true }).click();
  const csvResponse = await response;
  expect(csvResponse.status()).toBe(200);
  expect(new URL(csvResponse.url()).searchParams.get('visitStatus')).toBe('all');
  expect(new URL(csvResponse.url()).searchParams.get('kind')).toBe('inventory');
  expect((await csvResponse.json()).csv).toContain('المادة');
  await (await download).saveAs(info.outputPath('filtered-inventory.csv'));
  await shot(page, info, 'clinic-operational-reports');
});
test('ClinicOS+ configures capacity and books a future shared-reception queue with the same doctor space', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  await provisionTestClient(page.context(), baseURL!, {
    clientType: 'medical_complex',
    name: 'مدير صناعي',
    username: 'cx-ops-' + randomUUID(),
    password: 'testpass',
    organizationName: 'مجمع صناعي للمواعيد',
    branchName: 'المقر الصناعي',
  });
  await page.goto('/complex');
  await complexNav(page, 'الأطباء والعيادات');
  await page.getByRole('button', { name: 'إضافة طبيب', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('الاسم', { exact: true }).fill('طبيب صناعي للمواعيد');
  await form.getByLabel('الغرفة', { exact: true }).fill('غرفة صناعية ١');
  await form.getByLabel('تفعيل مواعيد محددة بالسعة', { exact: false }).check();
  const day = addDays(baghdadDay(), 1),
    weekday = new Date(day + 'T12:00:00+03:00').getUTCDay();
  await form.getByLabel('يوم الدوام 1', { exact: true }).selectOption(String(weekday));
  await form.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(form).not.toBeVisible();
  await complexNav(page, 'الاستقبال المشترك');
  await page.getByRole('button', { name: 'تسجيل مراجع جديد', exact: true }).click();
  await form.getByLabel('اسم المراجع', { exact: true }).fill('مراجع صناعي للمجمع');
  await form.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(form).not.toBeVisible();
  await page.getByRole('button', { name: 'إضافة للدور', exact: true }).first().click();
  await form.getByLabel('حضور مباشر الآن', { exact: false }).uncheck();
  await form.getByLabel('تاريخ حجز المجمع', { exact: true }).fill(day);
  await form.getByLabel('وقت حجز المجمع', { exact: true }).selectOption('09:00');
  await form.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(form).not.toBeVisible();
  await page.getByLabel('تاريخ دور المجمع', { exact: true }).fill(day);
  await expect(page.getByRole('row').filter({ hasText: 'طبيب صناعي للمواعيد' })).toContainText(
    'محجوز',
  );
  await shot(page, info, 'complex-schedules');
});

test('PharmaOS owner reviews historical evidence, survives a lost confirmation response, and returns from the reconciled original batch', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(150000);
  if (
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.match(/_(test|demo)$/)
  )
    throw Error('Synthetic DB required');
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  const { org, branch } = await scopes(page),
    base = '/api/specialist/PharmaOS/' + branch,
    path = base + '/operations/reconciliations';
  const p = await post(page, baseURL!, base + '/products', {
    name: 'دواء صناعي للمطابقة',
    barcode: randomUUID(),
    unit: 'حبة',
    price: 100,
  });
  const db = database();
  try {
    const batch = await db.pharmacyBatch.create({
      data: {
        organizationId: org,
        branchId: branch,
        productId: p.id,
        batch: 'SYNTHETIC-HISTORICAL',
        expiresOn: addDays(baghdadDay(), 30),
        quantity: 18,
        unitCost: 30,
      },
    });
    const invoice = await db.systemInvoice.create({
      data: {
        organizationId: org,
        branchId: branch,
        kind: 'sale',
        reference: 'SYNTHETIC-RECON-' + randomUUID(),
        day: baghdadDay(),
        total: 200,
        requestKey: randomUUID(),
        lines: [{ name: 'دواء صناعي تاريخي', quantity: 2, price: 100 }],
      },
    });
    await page.goto('/systems/PharmaOS');
    await specialistNav(page, 'التقارير');
    await page.getByRole('button', { name: 'العمليات المالية والمطابقة', exact: true }).click();
    const form = page.getByRole('region', { name: 'مطابقة الفواتير التاريخية', exact: true });
    await form
      .getByRole('combobox', { name: 'الفاتورة التاريخية', exact: true })
      .selectOption(invoice.id);
    await form.getByLabel('مرجع مستند المطابقة', { exact: true }).fill('SYNTHETIC DOCUMENT 42');
    await form.getByLabel('سبب المطابقة', { exact: true }).fill('مطابقة صناعية مع مستند التجربة');
    await form
      .getByRole('combobox', { name: 'الصنف المطابق للسطر 1', exact: true })
      .selectOption(p.id);
    await form.getByLabel('اسم الوحدة التاريخية للسطر 1', { exact: true }).fill('حبة');
    await form
      .getByRole('combobox', { name: 'تشغيلة السطر 1 تخصيص 1', exact: true })
      .selectOption(batch.id);
    await form.getByLabel('الكمية الأساسية للسطر 1 تخصيص 1', { exact: true }).fill('2');
    await form.getByRole('button', { name: 'معاينة المطابقة', exact: true }).click();
    const preview = form.getByRole('region', { name: 'معاينة المطابقة', exact: true });
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('SYNTHETIC-HISTORICAL');
    const confirm = form.getByRole('button', { name: 'تثبيت المطابقة الموثقة', exact: true });
    await expect(confirm).toBeDisabled();
    // Changing any evidence invalidates the old review and confirmation.
    await form.getByLabel('سبب المطابقة', { exact: true }).fill('مطابقة صناعية بعد تدقيق المستند');
    await expect(preview).not.toBeVisible();
    await form.getByRole('button', { name: 'معاينة المطابقة', exact: true }).click();
    await expect(preview).toBeVisible();
    await form.getByRole('checkbox').check();
    await shot(page, info, 'pharmacy-reconciliation-preview');
    let postedKey = '';
    await page.route('**/operations/reconciliations', async (route) => {
      if (route.request().method() !== 'POST' || postedKey) return route.continue();
      postedKey = route.request().postDataJSON().requestKey;
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      await route.abort('failed'); // server committed; browser did not receive confirmation
    });
    await confirm.click();
    await expect(page.getByRole('alert').filter({ hasText: 'راجع السجل' })).toBeVisible();
    expect(postedKey).not.toBe('');
    await expect(confirm).toBeEnabled();
    const retried = page.waitForRequest((r) => r.url().endsWith(path) && r.method() === 'POST');
    await confirm.click();
    expect((await retried).postDataJSON().requestKey).toBe(postedKey);
    await expect(page.getByRole('status').filter({ hasText: 'تم حفظ العملية' })).toBeVisible();
    expect(await db.pharmacyReconciliation.count({ where: { invoiceId: invoice.id } })).toBe(1);
    expect(await db.pharmacyInvoiceLine.count({ where: { invoiceId: invoice.id } })).toBe(1);
    expect(await db.systemInvoice.findUniqueOrThrow({ where: { id: invoice.id } })).toEqual(
      invoice,
    );
    expect((await db.pharmacyBatch.findUniqueOrThrow({ where: { id: batch.id } })).quantity).toBe(
      18,
    );
    const summary = await (
      await page.request.get(
        base +
          '/operations?' +
          new URLSearchParams({ from: baghdadDay(), to: baghdadDay(), method: 'all' }),
      )
    ).json();
    expect(summary.summary).toMatchObject({ profit: 140, costOfGoods: 60, unvaluedInvoices: 0 });
    await form.getByText('سجل المطابقات', { exact: true }).click();
    await expect(form).toContainText('SYNTHETIC DOCUMENT 42');
    await shot(page, info, 'pharmacy-reconciliation-history');
    await specialistNav(page, 'البيع');
    await page.getByRole('tab', { name: 'المرتجعات', exact: true }).click();
    await page.getByLabel('فاتورة المرتجع', { exact: true }).selectOption(invoice.id);
    const line = await db.pharmacyInvoiceLine.findFirstOrThrow({
      where: { invoiceId: invoice.id },
    });
    await page.getByLabel('كمية مرتجع ' + line.id, { exact: true }).fill('1');
    await page.getByLabel('سبب المرتجع', { exact: true }).fill('مرتجع صناعي بعد المطابقة');
    await page.getByRole('button', { name: 'تسجيل المرتجع', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'تم حفظ العملية' })).toBeVisible();
    expect((await db.pharmacyBatch.findUniqueOrThrow({ where: { id: batch.id } })).quantity).toBe(
      19,
    );
  } finally {
    await db.$disconnect();
  }
});
