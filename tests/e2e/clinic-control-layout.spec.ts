import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { expectAlignedControls } from './control-alignment';
import { provisionTestClient } from './client-fixture';

test('ClinicOS keeps patient, reception and report controls aligned', async ({ page, baseURL }) => {
  test.setTimeout(90000);
  await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب تجريبي',
    username: 'clinic-controls-' + randomUUID(),
    password: 'testpass',
    organizationName: 'عيادة النخيل التجريبية',
    branchName: 'فرع تجريبي',
  });
  for (const [view, group] of [
    ['patients', '.clinic-filters'],
    ['queue', '.reception-filters'],
    ['reports', '.clinic-report-filters .clinic-filters'],
  ]) {
    await page.goto('/clinic?view=' + view);
    const controls = page.locator(group).first().locator('input, select, button');
    await expect(controls.first()).toBeVisible({ timeout: 15000 });
    await expectAlignedControls(controls);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (view === 'patients') {
      const search = page.getByLabel('بحث بالاسم أو الهاتف أو رقم الملف', { exact: true });
      const finalQuery = 'مراجع تجريبي';
      const latest = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname.endsWith('/patients') && url.searchParams.get('q') === finalQuery;
      });
      await search.fill('مراجع');
      await search.fill(finalQuery);
      expect((await latest).ok()).toBe(true);
      await expect(search).toHaveValue(finalQuery);
      expect(
        await page
          .locator('.clinic-patient-directory')
          .evaluate(
            (table) => table.getBoundingClientRect().width <= table.parentElement!.clientWidth + 1,
          ),
      ).toBe(true);
    }
  }
});
