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
