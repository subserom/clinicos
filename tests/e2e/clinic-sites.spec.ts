import { setTheme } from './theme-helper';
import 'dotenv/config';
import { test, expect, type Page } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { database } from '../../apps/api/src/database';
import { addDays, baghdadDay } from '../../packages/config/src/clinic-time';
async function fresh(page: Page, baseURL: string, empty = true) {
  if (
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.match(/_(test|demo)$/)
  )
    throw Error('Synthetic database required');
  const username = 'sites-ui-' + randomUUID(),
    password = randomBytes(6).toString('hex');
  await provisionTestClient(page.context(), baseURL, {
    name: 'Synthetic doctor',
    username,
    password,
    organizationName: 'Synthetic doctor clinic',
    branchName: 'العيادة الأصلية',
  });
  const db = database();
  try {
    const user = await db.user.findUniqueOrThrow({ where: { username } }),
      org = await db.organization.findFirstOrThrow({ where: { ownerAccountId: user.id } }),
      branch = await db.branch.findFirstOrThrow({ where: { organizationId: org.id } });
    if (empty) {
      await db.organization.update({ where: { id: org.id }, data: { clinicMode: null } });
      await db.branch.update({ where: { id: branch.id }, data: { clinicActive: false } });
    }
    return { username, password, org: org.id, branch: branch.id, userId: user.id };
  } finally {
    await db.$disconnect();
  }
}
async function add(page: Page, name: string, address: string, separate = false) {
  await page.getByRole('button', { name: 'إضافة عيادة', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('اسم العيادة', { exact: true }).fill(name);
  await dialog.getByLabel('الموقع', { exact: true }).fill(address);
  if (separate) await dialog.locator('input[value=separate]').check();
  await dialog.getByRole('button', { name: 'حفظ العيادة', exact: true }).click();
}
async function settings(page: Page) {
  const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page
    .locator('.clinic-sidebar')
    .getByRole('button', { name: 'إعدادات العيادة', exact: true })
    .click();
}
test('first comprehensive clinic opens the work area immediately and bypasses selection after another login', async ({
  page,
  baseURL,
}, info) => {
  const d = await fresh(page, baseURL!);
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'إضافة عيادة', exact: true })).toBeVisible();
  await expect(page.locator('.picker-grid > *')).toHaveCount(1);
  await setTheme(page, 'dark');
  await page.screenshot({
    path: info.outputPath('empty-dark.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await add(page, 'العيادة الشاملة', 'بغداد — المنصور');
  await expect(page.getByRole('heading', { name: 'مساحة العمل', exact: true })).toBeVisible();
  await expect(page.locator('.clinic-site-heading')).toContainText('العيادة الشاملة');
  await expect(page.getByRole('link', { name: 'إدارة المؤسسة والعملاء', exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByRole('link', { name: 'اختيار عيادة أخرى', exact: true })).toHaveCount(0);
  const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.locator('.workspace-sidebar-account > summary').click();
  await page.getByRole('button', { name: 'تسجيل الخروج', exact: true }).click();
  await page.getByLabel('اسم المستخدم', { exact: true }).fill(d.username);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(d.password);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'مساحة العمل', exact: true })).toBeVisible();
  await expect(page.locator('.clinic-site-heading')).toContainText('العيادة الشاملة');
  await expect(page.getByRole('button', { name: 'إضافة عيادة', exact: true })).toHaveCount(0);
});
test('separate mode keeps its chooser with a single clinic, adds another last, and opens each selected site', async ({
  page,
  baseURL,
}, info) => {
  await fresh(page, baseURL!);
  await page.goto('/clinic');
  await add(page, 'عيادة المنصور', 'بغداد — المنصور', true);
  await expect(page.getByRole('heading', { name: 'اختيار العيادة', exact: true })).toBeVisible();
  await expect(page.locator('.portfolio-sites dl').first().locator('dd').first()).toHaveText('٠');
  expect(await page.locator('.picker-grid > *').last().innerText()).toContain('إضافة عيادة');
  await add(page, 'عيادة البصرة', 'البصرة — المركز', true);
  await expect(page.getByRole('heading', { name: 'اختيار العيادة', exact: true })).toBeVisible();
  await expect(page.locator('.portfolio-sites .clinic-card')).toHaveCount(2);
  expect(await page.locator('.picker-grid > *').last().innerText()).toContain('إضافة عيادة');
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    await page.screenshot({
      path: info.outputPath('chooser-' + theme + '.png'),
      fullPage: true,
      animations: 'disabled',
    });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  const portfolioBell = page.locator('.workspace-bell-slot .clinic-notification-entry');
  await expect(portfolioBell).toBeVisible();
  await expect(page.locator('.global-theme')).not.toContainText('Synthetic doctor');
  await expect(page.getByRole('heading', { name: 'ملخص اليوم', exact: true })).toHaveCount(0);
  await portfolioBell.click();
  await expect(page.locator('.portfolio-notifications').getByRole('link')).toHaveCount(2);
  await portfolioBell.click();
  const bellSize = await portfolioBell.boundingBox();

  const account = page.locator('.clinic-sidebar summary').filter({ hasText: 'Synthetic doctor' });
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'فتح القائمة', exact: true }).click();
  await account.click();
  await expect(page.getByRole('button', { name: 'إعدادات الحساب', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { name: 'Choose a clinic', exact: true })).toBeVisible();
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'Open menu', exact: true }).click();
  await account.click();
  await page.getByRole('button', { name: 'العربية', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  for (const name of ['عيادة المنصور', 'عيادة البصرة']) {
    await page
      .locator('.portfolio-sites .clinic-card')
      .filter({ has: page.getByRole('heading', { name, exact: true }) })
      .getByRole('link', { name: 'فتح العيادة', exact: true })
      .click();
    await expect(page.locator('.clinic-site-heading')).toContainText(name);
    const clinicBell = page.locator('.workspace-bell-slot .clinic-notification-entry');
    await expect(clinicBell).toBeVisible();
    expect(await clinicBell.boundingBox()).toMatchObject({
      width: bellSize?.width,
      height: bellSize?.height,
    });
    const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
    if (await menu.isVisible()) await menu.click();
    const sidebar = page.locator('.clinic-sidebar');
    const navigation = sidebar.getByRole('navigation');
    await expect(sidebar.locator('.clinic-sidebar-name')).toHaveText(name);
    await expect(sidebar.getByRole('link', { name: 'شاشة الانتظار', exact: true })).toHaveCount(0);
    const changeClinic = navigation.getByRole('link', { name: 'اختيار عيادة أخرى', exact: true });
    const logout = navigation.getByRole('button', { name: 'تسجيل الخروج', exact: true });
    if (info.project.name === 'desktop' && name === 'عيادة المنصور') {
      const viewport = page.viewportSize()!;
      await page.setViewportSize({ width: viewport.width, height: 960 });
      expect(await navigation.evaluate((nav) => nav.scrollHeight)).toBe(
        await navigation.evaluate((nav) => nav.clientHeight),
      );
      await page.screenshot({ path: info.outputPath('sidebar-tall.png') });
      await page.setViewportSize({ width: viewport.width, height: 460 });
      const heading = sidebar.locator('.clinic-sidebar-heading');
      const initialTop = (await heading.boundingBox())!.y;
      expect(
        await navigation.evaluate((nav) => nav.scrollHeight - nav.clientHeight),
      ).toBeGreaterThan(0);
      await navigation.locator('.workspace-sidebar-account > summary').click();
      await logout.scrollIntoViewIfNeeded();
      await expect(logout).toBeInViewport();
      expect(await navigation.evaluate((nav) => nav.scrollTop)).toBeGreaterThan(0);
      expect((await heading.boundingBox())!.y).toBe(initialTop);
      await expect(sidebar.locator('.clinic-sidebar-name')).toBeInViewport();
      await page.screenshot({ path: info.outputPath('sidebar-short.png') });
      await page.setViewportSize(viewport);
    }
    await changeClinic.click();
    await expect(page.getByRole('heading', { name: 'اختيار العيادة', exact: true })).toBeVisible();
    await expect(
      page.locator('.portfolio-sites .clinic-card').filter({ hasText: name }),
    ).toContainText('آخر عيادة فتحتها');
  }
});
test('owner previews split from clinic settings and keeps historic patient, visit, receipt and attachment IDs', async ({
  page,
  baseURL,
}) => {
  const d = await fresh(page, baseURL!, false),
    db = database();
  let ids: { patient: string; visit: string; payment: string; attachment: string };
  try {
    const p = await db.patient.create({
        data: {
          organizationId: d.org,
          branchId: d.branch,
          fileNumber: 1,
          name: 'مريض صناعي محفوظ',
        },
      }),
      q = await db.queueEntry.create({
        data: {
          organizationId: d.org,
          branchId: d.branch,
          patientId: p.id,
          day: baghdadDay(),
          number: 1,
          status: 'completed',
        },
      }),
      v = await db.visit.create({
        data: {
          organizationId: d.org,
          branchId: d.branch,
          patientId: p.id,
          queueId: q.id,
          doctorId: d.userId,
          doctorName: 'Synthetic doctor',
          fee: 100,
          completedAt: new Date(),
          completedDay: baghdadDay(),
        },
      }),
      pay = await db.clinicPayment.create({
        data: {
          organizationId: d.org,
          branchId: d.branch,
          visitId: v.id,
          amount: 50,
          receivedOn: baghdadDay(),
          method: 'نقداً',
          requestKey: randomUUID(),
        },
      }),
      file = await db.clinicalAttachment.create({
        data: {
          organizationId: d.org,
          branchId: d.branch,
          patientId: p.id,
          filename: 'synthetic.txt',
          mime: 'text/plain',
          contentBase64: 'eA==',
          uploadedBy: d.userId,
        },
      });
    ids = { patient: p.id, visit: v.id, payment: pay.id, attachment: file.id };
  } finally {
    await db.$disconnect();
  }
  await page.goto('/clinic');
  await settings(page);
  await expect(page.getByRole('tab', { name: 'إدارة العيادات', exact: true })).toHaveCount(0);
  const clinicSettings = page.getByRole('tabpanel', {
    name: 'العيادة والدوام',
    exact: true,
  });
  await expect(clinicSettings.getByRole('heading', { level: 2 })).toHaveText([
    'العيادة والطبيب والدوام',
    'إدارة المواقع',
    'إدارة القوالب الطبية',
  ]);
  await clinicSettings.getByRole('button', { name: 'فصل العيادات', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('الافتراضي: الاحتفاظ بكل السجلات الحالية ضمن موقع واحد');
  await dialog.getByLabel('اسم موقع الاحتفاظ', { exact: true }).fill('موقع التاريخ القديم');
  await dialog.getByLabel('موقع الاحتفاظ', { exact: true }).fill('بغداد');
  await dialog.getByLabel('اسم الموقع الجديد', { exact: true }).fill('الموقع الثاني');
  await dialog.getByLabel('عنوان الموقع الجديد', { exact: true }).fill('البصرة');
  await dialog.getByRole('button', { name: 'تأكيد الفصل وحفظ المواقع', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'اختيار العيادة', exact: true })).toBeVisible();
  const after = database();
  try {
    expect((await after.patient.findUniqueOrThrow({ where: { id: ids.patient } })).branchId).toBe(
      d.branch,
    );
    expect((await after.visit.findUniqueOrThrow({ where: { id: ids.visit } })).patientId).toBe(
      ids.patient,
    );
    expect(
      (await after.clinicPayment.findUniqueOrThrow({ where: { id: ids.payment } })).visitId,
    ).toBe(ids.visit);
    expect(
      (await after.clinicalAttachment.findUniqueOrThrow({ where: { id: ids.attachment } }))
        .patientId,
    ).toBe(ids.patient);
  } finally {
    await after.$disconnect();
  }
  await page
    .locator('.portfolio-sites .clinic-card')
    .filter({ has: page.getByRole('heading', { name: 'موقع التاريخ القديم', exact: true }) })
    .getByRole('link', { name: 'فتح العيادة', exact: true })
    .click();
  await expect(page.locator('.clinic-site-heading')).toContainText('موقع التاريخ القديم');
  await page.goto('/clinic?org=' + d.org + '&branch=' + randomUUID());
  await expect(
    page.getByRole('heading', { name: 'ما عندك صلاحية لهذا الموقع', exact: true }),
  ).toBeVisible();
});

test('portfolio shows live appointments, finances, comparisons and assignments in clinic context', async ({
  page,
  baseURL,
  browser,
}) => {
  test.setTimeout(90000);
  const owner = await fresh(page, baseURL!, false);
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  const split = await page.request.post('/api/clinic-sites/' + owner.org + '/split', {
    headers,
    data: {
      version: 0,
      keepBranchId: owner.branch,
      keeper: { name: 'الناصرية', address: 'المركز' },
      others: [{ name: 'الشطرة', address: 'السوق' }],
      staff: [],
    },
  });
  expect(split.status()).toBe(201);
  const [, second] = (await split.json()).siteIds as string[];
  const day = baghdadDay();
  const db = database();
  let staffCookie = '';
  try {
    for (const [index, branchId] of [owner.branch, second].entries()) {
      const scope = { organizationId: owner.org, branchId };
      const patient = await db.patient.create({
        data: { ...scope, fileNumber: 1, name: index ? 'مراجع الشطرة' : 'مراجع الناصرية' },
      });
      await db.queueEntry.create({
        data: { ...scope, patientId: patient.id, day, number: 1, appointmentTime: '11:30' },
      });
      const expense = await db.clinicExpense.create({
        data: {
          ...scope,
          description: 'مصروف تجريبي',
          category: 'other',
          amount: 12000,
          dueOn: day,
          requestKey: randomUUID(),
        },
      });
      await db.expensePayment.create({
        data: {
          ...scope,
          expenseId: expense.id,
          paidOn: day,
          amount: index ? 1000 : 2000,
          method: 'cash',
          requestKey: randomUUID(),
        },
      });
    }
    const { hashPassword, token, digest } = await import('../../apps/api/src/security');
    const user = await db.user.create({
      data: { name: 'سكرتير تجريبي', passwordHash: await hashPassword(owner.password) },
    });
    const role = await db.role.findFirstOrThrow({
      where: { organizationId: owner.org, systemKey: 'receptionist' },
    });
    await db.membership.create({
      data: { organizationId: owner.org, userId: user.id, roleId: role.id },
    });
    staffCookie = token();
    await db.session.create({
      data: {
        tokenHash: digest(staffCookie),
        userId: user.id,
        expiresAt: new Date(Date.now() + 600000),
      },
    });
  } finally {
    await db.$disconnect();
  }

  const nav = async (name: string) => {
    const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
    if (await menu.isVisible()) await menu.click();
    await page.locator('.clinic-sidebar').getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('heading', { name, exact: true, level: 1 })).toBeVisible();
  };
  await page.goto('/');
  await page.getByRole('link', { name: 'اختيار نظام ClinicOS', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'اختيار العيادة', exact: true })).toBeVisible();

  await nav('المواعيد والتسلسل');
  const appointment = page.getByRole('row').filter({ hasText: 'مراجع الناصرية' });
  await expect(appointment).toContainText('11:30');
  await page.getByLabel('التاريخ', { exact: true }).fill(addDays(day, 1));
  await expect(page.getByText('لا توجد مواعيد للتاريخ المختار.')).toBeVisible();
  await page.getByLabel('التاريخ', { exact: true }).fill(day);
  await appointment.getByRole('button', { name: 'تسجيل الحضور', exact: true }).click();
  await expect(appointment).toContainText('بانتظار الكشف');
  await page.getByRole('combobox', { name: 'العيادة', exact: true }).selectOption(owner.branch);
  await expect(page.getByText('مراجع الشطرة', { exact: true })).toHaveCount(0);
  await appointment.getByRole('link', { name: 'فتح الموعد', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'جدول المراجعين', exact: true, level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'مراجع الناصرية' })).toHaveCount(1);
  await page.goto('/clinic?choose=1');
  await nav('المواعيد والتسلسل');
  await page.getByRole('button', { name: 'التسلسل', exact: true }).click();
  await expect(page.getByRole('link', { name: 'فتح التسلسل', exact: true })).toHaveCount(2);

  await nav('الحسابات');
  await expect(page.getByRole('row').filter({ hasText: 'دفع مصروف' })).toHaveCount(2);
  await page.getByRole('combobox', { name: 'العيادة', exact: true }).selectOption(second);
  await page.getByLabel('نوع الحركة').selectOption('receipt');
  await expect(page.getByText('لا توجد حركات ضمن الفلاتر الحالية.')).toBeVisible();
  await page.getByLabel('نوع الحركة').selectOption('expense_payment');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'تصدير CSV' }).click();
  expect((await download).suggestedFilename()).toBe('clinicos-clinics.csv');
  await page.getByRole('link', { name: 'فتح الحركة', exact: true }).click();
  await expect(page.getByText('الحركة المختارة', { exact: false })).toBeVisible();

  await page.goto('/clinic?choose=1');
  await nav('التقارير');
  await page.getByRole('combobox', { name: 'المؤشر', exact: true }).selectOption('net');
  await expect(page.getByRole('img', { name: 'الصافي النقدي' })).toBeVisible();
  await page.getByLabel('الشطرة — السوق', { exact: true }).uncheck();
  await expect(page.getByRole('row').filter({ hasText: 'الشطرة' })).toHaveCount(0);

  await nav('الفريق والصلاحيات');
  await page.getByLabel('بحث باسم الموظف', { exact: true }).fill('سكرتير');
  const staff = page.getByRole('row').filter({ hasText: 'سكرتير تجريبي' });
  await staff.getByRole('button', { name: 'تعديل التعيين والدور' }).click();
  await page.getByLabel('الناصرية', { exact: false }).and(page.getByRole('checkbox')).check();
  await page.getByRole('button', { name: 'حفظ التعيين', exact: true }).click();
  await expect(staff).toContainText('الناصرية');

  const scoped = await browser.newContext({ baseURL });
  try {
    await scoped.addCookies([{ name: 'clinicos_session', value: staffCookie, url: baseURL! }]);
    const staffPage = await scoped.newPage();
    await staffPage.goto('/clinic');
    await expect(
      staffPage.getByRole('heading', { name: 'جدول المراجعين', level: 1 }),
    ).toBeVisible();
    await expect(staffPage.locator('.clinic-site-heading')).toContainText('الناصرية');
    await staffPage.goto(`/clinic?org=${owner.org}&branch=${second}`);
    await expect(
      staffPage.getByRole('heading', { name: 'ما عندك صلاحية لهذا الموقع' }),
    ).toBeVisible();
  } finally {
    await scoped.close();
  }
});

test('an existing comprehensive organization with multiple active branches can return to the chooser', async ({
  page,
  baseURL,
}) => {
  const owner = await fresh(page, baseURL!, false);
  const db = database();
  try {
    await db.branch.create({
      data: { organizationId: owner.org, name: 'عيادة محفوظة', address: 'المركز' },
    });
  } finally {
    await db.$disconnect();
  }
  await page.goto('/clinic');
  await expect(page.getByRole('heading', { name: 'اختيار العيادة', exact: true })).toBeVisible();
  await page
    .locator('.portfolio-sites .clinic-card')
    .filter({ has: page.getByRole('heading', { name: 'عيادة محفوظة', exact: true }) })
    .getByRole('link', { name: 'فتح العيادة', exact: true })
    .click();
  await expect(page.locator('.clinic-site-heading')).toContainText('عيادة محفوظة');
  const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('link', { name: 'اختيار عيادة أخرى', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'اختيار العيادة', exact: true })).toBeVisible();
});
