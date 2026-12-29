import { expect, test } from '@playwright/test';
import { provisionSpecialist } from './specialist-fixture';
import { expectAlignedControls } from './control-alignment';

test('PharmaOS aligns the search, scanner, customer and add controls', async ({
  page,
  baseURL,
}) => {
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  await page.goto('/systems/PharmaOS?view=sales');
  await expect(page.locator('.pharmacy-search-row')).toBeVisible();
  await expectAlignedControls(
    page.locator('.pharmacy-search-row > :is(.special-search, button)'),
    2,
  );
  await expectAlignedControls(page.locator('.pharmacy-customer-line :is(select, button)'), 2);
});

test('LabOS aligns the request filters with the registration action', async ({ page, baseURL }) => {
  await provisionSpecialist(page.context(), baseURL!, 'LabOS');
  await page.goto('/systems/LabOS?specialty=pathology&view=requests');
  const toolbar = page
    .locator('.special-toolbar')
    .filter({ has: page.getByRole('button', { name: 'تسجيل طلب جديد' }) });
  await expect(toolbar).toBeVisible();
  await expectAlignedControls(toolbar.locator('.special-search, select, button'), 3);
});

test('Desktop stock entry keeps the scanner aligned and the close button visible', async ({
  page,
  baseURL,
}) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1150, 'Desktop workspace');
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  await page.goto('/systems/PharmaOS?view=inventory');
  await page.getByRole('button', { name: 'إضافة للمخزون' }).click();
  const dialog = page.getByRole('dialog', { name: 'إضافة للمخزون' });
  await expect(dialog).toBeVisible();
  for (const width of [1150, 1366, 1920]) {
    await page.setViewportSize({ width, height: 720 });
    await expectAlignedControls(dialog.locator('.pharmacy-intake-search :is(input, button)'), 2);
    await expectAlignedControls(
      dialog.locator('.ui-form > button.ui-button, input[name="paid"]'),
      2,
    );
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await dialog.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(dialog.getByRole('button', { name: 'إغلاق', exact: true })).toBeInViewport();
  }
  await dialog.getByRole('button', { name: 'إغلاق', exact: true }).click();
  await expect(dialog).toHaveCount(0);
});
