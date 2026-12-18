import { expect, test } from '@playwright/test';
import { addDays, baghdadDay } from '../../packages/config/src/clinic-time';
import { provisionSystemEntity } from './specialist-fixture';

test('records vaccine administration and verifies the printed clinic certificate privately', async ({
  baseURL,
  context,
  page,
}, info) => {
  test.setTimeout(90000);
  await provisionSystemEntity(context, baseURL!, 'VetOS');
  const {
    workspaces: [
      {
        id: organization,
        branches: [{ id: branch }],
      },
    ],
  } = await (await page.request.get('/api/auth/me')).json();
  const root = '/api/vet/' + organization + '/branches/' + branch;
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  const pet = await page.request.post(root + '/records/animals', {
    headers,
    data: {
      requestKey: crypto.randomUUID(),
      owner: { fullName: 'مالك لقاح اصطناعي', phone: '07700006666' },
      animal: { animalName: 'قطة اللقاح الاصطناعية', species: 'cat' },
    },
  });
  expect(pet.status()).toBe(201);
  await page.goto('/vet?view=vaccines&animalId=' + (await pet.json()).id);
  await page.getByRole('button', { name: 'تسجيل لقاح أو وقاية', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('مصدر السجل').selectOption('administered');
  await dialog.getByLabel('المنتج', { exact: true }).fill('لقاح اصطناعي');
  await dialog.getByLabel('رقم التشغيلة').fill('SYN-001');
  await dialog.getByLabel('الكمية', { exact: true }).fill('0.5');
  await dialog.getByLabel('الوحدة', { exact: true }).fill('mL');
  await dialog.getByLabel('طريق الإعطاء').fill('طريق اصطناعي');
  await dialog.getByLabel('الموعد القادم').fill(addDays(baghdadDay(), 30));
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const administered = page.getByRole('row').filter({ hasText: 'معطى في العيادة' });
  await expect(administered.getByText('لقاح اصطناعي', { exact: true })).toBeVisible();
  await administered.getByRole('button', { name: 'شهادة لقاح العيادة' }).click();
  await dialog.getByRole('button', { name: 'شهادة لقاح العيادة' }).click();
  await expect(dialog.getByText('SYN-001', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'English' }).click();
  await expect(
    dialog.getByRole('heading', { name: 'Clinic vaccination certificate' }),
  ).toBeVisible();
  await dialog.screenshot({
    path: info.outputPath('vet-vaccination-certificate.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('link', { name: 'Verify certificate' }).click();
  await expect(page.getByRole('heading', { name: 'التحقق من الشهادة' })).toBeVisible();
  await expect(page.getByText('شهادة سارية', { exact: true })).toBeVisible();
  await expect(page.getByText('مالك لقاح اصطناعي')).toHaveCount(0);
  await expect(page.getByText('قطة اللقاح الاصطناعية')).toHaveCount(0);
});
