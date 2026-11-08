import 'dotenv/config';
import { test, expect, type Page } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { database } from '../../apps/api/src/database';
import { baghdadDay } from '../../packages/config/src/clinic-time';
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
    .getByRole('button', { name: 'الإعدادات', exact: true })
    .click();
}
test('first comprehensive clinic opens overview immediately and bypasses selection after another login', async ({
  page,
  baseURL,
}, info) => {
  const d = await fresh(page, baseURL!);
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'إضافة عيادة', exact: true })).toBeVisible();
  await expect(page.locator('.picker-grid > *')).toHaveCount(1);
  await page.getByLabel('المظهر', { exact: true }).selectOption('dark');
  await page.screenshot({
    path: info.outputPath('empty-dark.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await add(page, 'العيادة الشاملة', 'بغداد — المنصور');
  await expect(page.getByRole('heading', { name: 'نظرة عامة', exact: true })).toBeVisible();
  await expect(page.locator('.clinic-site-heading')).toContainText('العيادة الشاملة');
  await expect(page.getByRole('link', { name: 'إدارة المؤسسة والعملاء', exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByRole('link', { name: 'اختيار عيادة أخرى', exact: true })).toHaveCount(0);
  const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'تسجيل الخروج', exact: true }).click();
  await page.getByLabel('اسم المستخدم', { exact: true }).fill(d.username);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(d.password);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'نظرة عامة', exact: true })).toBeVisible();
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
  await expect(page.getByText('ماكو منتظرين', { exact: true })).toHaveCount(1);
  expect(await page.locator('.picker-grid > *').last().innerText()).toContain('إضافة عيادة');
  await add(page, 'عيادة البصرة', 'البصرة — المركز', true);
  await expect(page.getByRole('heading', { name: 'اختيار العيادة', exact: true })).toBeVisible();
  await expect(page.locator('.picker-site')).toHaveCount(2);
  expect(await page.locator('.picker-grid > *').last().innerText()).toContain('إضافة عيادة');
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await page.getByLabel('المظهر', { exact: true }).selectOption(theme);
    await page.screenshot({
      path: info.outputPath('chooser-' + theme + '.png'),
      fullPage: true,
      animations: 'disabled',
    });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  for (const name of ['عيادة المنصور', 'عيادة البصرة']) {
    await page
      .getByRole('article')
      .filter({ has: page.getByRole('heading', { name, exact: true }) })
      .getByRole('link', { name: 'فتح العيادة', exact: true })
      .click();
    await expect(page.locator('.clinic-site-heading')).toContainText(name);
    const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole('link', { name: 'اختيار عيادة أخرى', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'اختيار العيادة', exact: true })).toBeVisible();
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
  await page.getByRole('button', { name: 'فصل العيادات', exact: true }).click();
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
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: 'موقع التاريخ القديم', exact: true }) })
    .getByRole('link', { name: 'فتح العيادة', exact: true })
    .click();
  await expect(page.locator('.clinic-site-heading')).toContainText('موقع التاريخ القديم');
  await page.goto('/clinic?org=' + d.org + '&branch=' + randomUUID());
  await expect(
    page.getByRole('heading', { name: 'ما عندك صلاحية لهذا الموقع', exact: true }),
  ).toBeVisible();
});
