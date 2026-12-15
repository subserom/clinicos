import { expect, test } from '@playwright/test';
import { addDays, baghdadDay } from '../../packages/config/src/clinic-time';
import { provisionSystemEntity } from './specialist-fixture';

test('receives a lot and dispenses veterinary stock from the inventory view', async ({ baseURL, context, page }, info) => {
  test.setTimeout(90000);
  await provisionSystemEntity(context, baseURL!, 'VetOS');
  await page.goto('/vet?view=stock');
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'إضافة منتج' }).click();
  await dialog.getByLabel('رمز المنتج').fill('VET-100');
  await dialog.getByLabel('اسم المنتج').fill('منتج اصطناعي للمخزون');
  await dialog.getByLabel('وحدة المخزون').fill('mL');
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const product = page.getByRole('row').filter({ hasText: 'منتج اصطناعي للمخزون' });
  await product.getByRole('button', { name: 'استلام', exact: true }).click();
  await dialog.getByLabel('التشغيلة', { exact: true }).fill('LOT-SYN');
  await dialog.getByLabel('الكمية', { exact: true }).fill('10.5');
  await dialog.getByLabel('تاريخ الصلاحية').fill(addDays(baghdadDay(), 40));
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(product.getByText('10.5 mL', { exact: true })).toBeVisible();
  await product.getByRole('button', { name: 'صرف', exact: true }).click();
  await dialog.getByLabel('الكمية', { exact: true }).fill('1');
  await dialog.getByLabel('السبب', { exact: true }).fill('صرف اصطناعي للاختبار');
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(product.getByText('9.5 mL', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('vet-stock.png'), fullPage: true, animations: 'disabled' });
});
