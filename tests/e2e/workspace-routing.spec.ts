import { expect, test } from '@playwright/test';
import { database } from '../../apps/api/src/database';
import { provisionSpecialist } from './specialist-fixture';

for (const system of ['PharmaOS', 'VetOS', 'LabOS'] as const) {
  test(
    system + ' separates operational entry and organization management',
    async ({ page, baseURL }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await provisionSpecialist(page.context(), baseURL!, system);
      const {
        workspaces: [org],
      } = await (await page.request.get('/api/auth/me')).json();
      const target = system === 'VetOS' ? '/vet' : '/systems/' + system;
      for (const path of ['/workspace', '/join', '/owner']) {
        await page.goto(path);
        await expect(page).toHaveURL(baseURL + target);
        if (system === 'LabOS') {
          await expect(page.getByRole('heading', { name: 'اختر اختصاص المختبر' })).toBeVisible();
          await page.getByRole('link', { name: 'التحاليل المرضية' }).click();
        }
        await expect(page.locator('.special-shell')).toBeVisible();
        await expect(page.locator('.app-shell')).toHaveCount(0);
      }
      if (system === 'PharmaOS') {
        await page.goto('/systems/PharmaOS?view=sales');
        await expect(page.getByRole('heading', { name: 'الفاتورة الحالية' })).toBeVisible();
      }
      await page.goto(
        target + (system === 'LabOS' ? '?specialty=pathology&view=settings' : '?view=settings'),
      );
      if (system !== 'VetOS') {
        await page
          .getByRole('tab', { name: system === 'LabOS' ? 'الفريق والصلاحيات' : 'الفريق والدعوات' })
          .click();
      }
      const management = page.getByRole('link', {
        name: system === 'LabOS' ? 'إدارة الفريق والدعوات' : 'إدارة المؤسسة',
        exact: true,
      });
      await expect(management).toHaveAttribute('href', '/workspace?manage=1&org=' + org.id);
      await management.click();
      const back = page.locator('.date-branch a');
      await expect(back).toHaveText('فتح ' + system);
      await expect(page.locator('a[href="/clinic"]')).toHaveCount(0);
      await expect(back).toHaveAttribute('href', target + '?branch=' + org.branches[0].id);
      await back.click();
      if (system === 'LabOS') await page.getByRole('link', { name: 'التحاليل المرضية' }).click();
      await expect(page.locator('.special-shell')).toBeVisible();
      expect(new URL(page.url()).searchParams.get('branch')).toBe(org.branches[0].id);
    },
  );
}

test('LabOS only offers allowed specialties and opens a single one directly', async ({
  page,
  baseURL,
}) => {
  const { username } = await provisionSpecialist(page.context(), baseURL!, 'LabOS');
  const db = database();
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { username } });
    await db.membership.updateMany({
      where: { userId },
      data: { labScopes: ['radiology', 'optics'] },
    });
    await page.goto('/workspace');
    await expect(page.getByRole('link', { name: 'الأشعة والسونار' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'التحاليل المرضية' })).toHaveCount(0);
    await db.membership.updateMany({ where: { userId }, data: { labScopes: ['radiology'] } });
    for (const path of ['/workspace', '/login/labos']) {
      await page.goto(path);
      await expect(page).toHaveURL(baseURL + '/systems/LabOS?specialty=radiology');
      await expect(page.locator('.special-shell')).toBeVisible();
    }
    await page.goto('/systems/LabOS?specialty=pathology');
    await expect(page.getByRole('heading', { name: 'الاختيار غير متاح لحسابك' })).toBeVisible();
  } finally {
    await db.$disconnect();
  }
});

test('a pharmacy session can resume or reach another system’s login without granting access', async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  await page.goto('/login');
  await expect(page).toHaveURL(baseURL + '/systems/PharmaOS');
  await expect(page.locator('.special-shell[data-system="PharmaOS"]')).toBeVisible();
  await page.goto('/systems/ClinicOS');
  await expect(page.getByRole('heading', { name: 'الاختيار غير متاح لحسابك' })).toBeVisible();
  await page.getByRole('link', { name: 'تسجيل الدخول بحساب آخر' }).click();
  await expect(page).toHaveURL(baseURL + '/login/clinicos');
  await expect(page.locator('input[name=username]')).toBeVisible();
  await page.goto('/');
  await page.getByRole('link', { name: 'اختيار نظام VetOS', exact: true }).click();
  await expect(page.locator('input[name=username]')).toBeVisible();
  await page.goto('/login/pharmaos');
  await expect(page).toHaveURL(baseURL + '/systems/PharmaOS');
});
