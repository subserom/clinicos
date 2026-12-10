import 'dotenv/config';
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { database } from '../../apps/api/src/database';
import { setTheme } from './theme-helper';

test('clinic settings invite a secretary to the selected clinic and preserve reception-only server access', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(12000);
  await provisionTestClient(page.context(), baseURL!, {
    name: 'مالك عيادة صناعية',
    username: 'secretary-owner-' + randomUUID(),
    password: 'testpass',
    organizationName: 'عيادة دعوة السكرتير الصناعية',
    branchName: 'عيادة السكرتير المسموحة',
  });
  const identity = await (await page.request.get('/api/auth/me')).json(),
    org = identity.workspaces[0].id,
    branch = identity.workspaces[0].branches[0].id;
  if (
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.match(/_(test|demo)$/)
  )
    throw Error('Synthetic DB required');
  const db = database();
  let sibling: string;
  try {
    await db.organization.update({ where: { id: org }, data: { clinicMode: 'separate' } });
    sibling = (
      await db.branch.create({ data: { organizationId: org, name: 'عيادة ثانية غير مخوّلة' } })
    ).id;
  } finally {
    await db.$disconnect();
  }
  await page.goto('/clinic?org=' + org + '&branch=' + branch);
  const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page
    .locator('.clinic-sidebar')
    .getByRole('button', { name: 'إعدادات العيادات', exact: true })
    .click();
  await page.getByRole('tab', { name: 'الفريق والدعوات', exact: true }).click();
  const form = page.getByRole('region', { name: 'إضافة سكرتير', exact: true });
  await expect(form).toBeVisible();
  await expect(
    form.getByRole('checkbox', { name: 'عيادة السكرتير المسموحة', exact: true }),
  ).toBeChecked();
  await expect(
    form.getByRole('checkbox', { name: 'عيادة ثانية غير مخوّلة', exact: true }),
  ).not.toBeChecked();
  const username = 'secretary-' + randomUUID();
  await form.getByLabel('اسم مستخدم السكرتير', { exact: true }).fill(username);
  await form.getByRole('checkbox', { name: 'عيادة السكرتير المسموحة', exact: true }).uncheck();
  await expect(form.getByRole('button', { name: 'إنشاء دعوة سكرتير', exact: true })).toBeDisabled();
  await form.getByRole('checkbox', { name: 'عيادة السكرتير المسموحة', exact: true }).check();
  const invitation = page.waitForRequest(
    (r) => r.url().endsWith('/invitations') && r.method() === 'POST',
  );
  await form.getByRole('button', { name: 'إنشاء دعوة سكرتير', exact: true }).click();
  expect((await invitation).postDataJSON()).toMatchObject({
    username,
    organizationWide: false,
    branchIds: [branch],
  });
  const issued = form.getByRole('textbox', { name: 'رمز دعوة السكرتير', exact: true });
  await expect(issued).toHaveValue(/^[a-f0-9]{64}$/);
  const token = await issued.inputValue();
  // Keep the one-time code private in review images, without altering application behavior.
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    const chrome = await page.addStyleTag({
      content: '.global-theme { visibility:hidden!important; }',
    });
    try {
      await form.screenshot({
        path: info.outputPath('secretary-settings-' + theme + '.png'),
        mask: [issued],
      });
    } finally {
      await chrome.evaluate((e) => e.remove());
    }
  }
  const context = await browser.newContext({
    baseURL,
    viewport: page.viewportSize(),
    isMobile: info.project.name !== 'desktop',
    hasTouch: info.project.name !== 'desktop',
  });
  try {
    const staff = await context.newPage();
    staff.setDefaultTimeout(12000);
    await staff.goto('/join');
    await staff.getByLabel('الاسم الكامل', { exact: true }).fill('سكرتير صناعي للتجربة');
    await staff.getByLabel('اسم المستخدم', { exact: true }).fill(username);
    await staff.getByLabel('كلمة المرور', { exact: true }).fill('testpass');
    await staff.getByLabel('رمز الدعوة', { exact: true }).fill(token);
    await staff.getByRole('button', { name: 'الانضمام بدعوة', exact: true }).last().click();
    const chooser = staff.getByRole('heading', { name: 'اختيار العيادة', exact: true });
    const schedule = staff.getByRole('heading', { name: 'جدول المراجعين', level: 1, exact: true });
    await expect(schedule).toBeVisible();
    await expect(chooser).toHaveCount(0);
    await staff.goto('/clinic?choose=1');
    await expect(schedule).toBeVisible();
    await expect(chooser).toHaveCount(0);
    const staffMenu = staff.getByRole('button', { name: 'فتح القائمة', exact: true });
    if (await staffMenu.isVisible()) await staffMenu.click();
    await expect(staff.locator('.clinic-sidebar-name')).toHaveText('عيادة السكرتير المسموحة');
    const switchClinic = staff.locator('.clinic-sidebar a[href="/clinic?choose=1"]');
    await expect(switchClinic).toHaveCount(0);
    const me = await (await staff.request.get('/api/auth/me')).json(),
      workspace = me.workspaces.find((w: any) => w.id === org);
    expect(workspace.roleKey).toBe('receptionist');
    expect(workspace.organizationWide).toBe(false);
    expect(workspace.branches.map((b: any) => b.id)).toEqual([branch]);
    for (const path of [
      `/api/organizations/${org}/clinic/${branch}/visits`,
      `/api/organizations/${org}/clinic/${sibling}/profile`,
    ])
      expect((await staff.request.get(path)).status()).toBe(403);
    expect(
      (
        await staff.request.post(`/api/organizations/${org}/invitations`, {
          headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
          data: {
            username: 'unauthorized-secretary',
            roleId: '00000000-0000-4000-8000-000000000001',
            organizationWide: true,
            branchIds: [],
          },
        })
      ).status(),
    ).toBe(403);
    await expect(staff.getByRole('button', { name: 'جدول المراجعين', exact: true })).toBeVisible();
    await expect(staff.getByRole('button', { name: 'مساحة العمل', exact: true })).toHaveCount(0);
    await staff.goto(`/clinic?org=${org}&branch=${sibling}`);
    await expect(staff.getByRole('heading', { name: 'ما عندك صلاحية لهذا الموقع' })).toBeVisible();
    await staff.getByRole('link', { name: 'العودة إلى عيادتك' }).click();
    await expect(schedule).toBeVisible();

    const { organizations } = await (await page.request.get('/api/clinic-sites')).json();
    const organization = organizations.find((item: any) => item.id === org);
    const member = organization.staff.find((item: any) => item.username === username);
    const grant = await page.request.patch(`/api/clinic-sites/${org}/grants`, {
      headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
      data: {
        version: organization.version,
        grants: [{ memberId: member.id, branchIds: [branch, sibling] }],
      },
    });
    expect(grant.ok()).toBe(true);
    await staff.goto('/clinic');
    await expect(chooser).toBeVisible();
    const clinicCards = staff.locator('.portfolio-sites .clinic-card');
    await expect(clinicCards).toHaveCount(2);
    await clinicCards
      .filter({ has: staff.getByRole('heading', { name: 'عيادة ثانية غير مخوّلة', exact: true }) })
      .getByRole('link', { name: 'فتح العيادة', exact: true })
      .click();
    await expect(schedule).toBeVisible();
    if (await staffMenu.isVisible()) await staffMenu.click();
    await expect(switchClinic).toBeVisible();
    await switchClinic.click();
    await expect(chooser).toBeVisible();
  } finally {
    await context.close();
  }
});
