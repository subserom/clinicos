import { test, expect } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { submitAuth } from './auth-cooldown';

test('reference sign-in is responsive, preserves privacy, and supports errors, visibility, help and home navigation', async ({
  page,
}, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1672, height: 941 });
  await page.goto('/login');
  await expect(
    page.getByRole('heading', { name: 'تسجيل الدخول', level: 1, exact: true }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole('button', { name: 'إنشاء مؤسسة', exact: true })).toHaveCount(0);
  await expect(page.locator('input[type=email]')).toHaveCount(0);
  await page.getByLabel('اسم المستخدم', { exact: true }).fill('synthetic_user');
  const password = page.getByLabel('كلمة المرور', { exact: true });
  await password.fill('testpass');
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'إظهار كلمة المرور', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'إخفاء كلمة المرور', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await page.screenshot({ path: info.outputPath('clinicOS-sign-in.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  const help = page.getByRole('button', { name: 'نسيت كلمة المرور؟', exact: true });
  await help.click();
  await expect(page.getByRole('dialog')).toContainText(
    'استعادة كلمة المرور تلقائياً غير متاحة حالياً',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(help).toBeFocused();
  await expect(password).toHaveValue('testpass');
  let calls = 0;
  await page.route('**/api/auth/login', (route) => {
    calls++;
    expect(route.request().headers()['x-clinicos-csrf']).toBe('1');
    return route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Invalid credentials' }),
    });
  });
  await password.press('Enter');
  await expect(page.locator('#signin-error')).toHaveText('اسم المستخدم أو كلمة المرور غير صحيحة.');
  expect(calls).toBe(1);
  await page.unroute('**/api/auth/login');
  await page.route('**/api/auth/login', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
  );
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
  await expect(page.locator('#signin-error')).toContainText('خدمة تسجيل الدخول غير متاحة حالياً');
  await expect(password).toHaveValue('testpass');
  await page.unroute('**/api/auth/login');
  await page.getByRole('link', { name: 'العودة لاختيار النظام', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('link', { name: 'اختيار نظام ClinicOS', exact: true }).click();
  await expect(page).toHaveURL(/\/login\/clinicos$/);
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { name: 'Sign in', level: 1, exact: true })).toBeVisible();
  if (info.project.name === 'mobile') {
    await page.setViewportSize({ width: 320, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
  }
});
test('a provisioned account signs in through the actual reference form and receives a revocable session', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180000);
  const username = `signin-${randomUUID()}`,
    password = randomBytes(6).toString('hex');
  await provisionTestClient(
    page.context(),
    baseURL!,
    {
      name: 'Synthetic reference login',
      username,
      password,
      organizationName: 'Synthetic reference clinic',
      branchName: 'Main',
    },
    false,
  );
  await page.goto('/login');
  await page.getByLabel('اسم المستخدم', { exact: true }).fill(username);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(password);
  await submitAuth(page, page.getByRole('button', { name: 'تسجيل الدخول', exact: true }), 'login');
  await expect(page.getByRole('heading', { name: 'مساحة العمل', exact: true })).toBeVisible();
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name === 'clinicos_session')?.httpOnly).toBe(true);
  const me = await (await page.request.get('/api/auth/me')).json();
  expect(me.user.username).toBe(username);
  expect(me.user.platformAdmin).toBe(false);
});
