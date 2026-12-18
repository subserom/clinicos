import { expect, test, type Locator } from '@playwright/test';
import { generalTemplateId } from '../../packages/contracts/src/medical-forms';
import { provisionTestClient } from './client-fixture';
import { setTheme } from './theme-helper';

async function expectGap(first: Locator, second: Locator) {
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  await expect
    .poll(async () => {
      const [a, b] = await Promise.all([first.boundingBox(), second.boundingBox()]);
      if (!a || !b) return 0;
      return Math.max(
        b.x - (a.x + a.width),
        a.x - (b.x + b.width),
        b.y - (a.y + a.height),
        a.y - (b.y + b.height),
      );
    })
    .toBeGreaterThanOrEqual(8);
}

test('clinic settings keep gaps between controls in every theme', async ({ page, baseURL }) => {
  test.setTimeout(90000);
  await provisionTestClient(page.context(), baseURL!, {
    name: 'مالك عيادة تجريبية',
    username: 'settings-spacing-' + crypto.randomUUID(),
    password: 'testpass',
    organizationName: 'عيادة اختبار المسافات',
    branchName: 'فرع اختبار المسافات',
  });
  await page.goto('/clinic');
  const drawer = page.locator('.workspace-drawer-toggle');
  if (await drawer.isVisible()) await drawer.click();
  await page
    .locator('.workspace-sidebar')
    .getByRole('button', {
      name: 'إعدادات العيادة',
      exact: true,
    })
    .click();

  const picker = page.getByLabel('إدارة القالب', { exact: true });
  await picker.selectOption(generalTemplateId);
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    await page.getByRole('tab', { name: 'العيادة والدوام', exact: true }).click();
    await expectGap(
      page.getByLabel('اسم الحقل الجديد', { exact: true }),
      page.getByRole('button', { name: 'إضافة حقل', exact: true }),
    );
    await expectGap(
      page.getByRole('button', { name: 'حفظ قالب مفضل وتفعيله لي', exact: true }),
      page.getByRole('button', { name: 'اعتماد القالب للعيادة', exact: true }),
    );

    await page.getByRole('tab', { name: 'الفريق والدعوات', exact: true }).click();
    await expectGap(
      page.getByRole('group', { name: 'العيادات المسموحة للسكرتير', exact: true }),
      page.getByRole('button', { name: 'إنشاء دعوة سكرتير', exact: true }),
    );
    await expectGap(
      page.getByRole('button', { name: 'تحديث الروابط', exact: true }),
      page.getByText('لا توجد جهات مرتبطة بهذا الموقع.', { exact: true }),
    );

    await page.getByRole('tab', { name: 'الإشعارات', exact: true }).click();
    await expectGap(
      page.getByRole('button', { name: 'حفظ إعدادات الإشعارات', exact: true }),
      page.getByRole('button', { name: 'عرض الإشعارات', exact: true }),
    );
  }
});
