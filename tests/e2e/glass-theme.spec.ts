import { test, expect } from '@playwright/test';
test('glass is an explicit persisted appearance across every system login and device preference changes', async ({
  page,
}, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'المظهر الزجاجي', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'glass');
  await expect(page.getByLabel('المظهر', { exact: true })).toHaveValue('glass');
  await expect(page.getByRole('button', { name: 'المظهر الزجاجي', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await page.evaluate(() => localStorage.getItem('clinicos-theme'))).toBe('glass');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'glass');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toContain(
    'radial-gradient',
  );
  const button = await page
    .getByRole('button', { name: 'المظهر الزجاجي', exact: true })
    .boundingBox();
  expect(button!.x).toBeLessThan(page.viewportSize()!.width / 2);
  expect(button!.y).toBeLessThan(62);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  await page.screenshot({ path: info.outputPath('glass-home.png'), fullPage: true });
  for (const system of ['ClinicOS', 'ClinicOS+', 'PharmaOS', 'LabOS']) {
    await page.getByRole('link', { name: 'اختيار نظام ' + system, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'glass');
    await expect(page.getByRole('heading', { name: system, exact: true })).toBeVisible();
    if (system === 'PharmaOS')
      await page.screenshot({ path: info.outputPath('glass-login.png'), fullPage: true });
    await page.getByRole('link', { name: 'العودة لاختيار النظام', exact: true }).click();
  }
  for (const theme of ['light', 'dark']) {
    await page.getByLabel('المظهر', { exact: true }).selectOption(theme);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  }
  await page.getByLabel('المظهر', { exact: true }).selectOption('system');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByLabel('المظهر', { exact: true }).selectOption('glass');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'glass');
  for (const width of [768, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
  }
});
