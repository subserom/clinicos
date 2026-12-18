import { expect, test } from '@playwright/test';
import { provisionSystemEntity } from './specialist-fixture';
import { setTheme } from './theme-helper';

test('configures and previews branch visit templates in both languages', async ({
  baseURL,
  context,
  page,
}, info) => {
  test.setTimeout(100000);
  await provisionSystemEntity(context, baseURL!, 'VetOS');
  await page.goto('/vet?view=settings');
  const panel = page.getByRole('heading', { name: 'قوالب الزيارات البيطرية' }).locator('..');
  await panel.getByRole('checkbox', { name: 'الجلدية' }).check();
  await panel.getByRole('checkbox', { name: 'التناسل والحمل' }).check();
  await panel.getByRole('button', { name: 'إضافة حقل نصي' }).click();
  await panel.getByLabel('اسم الحقل بالعربية').fill('ملاحظات تدريبية');
  await panel.getByLabel('اسم الحقل بالإنجليزية').fill('Training notes');
  await panel.getByRole('button', { name: 'حفظ إعدادات القوالب' }).click();
  await expect(panel.getByRole('status')).toHaveText('حُفظت إعدادات القوالب.');

  await page.reload();
  await expect(panel.getByRole('checkbox', { name: 'الجلدية' })).toBeChecked();
  await expect(panel.getByLabel('اسم الحقل بالعربية')).toHaveValue('ملاحظات تدريبية');
  await panel.getByText('معاينة القالب', { exact: true }).click();
  await expect(panel.getByText('فحص القطط', { exact: true })).toBeVisible();
  const preview = panel.getByRole('combobox', { name: 'نوع الحيوان للمعاينة' });
  await preview.selectOption('cattle');
  await expect(panel.getByText('فحص المجترات', { exact: true })).toBeVisible();
  await panel.locator('summary').filter({ hasText: 'التناسل والحمل' }).click();
  await expect(panel.getByLabel('فحص الحمل والأجنة والعمر التقديري والسونار')).toBeDisabled();

  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      await page.evaluate(() => innerWidth),
    );
  }
  if (info.project.name === 'desktop') {
    for (const viewport of [
      { width: 1366, height: 768 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(viewport);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        viewport.width,
      );
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  }
  await panel.getByText('معاينة القالب', { exact: true }).click();
  await panel.screenshot({
    path: info.outputPath('vet-template-settings.png'),
    animations: 'disabled',
  });

  const clinicSettings = page.getByRole('main').locator('form').first();
  await clinicSettings.getByRole('combobox', { name: 'اللغة', exact: true }).selectOption('en');
  await clinicSettings.getByRole('button', { name: 'حفظ الإعدادات', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  const english = page.getByRole('heading', { name: 'Veterinary visit templates' }).locator('..');
  await english.getByText('Preview template', { exact: true }).click();
  await english.locator('summary').filter({ hasText: 'Dermatology' }).click();
  await expect(english.getByLabel('Comparison photos — Before')).toBeDisabled();
  await expect(english.getByLabel('Field label in English')).toHaveValue('Training notes');
});
