import { setTheme } from './theme-helper';
import { test, expect } from '@playwright/test';
import { systems } from '../../packages/contracts/src/platform';
import { loginCatalog, loginPath } from '../../apps/web/app/components/systems/login-catalog';
test('each system has its own branded login route, keeps selection on submit and supports shared themes', async ({
  page,
}, info) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/auth/developer-access', (r) => r.fulfill({ json: { enabled: false } }));
  for (const system of systems) {
    await page.goto('/');
    await page.getByRole('link', { name: 'اختيار نظام ' + system, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(loginPath(system) + '$'));
    await expect(page).toHaveTitle('تسجيل الدخول | ' + system);
    await expect(
      page.locator('header').getByRole('link', { name: system, exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: system, exact: true })).toBeVisible();
    await expect(page.getByText(loginCatalog[system].ar.subtitle, { exact: true })).toBeVisible();
    if (system !== 'ClinicOS')
      await expect(page.getByText('ادخل إلى مساحة عمل عيادتك', { exact: true })).toHaveCount(0);
    const lab = page.getByLabel('اختصاص LabOS');
    if (system === 'LabOS') await lab.selectOption('radiology');
    else await expect(lab).toHaveCount(0);
    let submitted = false;
    await page.route('**/api/auth/login', async (r) => {
      const body = r.request().postDataJSON();
      expect(body.system).toBe(system);
      expect(r.request().headers()['x-clinicos-csrf']).toBe('1');
      expect(body.specialty).toBe(system === 'LabOS' ? 'radiology' : undefined);
      submitted = true;
      await r.fulfill({ status: 401, json: {} });
    });
    await page.getByLabel('اسم المستخدم', { exact: true }).fill('synthetic-user');
    await page.getByLabel('كلمة المرور', { exact: true }).fill('testpass');
    await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
    await expect(page.locator('#signin-error')).toContainText(
      'اسم المستخدم أو كلمة المرور غير صحيحة',
    );
    expect(submitted).toBe(true);
    await page.unroute('**/api/auth/login');
    await page.reload();
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await expect(page.getByText(loginCatalog[system].en.subtitle, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'العربية', exact: true }).click();
    for (const theme of ['light', 'dark', 'glass']) {
      await setTheme(page, theme);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
        false,
      );
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await page.evaluate(() => new Promise(requestAnimationFrame));
      await page.screenshot({
        path: info.outputPath(loginCatalog[system].slug + '-' + theme + '.png'),
        fullPage: true,
        animations: 'disabled',
      });
    }
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'glass');
  }
  // An unrelated query cannot change the system selected by the dedicated route.
  await page.goto('/login/pharmaos?system=ClinicOS');
  await expect(page.getByRole('heading', { name: 'PharmaOS', exact: true })).toBeVisible();
  const unknown = await page.request.get('/login/not-a-system');
  expect(unknown.status()).toBe(404);
  expect(errors).toEqual([]);
});
