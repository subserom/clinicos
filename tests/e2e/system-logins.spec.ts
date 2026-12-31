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
          { width: 320, height: 568 },
          { width: 667, height: 375 },
        ];
  const controls = page.getByRole('link', { name: /^اختيار نظام / });
  const bar = page.locator('.theme-control.appearance-toggles');
  await page.goto('/');
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    await page.evaluate(() => document.fonts.ready);
    await expect(controls).toHaveCount(systems.length);
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await expect(bar).toBeInViewport();
      const fits = await controls.evaluateAll((links) => {
        const inside = (box: DOMRect) =>
          box.width > 0 &&
          box.height > 0 &&
          box.left >= 0 &&
          box.right <= innerWidth &&
          box.top >= 0 &&
          box.bottom <= innerHeight;
        return links.every((link) => {
          const planet = link.getBoundingClientRect();
          const labels = link.querySelectorAll('strong, bdi');
          return (
            inside(planet) &&
            labels.length === 2 &&
            Array.from(labels).every((node) => {
              const label = node.getBoundingClientRect();
              return (
                inside(label) &&
                Math.abs(planet.left + planet.width / 2 - label.left - label.width / 2) < 1
              );
            })
          );
        });
      });
      expect(fits, 'Planet bounds and labels at ' + viewport.width).toBe(true);
      const heights = await page
        .locator('header a, header button')
        .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));
      expect(new Set(heights).size).toBe(1);
      expect(
        await page.evaluate(() => ({
          width: document.documentElement.scrollWidth - innerWidth,
          height: document.documentElement.scrollHeight - innerHeight,
        })),
      ).toEqual({ width: 0, height: 0 });
    }
  }
  await setTheme(page, 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('link', { name: 'اختيار نظام ' + systems[0], exact: true }).click();
  await expect(page).toHaveURL(new RegExp(loginPath(systems[0]) + '$'));
  await expect(page.locator('.global-theme')).toHaveCSS('background-color', 'rgb(16, 30, 42)');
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

test('planet links remain fixed during parallax and support keyboard, image mode and reduced motion', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'الوضع الداكن' })).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  const links = page.locator('nav a[data-system]');
  await expect(links).toHaveCount(systems.length);
  const positions = () =>
    links.evaluateAll((nodes) =>
      nodes.map((node) => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return [x, y, width, height];
      }),
    );
  const initial = await positions();
  const logo = page.locator('main .os-icon');
  const center = () => logo.evaluate((node) => node.getBoundingClientRect().left);
  const before = await center();
  const clinic = page.getByRole('link', { name: 'اختيار نظام ClinicOS', exact: true });
  await clinic.hover();
  await expect(clinic).toHaveAttribute('data-active', 'true');
  await expect(page.locator('nav [data-lit="true"]')).toHaveCount(1);
  await expect.poll(center).toBeGreaterThan(before + 1);
  expect(await positions()).toEqual(initial);
  await page.getByRole('button', { name: 'عرض الصور' }).click();
  await expect(links.locator('img')).toHaveCount(systems.length);
  await expect
    .poll(() =>
      links
        .locator('img')
        .evaluateAll((nodes) => nodes.every((node) => (node as HTMLImageElement).naturalWidth > 0)),
    )
    .toBe(true);
  await page.getByRole('button', { name: 'عرض الكواكب' }).click();
  await expect(links.locator('img')).toHaveCount(0);
  await links.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(clinic).toBeFocused();
  await expect(clinic).toHaveAttribute('data-active', 'true');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect
    .poll(() => page.locator('nav').evaluate((e) => e.getAnimations({ subtree: true }).length))
    .toBe(0);
  await expect.poll(center).toBeCloseTo(before, 0);
  await links.last().hover();
  expect(await positions()).toEqual(initial);
  expect(await center()).toBeCloseTo(before, 0);
  expect(errors).toEqual([]);
});

test('slow frames pause background effects without disabling the active planet', async ({
  page,
}) => {
  // Simulate missed frames without depending on the speed of the CI host.
  await page.addInitScript(() => {
    const schedule = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => schedule((time) => callback(time * 6));
  });
  await page.goto('/');
  const chooser = page.locator('[data-effects="light"]');
  await expect(chooser).toBeVisible();
  const clinic = chooser.getByRole('link', { name: 'اختيار نظام ClinicOS', exact: true });
  const running = () =>
    clinic.evaluate(
      (node) =>
        node
          .getAnimations({ subtree: true })
          .filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity)
          .length,
    );
  await expect.poll(running).toBe(0);
  await clinic.focus();
  await expect.poll(running).toBeGreaterThan(0);
  await expect(chooser.locator('[data-lit="true"]')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/login\/clinicos$/);
});

test('planet launch animates once and respects reduced motion on the next selection', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'الوضع الداكن' })).toBeEnabled();
  await page.evaluate(() => {
    document.addEventListener('animationstart', ({ pseudoElement }) => {
      if (pseudoElement === '::view-transition-group(login-planet)')
        document.documentElement.dataset.planetAnimated = 'true';
    });
  });
  await page.getByRole('link', { name: 'اختيار نظام PharmaOS', exact: true }).click();
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-planet-animated', 'true');
  await expect(page.locator('main section header')).toHaveText('PharmaOS');
  await expect(root).not.toHaveAttribute('data-planet-navigation');
  const planet = await page.locator('[data-login-planet="PharmaOS"]').boundingBox();
  const panel = await page.locator('main section:has(form)').boundingBox();
  if ((page.viewportSize()?.width ?? 0) > 760) expect(planet!.x).toBeLessThan(panel!.x);
  else expect(planet!.y).toBeLessThan(panel!.y);

  await page.goBack();
  await expect(page.getByRole('navigation', { name: 'الأنظمة' })).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await root.evaluate((el) => delete el.dataset.planetAnimated);
  await page.getByRole('link', { name: 'اختيار نظام VetOS', exact: true }).press('Enter');
  await expect(page.locator('main section header')).toHaveText('VetOS');
  await expect(page.locator('input[name=username]')).toBeEnabled();
  await expect(root).not.toHaveAttribute('data-planet-animated');
  await page.setViewportSize({ width: 320, height: 568 });
  const theme = await page.locator('.appearance-toggles').boundingBox();
  const language = await page.getByRole('button', { name: 'English' }).boundingBox();
  expect(language!.x + language!.width).toBeLessThan(theme!.x);
});
