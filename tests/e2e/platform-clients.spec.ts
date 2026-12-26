import { expectAlignedControls } from './control-alignment';
import { setTheme } from './theme-helper';
import 'dotenv/config';
import { test, expect } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { database } from '../../apps/api/src/database';
import { hashPassword, digest, token } from '../../apps/api/src/security';
let db: ReturnType<typeof database>, adminId: string;
const pass = randomBytes(6).toString('hex');
test.beforeAll(async () => {
  if (
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.match(/_(test|demo)$/)
  )
    throw Error('Synthetic database required');
  db = database();
  const admin = await db.user.create({
    data: {
      name: 'Synthetic owner UI',
      username: 'owner-ui-' + randomUUID(),
      passwordHash: await hashPassword(pass),
      platformAdmin: true,
    },
  });
  adminId = admin.id;
});
test.afterAll(async () => {
  await db.session.deleteMany({ where: { userId: adminId } });
  await db.user.delete({ where: { id: adminId } });
  await db.$disconnect();
});
test('owner provisions a LabOS client, records partial payment, renews a suspended entity and reviews immutable activity', async ({
  page,
  baseURL,
}, info) => {
  const raw = token();
  await db.session.create({
    data: { userId: adminId, tokenHash: digest(raw), expiresAt: new Date(Date.now() + 600000) },
  });
  await page
    .context()
    .addCookies([
      { name: 'clinicos_session', value: raw, url: baseURL!, httpOnly: true, sameSite: 'Lax' },
    ]);
  await page.goto('/owner');
  await expect(page.getByRole('heading', { name: 'نظرة عامة', exact: true })).toBeVisible();
  const navigate = async (name: string) => {
    const menu = page.getByRole('button', { name: 'فتح قائمة المنصّة' });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
    if (await menu.isVisible()) await expect(menu).toHaveAttribute('aria-expanded', 'false');
  };
  const account = page.locator('.workspace-sidebar-account > summary');
  await expect(account).toHaveText('Synthetic owner UI');
  const accountDrawer = page.locator('.workspace-drawer-toggle');
  if (await accountDrawer.isVisible()) await accountDrawer.click();
  await account.click();
  await page.getByRole('button', { name: 'إعدادات الحساب', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'الجلسات المفتوحة', exact: true })).toBeVisible();
  await navigate('نظرة عامة');
  await page.getByRole('button', { name: 'إضافة جهة', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('النظام', { exact: true }).selectOption('LabOS');
  const entityName = 'Synthetic UI ' + randomUUID().slice(0, 8),
    username = 'lab-ui-' + randomUUID();
  await dialog.getByLabel('اسم الجهة', { exact: true }).fill(entityName);
  await dialog.getByLabel('المحافظة', { exact: true }).fill('ذي قار');
  await dialog.getByLabel('رقم التواصل', { exact: true }).fill('000000');
  await dialog.getByLabel('اسم المسؤول الأول', { exact: true }).fill('Synthetic manager');
  await dialog.getByLabel('اسم مستخدم المسؤول الأول', { exact: true }).fill(username);
  await dialog.getByLabel('كلمة مرور — اتركها فارغة لتوليد مؤقتة', { exact: true }).fill(pass);
  await dialog.getByLabel('التحاليل المرضية', { exact: true }).check();
  await dialog.getByLabel('السعر النهائي لهذه الفترة — د.ع', { exact: true }).fill('100000');
  await dialog.getByLabel('المدفوع الآن — د.ع', { exact: true }).fill('30000');
  await expect(dialog.getByLabel('ملخص الاشتراك')).toContainText('المتبقي');
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await navigate('الجهات المشتركة');
  await expectAlignedControls(page.locator('.filters').locator('input, select, button'), 4);
  await page.getByLabel('البحث باسم الجهة أو الهاتف').fill(entityName);
  await expect(page.getByRole('heading', { name: entityName, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'إيقاف الوصول', exact: true }).click();
  await expect(page.getByRole('button', { name: 'تفعيل الوصول', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'إدارة / تجديد الاشتراك', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'تفعيل الوصول', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'تسجيل دفعة', exact: true }).first().click();
  await page.getByRole('dialog').getByLabel('المبلغ — د.ع', { exact: true }).fill('20000');
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await setTheme(page, 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await navigate('سجل النشاط');
  await page.getByLabel('البحث بسجل النشاط').fill(entityName);
  await expect(page.getByRole('cell', { name: 'تسجيل دفعة', exact: true }).first()).toBeVisible();
  await page.getByRole('cell', { name: 'تسجيل دفعة', exact: true }).first().click();
  await expect(page.getByText('للقراءة فقط', { exact: true })).toBeVisible();
  for (const theme of ['dark', 'light', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    await page.screenshot({ path: info.outputPath('owner-' + theme + '.png'), fullPage: true });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await navigate('الإعدادات');
  await page.getByRole('tab', { name: 'حسابي والأمان', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'الجلسات المفتوحة', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'تسجيل الخروج من الأجهزة الأخرى', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'تغيير كلمة المرور', exact: true })).toBeVisible();
});
