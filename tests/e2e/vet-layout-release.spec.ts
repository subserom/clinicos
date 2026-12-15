import { expect, test } from '@playwright/test';
import { provisionSystemEntity } from './specialist-fixture';
import { setTheme } from './theme-helper';

test('VetOS release views fit the clinic display and share the four themes', async ({
  page,
  context,
  baseURL,
}, info) => {
  test.skip(info.project.name !== 'desktop');
  test.setTimeout(150000);
  await provisionSystemEntity(context, baseURL!, 'VetOS');
  const {
    workspaces: [
      {
        id: org,
        branches: [{ id: branch }],
      },
    ],
  } = await (await page.request.get('/api/auth/me')).json();
  const base = '/api/vet/' + org + '/branches/' + branch;
  const { settings } = await (await page.request.get(base)).json();
  expect(
    (
      await page.request.patch(base + '/settings', {
        headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
        data: { ...settings, farmsEnabled: true },
      })
    ).ok(),
  ).toBeTruthy();
  const sizes = [
    { width: 1366, height: 768 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
  ];
  for (const view of [
    'queue',
    'work',
    'vaccines',
    'stock',
    'surgeries',
    'farms',
    'accounts',
    'reports',
  ]) {
    await page.goto('/vet?view=' + view);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    for (const size of sizes) {
      await page.setViewportSize(size);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
          message: view + '@' + size.width,
        })
        .toBeLessThanOrEqual(size.width);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      1440,
    );
  }
  const latest = (await (await page.request.get(base)).json()).settings;
  expect(
    (
      await page.request.patch(base + '/settings', {
        headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
        data: { ...latest, locale: 'en' },
      })
    ).ok(),
  ).toBeTruthy();
  await page.goto('/vet?view=accounts');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible();
});
