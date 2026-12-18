import { expect, test } from '@playwright/test';
import { provisionSystemEntity } from './specialist-fixture';
import { baghdadDay } from '../../packages/config/src/clinic-time';

test('creates a farm and records a counted herd movement', async ({
  baseURL,
  context,
  page,
}, info) => {
  test.setTimeout(90000);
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
  const { settings } = await (await page.request.get(base)).json();
  expect(
    (
      await page.request.patch(base + '/settings', {
        headers,
        data: { ...settings, farmsEnabled: true },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.post(base + '/records/owners', {
        headers,
        data: {
          requestKey: crypto.randomUUID(),
          data: { fullName: 'مالك مزرعة اصطناعية', phone: '07700001212' },
        },
      })
    ).status(),
  ).toBe(201);
  await page.goto('/vet?view=farms');
  await page.getByRole('button', { name: 'إضافة مزرعة', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox').fill('مالك مزرعة اصطناعية');
  await dialog.getByRole('button', { name: /مالك مزرعة اصطناعية/ }).click();
  await dialog.getByLabel('رقم المزرعة', { exact: true }).fill('F-01');
  await dialog.getByLabel('الاسم', { exact: true }).fill('مزرعة الاختبار');
  await dialog.getByLabel('المسؤول', { exact: true }).fill('موظف اصطناعي');
  await dialog.getByLabel('العنوان', { exact: true }).fill('عنوان اصطناعي');
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'إضافة قطيع', exact: true }).click();
  await dialog.getByLabel('رمز القطيع').fill('H-01');
  await dialog.getByLabel('الاسم', { exact: true }).fill('قطيع الاختبار');
  await dialog.getByRole('combobox', { name: 'النوع', exact: true }).selectOption('sheep');
  await dialog.getByLabel('الحظيرة', { exact: true }).fill('الحظيرة الاصطناعية');
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'حركة القطيع', exact: true }).click();
  await dialog.getByLabel('التاريخ', { exact: true }).fill(baghdadDay());
  await dialog.getByLabel('العدد', { exact: true }).fill('12');
  await dialog.getByLabel('السبب', { exact: true }).fill('إضافة اصطناعية');
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/عدد القطيع 12/)).toBeVisible();
  await page.screenshot({
    path: info.outputPath('vet-farms.png'),
    fullPage: true,
    animations: 'disabled',
  });
});
