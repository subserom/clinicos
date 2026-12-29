import { expect, type Page } from '@playwright/test';
export async function setTheme(page: Page, theme: string) {
  if (theme === 'system') {
    // Exercise migration of an existing saved preference; the compact UI has two toggles.
    await page.evaluate(() => {
      localStorage.setItem('clinicos-theme', 'system');
      window.dispatchEvent(new Event('clinicos-theme-change'));
    });
    return;
  }
  const control = page.locator('.theme-control.appearance-toggles'),
    dark = control.getByRole('button', { name: 'الوضع الداكن', exact: true }),
    glass = control.getByRole('button', { name: 'التأثير الزجاجي', exact: true });
  await expect(dark).toBeEnabled();
  await expect(glass).toBeEnabled();
  const wantsDark = theme === 'dark' || theme === 'glass-dark',
    wantsGlass = theme === 'glass' || theme === 'glass-dark';
  if (((await dark.getAttribute('aria-pressed')) === 'true') !== wantsDark) await dark.click();
  await expect(dark).toHaveAttribute('aria-pressed', String(wantsDark));
  if (((await glass.getAttribute('aria-pressed')) === 'true') !== wantsGlass) await glass.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}
