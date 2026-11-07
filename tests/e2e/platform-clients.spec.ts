import 'dotenv/config';
import { test, expect, type Page } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import { database } from '../../apps/api/src/database';
import { hashPassword, digest, token } from '../../apps/api/src/security';

const suffix = randomUUID();
const adminUsername = `clients-admin-${suffix}`;
const password = randomBytes(6).toString('hex');
let db: ReturnType<typeof database>;
test.beforeAll(async () => {
  if (
    !process.env.DATABASE_URL ||
    !/_(test|demo)$/.test(new URL(process.env.DATABASE_URL).pathname)
  )
    throw new Error(
      'Client browser tests require the running API to use an isolated _test or _demo database',
    );
  db = database();
  await db.user.create({
    data: {
      name: 'Synthetic client tester',
      username: adminUsername,
      passwordHash: await hashPassword(password),
      platformAdmin: true,
    },
  });
});
test.afterAll(async () => {
  if (db) {
    await db.session.deleteMany({ where: { user: { username: adminUsername } } });
    await db.user.deleteMany({ where: { username: adminUsername } });
    await db.$disconnect();
  }
});
const openClients = async (page: Page) => {
  // Platform landing action is visible on both mobile and desktop.
  await page.getByRole('button', { name: 'العملاء', exact: true }).last().click();
  await expect(page.getByRole('button', { name: 'إضافة عميل', exact: true })).toBeVisible();
};
test('admin provisions doctor and complex, persists specialty, and both accounts sign in without platform privileges', async ({
  page,
  baseURL,
  browser,
}, testInfo) => {
  const admin = await db.user.findUniqueOrThrow({ where: { username: adminUsername } });
  const raw = token();
  await db.session.create({
    data: { userId: admin.id, tokenHash: digest(raw), expiresAt: new Date(Date.now() + 600000) },
  });
  await page
    .context()
    .addCookies([
      { name: 'clinicos_session', value: raw, url: baseURL!, httpOnly: true, sameSite: 'Lax' },
    ]);
  await page.goto('/login');
  await openClients(page);
  const doctorUsername = `doctor-${suffix}`,
    complexUsername = `complex-${suffix}`;
  const doctorName = `عيادة تجريبية ${suffix.slice(0, 8)}`,
    complexName = `مجمع تجريبي ${suffix.slice(0, 8)}`;
  await page.getByRole('button', { name: 'إضافة عميل', exact: true }).click();
  await page.getByLabel('اسم العيادة', { exact: true }).fill(doctorName);
  await page.getByLabel('اسم الطبيب', { exact: true }).fill('طبيب تجريبي');
  await page.getByLabel('اسم المستخدم', { exact: true }).fill(doctorUsername);
  await page.getByLabel('كلمة المرور', { exact: false }).fill(password);
  await page.getByLabel('الاختصاص', { exact: true }).selectOption('custom');
  await page.getByLabel('اختصاص آخر', { exact: true }).fill('اختصاص تجريبي مخصص');
  await expect(page.getByLabel('كلمة المرور', { exact: false })).toHaveAttribute(
    'type',
    'password',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.screenshot({ path: testInfo.outputPath('client-form.png'), fullPage: true });
  await page.getByRole('button', { name: 'إنشاء العميل والحساب', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'تم إنشاء العميل وحسابه بنجاح.' }),
  ).toBeVisible();
  const doctorRow = page.getByRole('row').filter({ hasText: doctorName });
  await expect(doctorRow).toContainText(doctorUsername);
  await expect(doctorRow).toContainText('اختصاص تجريبي مخصص');
  expect((await page.request.get('/api/auth/me')).status()).toBe(200);
  await page.getByRole('button', { name: 'إضافة عميل', exact: true }).click();
  await page.getByRole('radio', { name: 'مجمع طبي', exact: true }).check();
  await expect(page.getByLabel('الاختصاص', { exact: true })).toHaveCount(0);
  await page.getByLabel('اسم المجمع', { exact: true }).fill(complexName);
  await page.getByLabel('اسم مسؤول الحساب', { exact: true }).fill('مسؤول تجريبي');
  await page.getByLabel('اسم المستخدم', { exact: true }).fill(complexUsername);
  await page.getByLabel('كلمة المرور', { exact: false }).fill(password);
  await page.getByRole('button', { name: 'إنشاء العميل والحساب', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'تم إنشاء العميل وحسابه بنجاح.' }),
  ).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: complexName })).toContainText('مجمع طبي');
  await page.reload();
  await openClients(page);
  await expect(page.getByRole('row').filter({ hasText: doctorName })).toContainText(
    'اختصاص تجريبي مخصص',
  );
  await expect(page.getByRole('row').filter({ hasText: complexName })).toContainText(
    complexUsername,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { name: 'Clients', exact: true }).first()).toBeVisible();
  const ids: string[] = [];
  for (const username of [doctorUsername, complexUsername]) {
    const context = await browser.newContext({ baseURL });
    const clientPage = await context.newPage();
    await clientPage.goto('/login');
    await clientPage.getByLabel('اسم المستخدم', { exact: true }).fill(username);
    await clientPage.getByLabel('كلمة المرور', { exact: true }).fill(password);
    await clientPage.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click();
    await expect(clientPage.getByRole('heading', { name: /أهلاً بعودتك/ })).toBeVisible();
    const me = await (await context.request.get('/api/auth/me')).json();
    expect(me.user.platformAdmin).toBe(false);
    expect(me.workspaces).toHaveLength(1);
    ids.push(me.workspaces[0].id);
    expect((await context.request.get('/api/platform/clients')).status()).toBe(403);
    await context.close();
  }
  expect(ids[0]).not.toBe(ids[1]);
});
