import { submitAuth } from './auth-cooldown';
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { database } from '../../apps/api/src/database';
import { digest, hashPassword, token } from '../../apps/api/src/security';
import { provisionTestClient } from './client-fixture';
import { setTheme } from './theme-helper';

test('provisions a veterinary clinic in the platform and opens its real workspace', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(15000);
  if (!new URL(process.env.DATABASE_URL || 'http://localhost').pathname.endsWith('_test'))
    throw new Error('Synthetic database required');

  const db = database();
  const password = 'testpass';
  const username = 'vet-ui-' + randomUUID();
  const name = 'عيادة الرفق البيطرية التجريبية';
  const admin = await db.user.create({
    data: {
      name: 'مسؤول منصة تجريبي',
      platformAdmin: true,
      passwordHash: await hashPassword(password),
    },
  });
  try {
    const key = token();
    await db.session.create({
      data: { userId: admin.id, tokenHash: digest(key), expiresAt: new Date(Date.now() + 300000) },
    });
    await page.context().addCookies([{ name: 'clinicos_session', value: key, url: baseURL! }]);
    await page.goto('/owner');
    await expect(page.locator('.workspace-sidebar-brand svg.os-icon')).toHaveCount(1);
    await page.getByRole('button', { name: 'إضافة جهة', exact: true }).click();

    const modal = page.getByRole('dialog');
    await modal.getByLabel('النظام', { exact: true }).selectOption('VetOS');
    await modal.getByLabel('اسم العيادة البيطرية', { exact: true }).fill(name);
    await modal.getByLabel('المحافظة', { exact: true }).fill('بغداد');
    await modal.getByLabel('رقم الهاتف', { exact: true }).fill('07000000000');
    await modal.getByLabel('اسم الطبيب أو المالك', { exact: true }).fill('طبيب بيطري تجريبي');
    await modal.getByLabel('اسم مستخدم المسؤول الأول', { exact: true }).fill(username);
    await modal.getByLabel(/كلمة مرور/).fill(password);
    await modal.getByLabel('المدينة أو القضاء', { exact: true }).fill('الكرخ');
    await modal.getByLabel('العنوان', { exact: true }).fill('عنوان بيطري تجريبي');
    await modal.getByLabel('رقم واتساب', { exact: true }).fill('07000000000');
    await modal
      .getByRole('combobox', { name: 'نوع العيادة البيطرية', exact: true })
      .selectOption('pets');
    await modal.getByRole('combobox', { name: 'نوع الفترة', exact: true }).selectOption('free');
    const created = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/platform/entities') && response.request().method() === 'POST',
    );
    await modal.getByRole('button', { name: 'حفظ', exact: true }).click();
    expect((await created).status()).toBe(201);
    await expect(modal).toHaveCount(0);

    await page.context().clearCookies();
    await page.goto('/');
    const vet = page.getByRole('article', { name: 'VetOS', exact: true });
    await expect(vet.getByText('إدارة العيادات البيطرية', { exact: true })).toBeVisible();
    await expect(
      vet.getByText('إدارة الحيوانات والمواعيد والزيارات واللقاحات والعلاجات البيطرية.'),
    ).toBeVisible();
    await expect(vet.locator('svg.os-icon path')).toHaveCount(3);
    await vet.getByRole('link', { name: 'اختيار نظام VetOS' }).click();
    await expect(page).toHaveURL(/\/login\/vetos$/);
    await page.getByLabel('اسم المستخدم', { exact: true }).fill(username);
    await page.getByLabel('كلمة المرور', { exact: true }).fill(password);
    await submitAuth(
      page,
      page.getByRole('button', { name: 'تسجيل الدخول', exact: true }),
      'login',
    );
    await page.waitForURL(/\/vet$/);
    await expect(page.getByRole('heading', { name: 'نظرة عامة' })).toBeVisible();
    await expect(page.getByText(name, { exact: true }).first()).toBeAttached();
    await expect(page.getByText('عيادة الحيوانات الأليفة', { exact: true })).toBeVisible();
    await expect(page.getByText('المستخدمون النشطون في الفرع').locator('..')).toContainText('١');
    await expect(page.getByText('حالة الاشتراك').locator('..')).toContainText('نشط');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
      await setTheme(page, theme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        await page.evaluate(() => innerWidth),
      );
    }

    const sidebar = page.locator('.workspace-sidebar');
    const open = async () => {
      const menu = page.getByRole('button', { name: /فتح قائمة النظام|Open system navigation/ });
      if (await menu.isVisible()) await menu.click();
    };
    await open();
    await sidebar.getByRole('link', { name: 'الملاك والحيوانات', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'الملاك', exact: true })).toBeVisible();
    await open();
    await sidebar.getByRole('link', { name: 'الإعدادات', exact: true }).click();
    const settings = page.getByRole('main').locator('form').first();
    await settings.getByLabel('اسم العيادة البيطرية').fill(name + ' المحدّثة');
    await settings.getByLabel('رقم واتساب').fill('07900000000');
    await settings.getByLabel('المنطقة الزمنية').fill('Etc/UTC');
    await settings.getByRole('combobox', { name: 'اللغة', exact: true }).selectOption('en');
    await settings.getByRole('combobox', { name: 'الثيم', exact: true }).selectOption('dark');
    await settings.getByRole('button', { name: 'حفظ الإعدادات', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Clinic settings saved.');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByLabel('Veterinary clinic name').first()).toHaveValue(name + ' المحدّثة');
    await expect(page.getByLabel('WhatsApp number').first()).toHaveValue('07900000000');
    await expect(page.locator('.global-clock')).toHaveAttribute('aria-label', /Etc\/UTC/);

    await page.locator('summary').filter({ hasText: 'Add veterinary branch' }).click();
    const branchForm = page.locator('details form');
    for (const [label, value] of Object.entries({
      'Veterinary clinic name': 'Synthetic second branch',
      'Veterinarian or owner name': 'Synthetic veterinarian',
      Governorate: 'Baghdad',
      'City or district': 'Karkh',
      Address: 'Synthetic street',
      'Phone number': '07000000001',
      'WhatsApp number': '07000000001',
    }))
      await branchForm.getByLabel(label, { exact: true }).fill(value);
    await branchForm.getByRole('button', { name: 'Add veterinary branch', exact: true }).click();
    await expect(page.getByText('Veterinary branch added.', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Manage users', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Users', exact: true }).first()).toBeVisible();
    await page.getByLabel('Username', { exact: true }).fill('invite-ui-' + randomUUID());
    await page
      .getByRole('combobox', { name: 'Role', exact: true })
      .selectOption({ label: 'Veterinarian' });
    await page
      .getByRole('combobox', { name: 'Access scope', exact: true })
      .selectOption({ label: 'Synthetic second branch' });
    await page.getByRole('button', { name: 'Create invitation', exact: true }).click();
    await expect(page.getByLabel('Invitation code')).toHaveValue(/^[a-f0-9]{64}$/);

    await open();
    await sidebar.getByRole('link', { name: 'Choose another system', exact: true }).click();
    await expect(page.getByRole('link', { name: 'اختيار نظام VetOS' })).toBeVisible();
    await page.getByRole('link', { name: 'اختيار نظام VetOS' }).click();
    await expect(page).toHaveURL(/\/vet$/);
    await open();
    await sidebar.locator('summary').click();
    await sidebar.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(baseURL + '/');
    expect((await page.request.get('/api/auth/me')).status()).toBe(401);
  } finally {
    await db.session.deleteMany({ where: { userId: admin.id } });
    await db.user.delete({ where: { id: admin.id } });
    await db.$disconnect();
  }
});

test('requires a VetOS membership for direct routing and API access', async ({ page, baseURL }) => {
  await page.goto('/vet');
  await expect(page).toHaveURL(/\/login\/vetos$/);
  await provisionTestClient(page.context(), baseURL!, {
    username: 'non-vet-' + randomUUID(),
    password: 'testpass',
    name: 'طبيب بشري تجريبي',
    organizationName: 'عيادة بشرية تجريبية',
    branchName: 'الفرع التجريبي',
  });
  await page.goto('/vet');
  await expect(
    page.getByRole('heading', { name: 'العيادة البيطرية غير متاحة لحسابك.' }),
  ).toBeVisible();
  expect((await page.request.get('/api/auth/access?system=VetOS')).status()).toBe(403);
  expect(await (await page.request.get('/api/vet/clinics')).json()).toEqual([]);
});
