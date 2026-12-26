import { setTheme } from './theme-helper';
import { test, expect } from '@playwright/test';
import { systems } from '../../packages/contracts/src/platform';
import { loginCatalog, loginPath } from '../../apps/web/app/components/systems/login-catalog';

test('system chooser fits the viewport and shares the entry theme with sign-in', async ({
  page,
}, info) => {
  const viewports =
    info.project.name === 'desktop'
      ? [
          { width: 1024, height: 576 },
          { width: 1366, height: 640 },
          { width: 1920, height: 1080 },
        ]
      : [
          { width: 390, height: 664 },
          { width: 360, height: 664 },
          { width: 320, height: 664 },
        ];
  const controls = page.getByRole('link', { name: /^اختيار نظام / });
  const bar = page.locator('.global-theme');
  await page.goto('/');
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    await page.evaluate(() => document.fonts.ready);
    await expect(controls).toHaveCount(systems.length);
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await expect(bar).toBeInViewport();
      for (const control of await controls.all()) {
        await expect(control).toBeInViewport({ ratio: 1 });
      }
      if (viewport.width <= 480) {
        const card = page.getByRole('article', { name: 'VetOS' });
        const edges = await card
          .locator('h2, p')
          .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().right));
        expect(edges.length).toBeGreaterThan(1);
        expect(Math.max(...edges) - Math.min(...edges)).toBeLessThanOrEqual(1);
      }
      expect(
        await page.evaluate(() => ({
          width: document.documentElement.scrollWidth - innerWidth,
          height: document.documentElement.scrollHeight - innerHeight,
        })),
      ).toEqual({ width: 0, height: 0 });
    }
  }
  await setTheme(page, 'dark');
  await expect(bar).toHaveCSS('background-color', 'rgb(16, 30, 42)');
  await controls.first().click();
  await expect(page).toHaveURL(new RegExp(loginPath(systems[0]) + '$'));
  await expect(bar).toHaveCSS('background-color', 'rgb(16, 30, 42)');
});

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
    const heading = page.getByRole('heading', { name: 'تسجيل الدخول', exact: true });
    await expect(heading).toBeVisible();
    const entryModes = page.getByRole('tablist', { name: 'طريقة الدخول', exact: true });
    await expect(entryModes).toBeVisible();
    await expect
      .poll(async () => {
        const [title, tabs] = await Promise.all([heading.boundingBox(), entryModes.boundingBox()]);
        return title && tabs ? tabs.y - title.y - title.height : 0;
      })
      .toBeGreaterThanOrEqual(8);
    await expect(heading.locator('..').locator('svg, h2, p')).toHaveCount(0);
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
    const englishHeading = page.getByRole('heading', { name: 'Sign in', exact: true });
    await expect(englishHeading).toBeVisible();
    await expect(englishHeading.locator('..').locator('svg, h2, p')).toHaveCount(0);
    await page.getByRole('button', { name: 'العربية', exact: true }).click();
    for (const theme of ['light', 'dark', 'glass-dark', 'glass']) {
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
  await expect(
    page.locator('header').getByRole('link', { name: 'PharmaOS', exact: true }),
  ).toBeVisible();
  const unknown = await page.request.get('/login/not-a-system');
  expect(unknown.status()).toBe(404);
  expect(errors).toEqual([]);
});

test('all login and invitation controls fit a 16:9 desktop and the shorter browser viewport', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Desktop viewport sizes');
  test.setTimeout(90000);
  await page.route('**/api/auth/developer-access', (r) => r.fulfill({ json: { enabled: true } }));
  const fits = async () => {
    await page.evaluate(() => document.fonts.ready);
    const controls = [
      page.getByRole('link', { name: 'العودة لاختيار النظام' }),
      page.locator('form button[type="submit"]'),
      page.getByRole('button', { name: 'English', exact: true }),
    ];
    if (process.env.DEV_LOGIN_E2E === 'enabled')
      controls.push(page.getByRole('button', { name: 'دخول كمطوّر' }));
    for (const control of controls) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    expect(
      await page.evaluate(() => ({
        width: document.documentElement.scrollWidth - innerWidth,
        height: document.documentElement.scrollHeight - innerHeight,
      })),
    ).toEqual({ width: 0, height: 0 });
  };
  const viewports = [
    { width: 1024, height: 576 },
    { width: 1280, height: 720 },
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
    { width: 1366, height: 640 },
  ];
  for (const system of systems) {
    await page.goto(loginPath(system));
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await fits();
      await page.getByRole('tab', { name: 'الدخول بدعوة' }).click();
      await expect(page.getByRole('heading', { name: 'انضم إلى فريق العمل' })).toBeVisible();
      await fits();
      await page.getByRole('tab', { name: 'الدخول كمسؤول' }).click();
    }
  }
  await page.setViewportSize(viewports[0]);
  for (const path of ['/login', '/join']) {
    await page.goto(path);
    await fits();
  }
});
