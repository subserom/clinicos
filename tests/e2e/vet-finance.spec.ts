import { expect, test } from '@playwright/test';
import { provisionSystemEntity } from './specialist-fixture';

test('issues a veterinary invoice records a payment and exports the report', async ({
  baseURL,
  context,
  page,
}, info) => {
  test.setTimeout(100000);
  await provisionSystemEntity(context, baseURL!, 'VetOS');
  const {
    workspaces: [
      {
        id: org,
        branches: [{ id: branch }],
      },
    ],
  } = await (await page.request.get('/api/auth/me')).json();
  const base = '/api/vet/' + org + '/branches/' + branch;
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  const owner = await page.request.post(base + '/records/owners', {
    headers,
    data: {
      requestKey: crypto.randomUUID(),
      data: { fullName: 'مالك حسابات اصطناعي', phone: '07700001818' },
    },
  });
  expect(owner.status()).toBe(201);
  await page.goto('/vet?view=accounts');
  await page.getByRole('button', { name: 'الصندوق', exact: true }).click();
  await page.getByRole('button', { name: 'فتح الصندوق', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('رصيد الافتتاح').fill('5000');
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'الفواتير', exact: true }).click();
  await page.getByRole('button', { name: 'فاتورة جديدة', exact: true }).click();
  await dialog.getByRole('searchbox').fill('مالك حسابات اصطناعي');
  await dialog.getByRole('button', { name: /مالك حسابات اصطناعي/ }).click();
  await dialog.getByLabel('الوصف', { exact: true }).fill('كشف اصطناعي');
  await dialog.getByLabel('سعر الوحدة', { exact: true }).fill('25000');
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await dialog.getByRole('button', { name: 'إصدار الفاتورة', exact: true }).click();
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await dialog.getByRole('button', { name: 'تسديد', exact: true }).click();
  await dialog.getByLabel('المبلغ', { exact: true }).fill('10000');
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'الدفع والاسترداد' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'طباعة A4' })).toBeVisible();
  await dialog.screenshot({ path: info.outputPath('vet-invoice.png'), animations: 'disabled' });
  await page.goto('/vet?view=reports');
  await expect(page.getByRole('cell', { name: 'المقبوض', exact: true })).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'تنزيل CSV' }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/^VetOS-.*\.csv$/);
  await page.screenshot({
    path: info.outputPath('vet-reports.png'),
    fullPage: true,
    animations: 'disabled',
  });
});
