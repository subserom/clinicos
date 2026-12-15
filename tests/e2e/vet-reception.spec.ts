import { expect, test } from '@playwright/test';
import { provisionSystemEntity } from './specialist-fixture';

test('books two animals and serves a private waiting screen', async ({
  baseURL,
  page,
  context,
}, info) => {
  test.setTimeout(90000);
  await provisionSystemEntity(context, baseURL!, 'VetOS');
  await page.goto('/vet?view=queue');
  const booking = page.getByRole('heading', { name: 'حجز موعد بيطري' }).locator('..');
  await booking.getByRole('button', { name: 'مالك جديد' }).click();
  await booking.getByLabel('اسم المالك', { exact: true }).fill('مالك اختبار الحجز');
  await booking.getByLabel('رقم الهاتف', { exact: true }).fill('07700002345');
  await booking.getByLabel('اسم الحيوان', { exact: true }).fill('قطة الدور الأولى');
  await booking.getByRole('button', { name: 'إضافة حيوان للحجز' }).click();
  await booking.getByLabel('اسم الحيوان', { exact: true }).last().fill('قطة الدور الثانية');
  await booking.getByRole('button', { name: 'حفظ الحجز', exact: true }).click();
  await expect(booking.getByRole('status')).toHaveText('حُفظ الحجز.');
  const row = page.getByRole('row').filter({ hasText: 'قطة الدور الأولى' });
  await expect(row.getByText('محجوز', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'اضغط للتحدث', exact: true }).waitFor();
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'تأكيد الإجراء' });
  await row.getByRole('button', { name: 'تسجيل الحضور', exact: true }).click();
  await confirm.click();
  await row.getByRole('button', { name: 'نداء', exact: true }).click();
  await confirm.click();
  await expect(row.getByText('تم النداء', { exact: true })).toBeVisible();
  const [waiting] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: 'شاشة الانتظار' }).click(),
  ]);
  await expect(waiting.getByRole('heading', { name: 'الأرقام التي تم نداؤها' })).toBeVisible();
  await expect(waiting.locator('.vet-waiting-numbers li')).toHaveCount(1);
  await expect(waiting.getByText('مالك اختبار الحجز')).toHaveCount(0);
  await waiting.close();
  await row.getByRole('button', { name: 'معاينة تذكرة الحجز' }).click();
  const ticket = page.getByRole('dialog');
  await expect(ticket.getByRole('img', { name: 'رمز QR للحجز' })).toBeVisible();
  await ticket.getByRole('link', { name: 'رمز QR للحجز' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'قطة الدور الأولى' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'قطة الدور الثانية' })).toHaveCount(0);
  await page.getByRole('button', { name: 'عرض جميع الحجوزات' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'قطة الدور الثانية' })).toBeVisible();
  await page.screenshot({
    path: info.outputPath('vet-reception.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('link', { name: 'قطة الدور الأولى', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'قطة الدور الأولى', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'الحجوزات السابقة والقادمة' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'قطة الدور الثانية' })).toHaveCount(0);
  await expect(page.getByRole('row').filter({ hasText: 'قطة الدور الأولى' })).toBeVisible();
});
