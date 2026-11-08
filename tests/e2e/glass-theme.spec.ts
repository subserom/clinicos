import { test, expect } from '@playwright/test';
for (const theme of ['glass', 'glass-dark']) {
  test(`${theme} persists across all system logins independently of device appearance`, async ({
    page,
  }, info) => {
    await page.goto('/');
    const name = theme === 'glass' ? 'المظهر الزجاجي' : 'المظهر الزجاجي الداكن';
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.getByLabel('المظهر', { exact: true })).toHaveValue(theme);
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(await page.evaluate(() => localStorage.getItem('clinicos-theme'))).toBe(theme);
    await page.emulateMedia({ colorScheme: theme === 'glass' ? 'dark' : 'light' });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
      theme === 'glass' ? 'light' : 'dark',
    );
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toContain(
      'radial-gradient',
    );
    const card = page.getByRole('article', { name: 'ClinicOS', exact: true });
    expect(await card.evaluate((e) => getComputedStyle(e).boxShadow)).not.toBe('none');
    expect(
      await card
        .locator('div')
        .first()
        .evaluate((e) => getComputedStyle(e).boxShadow),
    ).not.toBe('none');
    const button = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(button!.y).toBeLessThan(62);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(220);
    await page.screenshot({ path: info.outputPath(theme + '-home.png'), fullPage: true });
    for (const system of ['ClinicOS', 'ClinicOS+', 'PharmaOS', 'LabOS']) {
      await page.getByRole('link', { name: 'اختيار نظام ' + system, exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.getByRole('heading', { name: system, exact: true })).toBeVisible();
      if (system === 'PharmaOS')
        await page.screenshot({ path: info.outputPath(theme + '-login.png'), fullPage: true });
      await page.getByRole('link', { name: 'العودة لاختيار النظام', exact: true }).click();
    }
    for (const plain of ['light', 'dark']) {
      await page.getByLabel('المظهر', { exact: true }).selectOption(plain);
      await expect(page.locator('html')).toHaveAttribute('data-theme', plain);
    }
    await page.getByLabel('المظهر', { exact: true }).selectOption('system');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByLabel('المظهر', { exact: true }).selectOption(theme);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const width of [768, 320]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
        false,
      );
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await card.hover();
    expect(await card.evaluate((e) => getComputedStyle(e).transform)).toBe('none');
  });
}
