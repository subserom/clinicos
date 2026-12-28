import { test, expect } from '@playwright/test';
import { provisionTestClient } from './client-fixture';
test('admin-provisioned account, persisted branch, RTL/LTR, responsive navigation and logout', async ({
  page,
  baseURL,
}, testInfo) => {
  const username = `e2e-${crypto.randomUUID()}`;
  await provisionTestClient(page.context(), baseURL!, {
    clientType: 'medical_complex',
    workspaceSystem: 'PharmaOS',
    name: 'فريق الاختبار',
    username,
    password: 'testpass',
    organizationName: 'مؤسسة الاختبار',
    branchName: 'الفرع الأول',
  });
  await page.goto('/workspace?manage=1');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: /أهلاً بعودتك/ })).toBeVisible();
  await expect(page.locator('.date-branch a')).toHaveText('فتح PharmaOS');
  await expect(page.locator('a[href="/clinic"]')).toHaveCount(0);
  await expect(page.getByText('مساحة العيادة متاحة الآن', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /^إضافة فرع/ }).click();
  await page.getByLabel('اسم الفرع', { exact: true }).fill('فرع الاختبار الجديد');
  await page.getByLabel('العنوان').fill('عنوان افتراضي');
  await page.getByRole('button', { name: 'إنشاء', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'فرع الاختبار الجديد' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: /أهلاً بعودتك/ })).toBeVisible();
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'مساحة العمل', exact: true }).click();
  const account = page.locator('.workspace-sidebar-account > summary');
  await account.click();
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
  await account.click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true }).last()).toBeVisible();
});
