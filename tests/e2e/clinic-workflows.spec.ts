import { setTheme } from './theme-helper';
import 'dotenv/config';
import { test, expect, type Page } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { database } from '../../apps/api/src/database';
import { baghdadDay, addDays } from '../../packages/config/src/clinic-time';
test.use({ actionTimeout: 15000 });

test('secretary registers and books; doctor autosaves, completes, consumes, bills and reviews history', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  if (
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.match(/_(test|demo)$/)
  )
    throw new Error('Synthetic database required');
  const suffix = randomUUID(),
    password = randomBytes(6).toString('hex'),
    today = baghdadDay();
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  const register = await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب تجريبي',
    username: `clinic-${suffix}`,
    password,
    organizationName: 'عيادة اختبار الدليل',
    branchName: 'العيادة التجريبية',
  });
  expect(register.status()).toBe(201);
  const me = await (await page.request.get('/api/auth/me')).json(),
    org = me.workspaces[0].id,
    branch = me.workspaces[0].branches[0].id,
    root = `/api/organizations/${org}/clinic/${branch}`;
  const defaults = await (await page.request.get(`${root}/profile`)).json();
  const {
    clinicName: _,
    branchName: __,
    branchId: ___,
    organizationId: ____,
    ...profile
  } = defaults;
  expect(
    (
      await page.request.patch(`${root}/profile`, {
        headers,
        data: {
          ...profile,
          doctorName: 'طبيب تجريبي',
          defaultFee: 10000,
          workdays: [0, 1, 2, 3, 4, 5, 6],
        },
      })
    ).status(),
  ).toBe(200);
  const reception = await browser.newContext({
    baseURL,
    viewport:
      info.project.name === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 },
  });
  const username = `secretary-${suffix}`;
  expect(
    (
      await reception.request.post('/api/auth/signup', {
        headers,
        data: { name: 'سكرتير تجريبي', username, password },
      })
    ).status(),
  ).toBe(201);
  const roles = await (await page.request.get(`/api/organizations/${org}/roles`)).json();
  const token = await (
    await page.request.post(`/api/organizations/${org}/invitations`, {
      headers,
      data: {
        username,
        roleId: roles.find((r: { systemKey: string }) => r.systemKey === 'receptionist').id,
        organizationWide: false,
        branchIds: [branch],
      },
    })
  ).json();
  expect(
    (
      await reception.request.post('/api/invitations/accept', {
        headers,
        data: { token: token.token },
      })
    ).status(),
  ).toBe(201);
  const secretary = await reception.newPage();
  const go = async (p: Page, label: string) => {
    const menu = p.getByRole('button', { name: 'فتح القائمة', exact: true });
    if (await menu.isVisible()) await menu.click();
    await p.locator('.clinic-sidebar').getByRole('button', { name: label, exact: true }).click();
    await expect(p.getByRole('heading', { name: label, level: 1, exact: true })).toBeVisible();
  };
  await secretary.goto('/clinic');
  await expect(
    secretary.locator('.clinic-sidebar').getByRole('button', { name: 'الحسابات', exact: true }),
  ).toHaveCount(0);
  await expect(
    secretary.locator('.clinic-sidebar').getByRole('button', { name: 'مساحة العمل', exact: true }),
  ).toHaveCount(0);
  await expect(
    secretary.getByRole('heading', { name: 'جدول المراجعين', level: 1, exact: true }),
  ).toBeVisible();
  await go(secretary, 'المرضى');
  await secretary.getByRole('button', { name: 'تسجيل مريض', exact: true }).click();
  await secretary.getByLabel('اسم المريض', { exact: true }).fill('مريض الدليل التجريبي');
  await secretary.getByLabel('رقم الهاتف', { exact: true }).fill('07000000000');
  await secretary.getByLabel('العمر', { exact: true }).fill('26');
  await secretary.getByRole('button', { name: 'حفظ بيانات المريض', exact: true }).click();
  await expect(
    secretary.getByRole('heading', { name: 'مريض الدليل التجريبي', exact: true }),
  ).toBeVisible();
  await secretary.getByRole('button', { name: 'حجز دور للمريض', exact: true }).click();
  await secretary.getByRole('button', { name: 'دور بالتسلسل', exact: true }).click();
  await secretary.getByRole('button', { name: 'تأكيد الحجز', exact: true }).click();
  await expect(
    secretary.getByRole('heading', { name: 'جدول المراجعين', level: 1, exact: true }),
  ).toBeVisible();
  const appointmentRow = secretary.getByRole('row').filter({ hasText: 'مريض الدليل التجريبي' });
  await appointmentRow.getByRole('button', { name: 'تسجيل الوصول', exact: true }).click();
  await expect(appointmentRow).toContainText('بانتظار الكشف');
  expect((await reception.request.get(`${root}/visits`)).status()).toBe(403);
  expect((await reception.request.get(`${root}/finance?from=${today}&to=${today}`)).status()).toBe(
    403,
  );
  await page.goto('/clinic');
  await go(page, 'الحسابات');
  await page.getByRole('button', { name: 'المخزون', exact: true }).click();
  await page.getByLabel('اسم المادة', { exact: true }).fill('قفازات تجريبية');
  await page.getByLabel('الكمية المشتراة', { exact: true }).fill('2');
  await page.getByLabel('كلفة الوحدة بالدينار', { exact: true }).fill('1000');
  await page.getByLabel('المدفوع من الشراء بالدينار', { exact: true }).fill('2000');
  await page.getByRole('button', { name: 'تسجيل شراء المخزون', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'قفازات تجريبية' })).toBeVisible();
  await go(page, 'مساحة العمل');
  await page.getByTitle('مريض الدليل التجريبي', { exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'مساحة العمل', level: 1, exact: true }),
  ).toBeVisible();
  await expect(page.getByText('الحساسية غير مسجّلة', { exact: true }).first()).toBeVisible();
  await page.getByLabel('سبب الزيارة', { exact: true }).fill('سبب كشف تجريبي فقط');
  await page.getByLabel('التشخيص', { exact: true }).fill('تشخيص وهمي للاختبار');
  await page.getByLabel('الوصفة', { exact: true }).fill('وصفة وهمية للاختبار فقط');
  await page.getByLabel('فترة المتابعة المطلوبة للسكرتير', { exact: true }).fill('بعد أسبوع');
  await page.getByLabel('يوم المتابعة المطلوب (اختياري)', { exact: true }).fill(addDays(today, 7));
  await page.getByRole('combobox', { name: 'المادة', exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'إضافة المادة', exact: true }).click();
  await expect(page.locator('.autosave')).toContainText('تم الحفظ', { timeout: 10000 });
  const active = await (await page.request.get(`${root}/queue`)).json();
  const visitId = active.current.visit.id;
  expect((await (await page.request.get(`${root}/visits/${visitId}`)).json()).prescription).toBe(
    'وصفة وهمية للاختبار فقط',
  );
  await page.reload();
  await go(page, 'مساحة العمل');
  await expect(page.getByLabel('سبب الزيارة', { exact: true })).toHaveValue('سبب كشف تجريبي فقط');
  await expect(page.getByLabel('الوصفة', { exact: true })).toHaveValue('وصفة وهمية للاختبار فقط');
  let failSave = true;
  await page.route(`**/clinic/${branch}/visits/${visitId}`, (route) => {
    if (route.request().method() === 'PATCH' && failSave) {
      failSave = false;
      return route.abort();
    }
    return route.continue();
  });
  await page.getByLabel('خطة العلاج', { exact: true }).fill('خطة تجريبية بعد تعذّر الاتصال');
  await expect(page.locator('.autosave')).toContainText('فشل الحفظ', { timeout: 10000 });
  await expect(page.getByLabel('خطة العلاج', { exact: true })).toHaveValue(
    'خطة تجريبية بعد تعذّر الاتصال',
  );
  await page.getByRole('button', { name: 'حفظ المسودة', exact: true }).click();
  await expect(page.locator('.autosave')).toContainText('تم الحفظ');
  await page.unroute(`**/clinic/${branch}/visits/${visitId}`);
  if (info.project.name === 'desktop') {
    let release: (() => void) | null = null;
    let delay = true;
    await page.route(`**/clinic/${branch}/visits/${visitId}`, async (route) => {
      if (route.request().method() === 'PATCH' && delay) {
        delay = false;
        const response = await route.fetch();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return route.fulfill({ response });
      }
      return route.continue();
    });
    await page.getByLabel('خطة العلاج', { exact: true }).fill('تعديل أول قبل تبديل الشاشة');
    await page.getByRole('button', { name: 'سجل الزيارات', exact: true }).click();
    await expect.poll(() => release !== null).toBe(true);
    await page.getByLabel('خطة العلاج', { exact: true }).fill('آخر تعديل أثناء الحفظ محفوظ');
    (release as unknown as () => void)();
    await expect(page.getByRole('heading', { name: 'سجل الزيارات', exact: true })).toBeVisible();
    expect((await (await page.request.get(`${root}/visits/${visitId}`)).json()).plan).toBe(
      'آخر تعديل أثناء الحفظ محفوظ',
    );
    await page.unroute(`**/clinic/${branch}/visits/${visitId}`);
    await go(page, 'مساحة العمل');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath('doctor-workspace.png'), fullPage: true });
  await page.getByRole('button', { name: 'إنهاء الزيارة', exact: true }).click();
  await expect(
    page.getByText(
      'تم إكمال الزيارة وتحديث الدور والمخزون. التعديلات التالية تُحفظ كتصحيح موثّق.',
      { exact: true },
    ),
  ).toBeVisible();
  const stock = await (await page.request.get(`${root}/materials`)).json();
  expect(stock[0].quantity).toBe(1);
  await page.getByLabel('إضافة تصحيح مع حفظ الأصل', { exact: true }).fill('تصحيح تجريبي موثّق');
  await page.getByRole('button', { name: 'حفظ التصحيح الموثّق', exact: true }).click();
  await expect(page.getByText('تصحيح تجريبي موثّق', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'معاينة الوصفة', exact: true }).click();
  const prescription = page.getByRole('dialog', { name: 'معاينة الوصفة', exact: true });
  await expect(prescription.getByText('وصفة وهمية للاختبار فقط', { exact: true })).toBeVisible();
  await expect(prescription.getByRole('button', { name: 'طباعة', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'إغلاق المعاينة', exact: true }).click();
  await go(page, 'الحسابات');
  await page.getByRole('button', { name: 'دفعة / خصم', exact: true }).click();
  await page.getByLabel('المبلغ المقبوض بالدينار', { exact: true }).fill('6000');
  await page.getByRole('button', { name: 'تسجيل الدفعة', exact: true }).click();
  const paidReceipt = page.getByRole('dialog', { name: 'معاينة الوصل', exact: true });
  await expect(paidReceipt.getByRole('img', { name: 'رمز QR للحجز' })).toBeVisible();
  await paidReceipt.getByRole('button', { name: 'إغلاق المعاينة' }).click();
  await page.getByRole('button', { name: 'طباعة الوصل', exact: true }).click();
  await expect(
    page.getByRole('dialog', { name: 'معاينة الوصل', exact: true }).getByText(/٦٬٠٠٠/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'إغلاق المعاينة', exact: true }).click();
  const totals = await (await page.request.get(`${root}/finance?from=${today}&to=${today}`)).json();
  expect(totals.received).toBe(6000);
  expect(totals.paid).toBe(2000);
  expect(totals.patientDebt).toBe(4000);
  expect(totals.net).toBe(4000);
  await secretary.reload();
  await go(secretary, 'جدول المراجعين');
  await expect(secretary.getByText('بعد أسبوع', { exact: false })).toBeVisible();
  expect(await secretary.getByText('تشخيص وهمي للاختبار', { exact: true }).count()).toBe(0);
  await secretary.getByRole('button', { name: 'حجز المتابعة', exact: true }).click();
  await secretary.getByRole('button', { name: 'دور بالتسلسل', exact: true }).click();
  await secretary.getByRole('button', { name: 'تأكيد الحجز', exact: true }).click();
  await expect
    .poll(async () => (await (await reception.request.get(`${root}/follow-ups`)).json()).length)
    .toBe(0);
  const v = await (await page.request.get(`${root}/visits/${visitId}`)).json();
  const db = database();
  try {
    for (let i = 0; i < 11; i++) {
      const day = i < 2 ? addDays(today, -1) : addDays(today, -10 - i);
      const q = await db.queueEntry.create({
        data: {
          organizationId: org,
          branchId: branch,
          patientId: v.patient.id,
          day,
          number: i + 1,
          status: 'completed',
        },
      });
      await db.visit.create({
        data: {
          organizationId: org,
          branchId: branch,
          patientId: v.patient.id,
          queueId: q.id,
          doctorId: me.user.id,
          doctorName: 'طبيب تجريبي',
          reason: 'زيارة تاريخية وهمية',
          completedDay: day,
          completedAt: new Date(`${day}T12:00:00+03:00`),
        },
      });
    }
  } finally {
    await db.$disconnect();
  }
  await go(page, 'المرضى');
  await page.getByRole('button', { name: 'أمس', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'مريض الدليل التجريبي' })).toContainText(
    '١٢',
  );
  await page.getByRole('button', { name: 'عرض الملف', exact: true }).click();
  await expect(page.getByRole('button', { name: 'تفاصيل الزيارة', exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'كل المرضى', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'مريض الدليل التجريبي' })).toContainText(
    '١٢',
  );
  await page.getByRole('button', { name: 'زيارة جديدة', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'مساحة العمل', level: 1, exact: true }),
  ).toBeVisible();
  await page.getByLabel('سبب الزيارة', { exact: true }).fill('زيارة جديدة مع بقاء المسودة');
  await expect(page.locator('.autosave')).toContainText('تم الحفظ');
  let releaseHistory: (() => void) | undefined;
  await page.route(`**/clinic/${branch}/visits/${visitId}/prescription`, async (route) => {
    const response = await route.fetch();
    await new Promise<void>((resolve) => {
      releaseHistory = resolve;
    });
    await route.fulfill({ response }).catch(() => {});
  });
  await page.getByRole('button', { name: 'عرض تفاصيل آخر زيارة', exact: true }).click();
  await expect(
    page
      .getByRole('dialog', { name: 'تفاصيل آخر زيارة', exact: true })
      .getByText('سبب كشف تجريبي فقط', { exact: true }),
  ).toBeVisible();
  await expect.poll(() => !!releaseHistory).toBe(true);
  await page.getByRole('button', { name: 'إغلاق آخر زيارة', exact: true }).click();
  await expect(
    page.getByRole('dialog', { name: 'تفاصيل آخر زيارة', exact: true }),
  ).not.toBeVisible();
  releaseHistory!();
  await page.unroute(`**/clinic/${branch}/visits/${visitId}/prescription`);
  await expect(page.getByLabel('سبب الزيارة', { exact: true })).toHaveValue(
    'زيارة جديدة مع بقاء المسودة',
  );
  await page.getByRole('button', { name: 'إنهاء الزيارة', exact: true }).click();
  await expect(
    page.getByText(
      'تم إكمال الزيارة وتحديث الدور والمخزون. التعديلات التالية تُحفظ كتصحيح موثّق.',
      { exact: true },
    ),
  ).toBeVisible();
  await go(page, 'المرضى');
  await page.getByRole('button', { name: 'أمس', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'مريض الدليل التجريبي' })).toContainText(
    '١٣',
  );
  await go(page, 'نظرة عامة');
  await expect(
    page.getByRole('img', { name: 'الزيارات المكتملة خلال الفترة', exact: true }),
  ).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    await page.screenshot({
      path: info.outputPath('clinic-overview-' + theme + '.png'),
      fullPage: true,
    });
  }
  await setTheme(page, 'system');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await reception.close();
  const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'إعدادات العيادة', exact: true }).click();
  await page.getByRole('tab', { name: 'الحساب والأمان', exact: true }).click();
  const security = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'تغيير كلمة المرور', exact: true }) })
    .last();
  await security.getByLabel('كلمة المرور الحالية', { exact: true }).fill(password);
  const replacement = randomBytes(2).toString('hex');
  await security.getByLabel('كلمة المرور الجديدة', { exact: true }).fill(replacement);
  await security.getByLabel('تأكيد كلمة المرور الجديدة', { exact: true }).fill(replacement);
  await security
    .getByRole('button', { name: 'حفظ كلمة المرور وإنهاء الجلسات', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last(),
  ).toBeVisible();
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
  expect(
    (
      await page.request.post('/api/auth/login', {
        headers,
        data: { username: `clinic-${suffix}`, password: replacement },
      })
    ).status(),
  ).toBe(201);
});
