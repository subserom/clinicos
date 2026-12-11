import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { provisionSpecialist } from './specialist-fixture';

for (const system of ['ClinicOS', 'ClinicOS+', 'PharmaOS', 'LabOS'] as const) {
  test(`${system} groups settings, language and logout under the sidebar account`, async ({
    page,
    baseURL,
  }) => {
    if (system === 'PharmaOS' || system === 'LabOS') {
      await provisionSpecialist(page.context(), baseURL!, system);
    } else {
      await provisionTestClient(page.context(), baseURL!, {
        clientType: system === 'ClinicOS' ? 'doctor' : 'medical_complex',
        name: 'حساب تجريبي للقائمة',
        username: 'sidebar-' + randomUUID(),
        password: 'testpass',
        organizationName: 'مؤسسة تجريبية للقائمة',
        branchName: 'فرع تجريبي',
      });
    }
    const { user } = await (await page.request.get('/api/auth/me')).json();
    await page.goto(
      system === 'ClinicOS'
        ? '/clinic'
        : system === 'ClinicOS+'
          ? '/complex'
          : '/systems/' + system + (system === 'LabOS' ? '?specialty=pathology' : ''),
    );
    const sidebar = page.locator('.workspace-sidebar');
    const trigger = sidebar.locator('.workspace-sidebar-account > summary');
    const drawer = page.locator('.workspace-drawer-toggle').first();
    const openMenu = async () => {
      if (page.viewportSize()!.width <= 1149) {
        await expect(drawer).toBeVisible();
        if ((await drawer.getAttribute('aria-expanded')) !== 'true') await drawer.click();
      }
      await trigger.click();
    };
    const signOut = sidebar.getByRole('button', { name: 'تسجيل الخروج', exact: true });
    await expect(trigger).toHaveText(user.name);
    await expect(signOut).toBeHidden();
    await openMenu();
    await expect(signOut).toBeVisible();
    await sidebar.getByRole('button', { name: 'إعدادات الحساب', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'إعدادات الحساب' });
    await expect(settings.getByLabel('كلمة المرور الحالية')).toBeVisible();
    await settings.getByRole('button', { name: 'إغلاق', exact: true }).click();
    await expect(settings).toBeHidden();
    await openMenu();
    await sidebar.getByRole('button', { name: 'English', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.reload();
    await openMenu();
    await sidebar.getByRole('button', { name: 'العربية', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await openMenu();
    const logout = page.waitForResponse((response) => response.url().endsWith('/api/auth/logout'));
    await signOut.click();
    expect((await logout).ok()).toBe(true);
    await expect.poll(async () => (await page.request.get('/api/auth/me')).status()).toBe(401);
    await page.waitForURL((url) => url.pathname === (system === 'ClinicOS' ? '/login' : '/'));
    await expect(sidebar).toBeHidden();
  });
}
