import { expect, test } from '@playwright/test';
import { provisionSystemEntity } from './specialist-fixture';

test('schedules a veterinary operation from its animal file', async ({
  baseURL,
  context,
  page,
}, info) => {
  test.setTimeout(80000);
  await provisionSystemEntity(context, baseURL!, 'VetOS');
  const {
    workspaces: [
      {
        id: organization,
        branches: [{ id: branch }],
      },
    ],
  } = await (await page.request.get('/api/auth/me')).json();
  const animal = await page.request.post(
    '/api/vet/' + organization + '/branches/' + branch + '/records/animals',
    {
      headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
      data: {
        requestKey: crypto.randomUUID(),
        owner: { fullName: 'مالك الجراحة التجريبي', phone: '07700001113' },
        animal: { animalName: 'قطة الجراحة التجريبية', species: 'cat' },
      },
    },
  );
  expect(animal.status()).toBe(201);
  await page.goto('/vet?view=surgeries&animalId=' + (await animal.json()).id);
  await page.getByRole('button', { name: 'اقتراح عملية' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('الإجراء الجراحي').fill('عملية اصطناعية');
  await dialog.getByLabel('الغرفة').fill('غرفة التجربة');
  await dialog
    .getByLabel('موعد البدء')
    .fill(new Date(Date.now() + 7200000).toISOString().slice(0, 16));
  await dialog.getByLabel('المدة بالدقائق').fill('60');
  await dialog.getByLabel('التكلفة التقديرية (د.ع)').fill('50000');
  await dialog.getByLabel('السبب', { exact: true }).fill('سبب اصطناعي');
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'فتح السجل' }).click();
  await dialog.getByRole('button', { name: 'تحديث الحالة' }).click();
  await dialog.getByRole('combobox', { name: 'الحالة', exact: true }).selectOption('scheduled');
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(dialog.getByText(/مجدولة/).first()).toBeVisible();
  await dialog.getByRole('button', { name: 'إغلاق' }).click();
  await page.screenshot({
    path: info.outputPath('vet-surgery.png'),
    fullPage: true,
    animations: 'disabled',
  });
});
