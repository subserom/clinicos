import 'dotenv/config';
import { test, expect } from '@playwright/test';
import { provisionTestClient } from './client-fixture';
import { database } from '../../apps/api/src/database';
import { baghdadDay } from '../../packages/config/src/clinic-time';
import { setTheme } from './theme-helper';
test('owner compares same-name clinics, exports linked data and opens a private 16:9 waiting display', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب تجريبي',
    username: 'notes-' + crypto.randomUUID(),
    password: 'testpass',
    organizationName: 'عيادات الطبيب التجريبية',
    branchName: 'الموقع الأول',
  });
  const me = await (await page.request.get('/api/auth/me')).json(),
    org = me.workspaces[0].id,
    headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  const directory = (await (await page.request.get('/api/clinic-sites')).json()).organizations.find(
    (o: any) => o.id === org,
  );
  const branch = directory.sites[0].id;
  const split = await page.request.post('/api/clinic-sites/' + org + '/split', {
    headers,
    data: {
      keepBranchId: branch,
      keeper: { name: 'عيادة الطبيب التجريبية', address: 'المنصور' },
      others: [{ name: 'عيادة الطبيب التجريبية', address: 'الكرادة' }],
      version: directory.version,
      staff: [],
    },
  });
  expect(split.status()).toBe(201);
  const db = database();
  try {
    await db.clinicProfile.create({
      data: {
        organizationId: org,
        branchId: branch,
        doctorName: 'طبيب تجريبي',
        specialty: 'أخصائي أمراض القلب والشرايين',
      },
    });
    for (let i = 1; i <= 14; i++) {
      const p = await db.patient.create({
        data: { organizationId: org, branchId: branch, fileNumber: i, name: 'مراجع تجريبي ' + i },
      });
      await db.queueEntry.create({
        data: {
          organizationId: org,
          branchId: branch,
          patientId: p.id,
          day: baghdadDay(),
          number: i,
          status: i === 1 ? 'in_progress' : 'arrived',
        },
      });
    }
  } finally {
    await db.$disconnect();
  }
  await page.goto('/clinic?choose=1');
  await expect(page.getByRole('heading', { name: 'ملخص اليوم', exact: true })).toBeVisible();
  await expect(
    page.locator('.portfolio-sites .clinic-card').filter({ hasText: 'المنصور' }),
  ).toContainText('١٤');
  await expect(
    page.locator('.portfolio-sites .clinic-card').filter({ hasText: 'الكرادة' }),
  ).toContainText('٠');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: info.outputPath('clinic-chooser-' + theme + '.png'),
      fullPage: true,
    });
  }
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'فتح القائمة', exact: true }).click();
  await page.getByRole('button', { name: 'التقارير', exact: true }).click();
  await page.getByRole('combobox', { name: 'المؤشر', exact: true }).selectOption('bookings');
  await expect(page.getByRole('img', { name: 'المواعيد المحجوزة', exact: true })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'المنصور' })).toContainText('١٤');
  await page.goto('/clinic?choose=1');
  await page
    .locator('.portfolio-sites .clinic-card')
    .filter({ hasText: 'المنصور' })
    .getByRole('link', { name: 'فتح العيادة', exact: true })
    .click();
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'فتح القائمة', exact: true }).click();
  await page.getByRole('button', { name: 'المرضى', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'المرضى', level: 1, exact: true })).toBeVisible();
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'فتح القائمة', exact: true }).click();
  await page.getByRole('button', { name: 'إعدادات العيادة', exact: true }).click();
  await page.getByRole('tab', { name: 'الحساب والأمان', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'تغيير كلمة المرور', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'تصدير البيانات', exact: true }).click();
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'تنزيل ملف البيانات', exact: true }).click();
  const file = await event;
  expect(file.suggestedFilename()).toMatch(/\.json$/);
  await file.saveAs(info.outputPath('synthetic-data-export.json'));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/waiting?org=' + org + '&branch=' + branch);
  await expect(page.locator('.waiting-person')).toHaveCount(14);
  await expect(page.locator('.waiting-title')).toContainText('أخصائي أمراض القلب والشرايين');
  await expect(page.locator('.waiting-person.current')).toHaveCount(1);
  await expect(page.locator('.global-theme')).toHaveCount(0);
  const one = await page.locator('.waiting-person').nth(0).boundingBox(),
    seven = await page.locator('.waiting-person').nth(6).boundingBox(),
    eight = await page.locator('.waiting-person').nth(7).boundingBox();
  expect(one!.x).toBeGreaterThan(eight!.x);
  expect(seven!.y).toBeGreaterThan(one!.y);
  expect(Math.abs(one!.y - eight!.y)).toBeLessThan(2);
  expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(
    false,
  );
  await page.screenshot({ path: info.outputPath('waiting-16-9.png'), fullPage: true });
  await page.route('**/api/organizations/*/waiting-display*', (r) =>
    r.fulfill({ status: 401, json: {} }),
  );
  await expect(page.locator('.waiting-person')).toHaveCount(0, { timeout: 15000 });
  await expect(page.locator('.waiting-empty')).toContainText('انتهت صلاحية العرض');
});
for (const existing of [false, true]) {
  test(`invitation entry accepts a ${existing ? 'previously registered' : 'new'} scoped colleague without administrator access`, async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(90000);
    await provisionTestClient(page.context(), baseURL!, {
      clientType: 'medical_complex',
      workspaceSystem: 'PharmaOS',
      name: 'مسؤول تجريبي',
      username: 'invite-owner-' + crypto.randomUUID(),
      password: 'testpass',
      organizationName: 'صيدلية تجريبية',
      branchName: 'المقر',
    });
    const me = await (await page.request.get('/api/auth/me')).json(),
      org = me.workspaces[0].id,
      branch = me.workspaces[0].branches[0].id,
      username = 'invited-' + crypto.randomUUID();
    const roles = await (await page.request.get('/api/organizations/' + org + '/roles')).json(),
      role = roles.find((r: any) => r.systemKey === 'receptionist');
    const result = await page.request.post('/api/organizations/' + org + '/invitations', {
      headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
      data: { username, roleId: role.id, organizationWide: false, branchIds: [branch] },
    });
    expect(result.status()).toBe(201);
    const token = (await result.json()).token;
    const ctx = await browser.newContext(),
      guest = await ctx.newPage();
    try {
      if (existing) {
        expect(
          (
            await guest.request.post(baseURL! + '/api/auth/signup', {
              headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
              data: { name: 'زميل موجود', username, password: 'testpass' },
            })
          ).status(),
        ).toBe(201);
        await ctx.clearCookies();
      }
      await guest.goto(baseURL + '/login/pharmaos');
      await guest.getByRole('tab', { name: 'الدخول بدعوة', exact: true }).click();
      if (existing) {
        await guest.getByRole('checkbox', { name: 'لدي حساب مسبقاً', exact: true }).check();
        await expect(guest.getByLabel('الاسم الكامل', { exact: true })).toHaveCount(0);
      } else await guest.getByLabel('الاسم الكامل', { exact: true }).fill('زميل تجريبي');
      await guest.getByLabel('اسم المستخدم', { exact: true }).fill(username);
      await guest.getByLabel('كلمة المرور', { exact: true }).fill('testpass');
      await guest.getByLabel('رمز الدعوة', { exact: true }).fill(token);
      await guest.getByRole('button', { name: 'الانضمام بدعوة', exact: true }).last().click();
      await expect(guest.locator('.special-shell')).toBeVisible();
      const who = await (await guest.request.get('/api/auth/me')).json();
      expect(who.user.platformAdmin).toBe(false);
      expect(who.workspaces[0].roleKey).toBe('receptionist');
      // Server-side export rejection is checked with isolated rate limits in workspace-tools.test.ts.
      // Here verify that the invited member's real settings never offer the owner download control.
      await guest.goto(baseURL + '/systems/PharmaOS?view=settings');
      await expect(guest.locator('.special-shell')).toBeVisible();
      await expect(
        guest.getByRole('heading', { name: 'بيانات الصيدلية', exact: true }),
      ).toBeVisible();
      await expect(
        guest.getByRole('button', { name: 'تنزيل ملف البيانات', exact: true }),
      ).toHaveCount(0);
    } finally {
      await ctx.close();
    }
  });
}
