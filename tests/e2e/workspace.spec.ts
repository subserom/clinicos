import { test, expect } from '@playwright/test';
test('register, persisted branch, RTL/LTR, responsive navigation and logout', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('button', { name: 'إنشاء مؤسسة', exact: true }).first().click();
  await page.getByLabel('الاسم الكامل', { exact: true }).fill('فريق الاختبار');
  await page.getByLabel('البريد الإلكتروني').fill(`e2e-${crypto.randomUUID()}@example.test`);
  await page.getByLabel('كلمة المرور').fill('e2e-password-2026-long');
  await page.getByLabel('اسم المؤسسة', { exact: true }).fill('مؤسسة الاختبار');
  await page.getByLabel('اسم الفرع الأول').fill('الفرع الأول');
  await page.getByRole('button', { name: 'إنشاء مؤسسة', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: /أهلاً بعودتك/ })).toBeVisible();
  await expect(
    page.getByText('العمليات السريرية في المرحلة القادمة', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: /^إضافة فرع/ }).click();
  await page.getByLabel('اسم الفرع', { exact: true }).fill('فرع الاختبار الجديد');
  await page.getByLabel('العنوان').fill('عنوان افتراضي');
  await page.getByRole('button', { name: 'إنشاء', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'فرع الاختبار الجديد' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: /أهلاً بعودتك/ })).toBeVisible();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Workspace', exact: true }).click();
  await page.getByRole('button', { name: 'Branches', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'فرع الاختبار الجديد' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(overflow).toBe(false);
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Workspace', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true }).last()).toBeVisible();
});
