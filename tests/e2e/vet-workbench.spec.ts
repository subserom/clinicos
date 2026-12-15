import { expect, test } from '@playwright/test';
import { baghdadDay } from '../../packages/config/src/clinic-time';
import { provisionSystemEntity } from './specialist-fixture';

test('maintains two veterinary drafts and completes one into history', async ({
  baseURL,
  page,
  context,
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
  const booked = await page.request.post(root + '/appointments', {
    headers,
    data: {
      requestKey: crypto.randomUUID(),
      owner: { fullName: 'مالك تجريبي للزيارات', phone: '07700004444' },
      items: ['قط بيطري ألف', 'قط بيطري باء'].map((animalName) => ({
        kind: 'new',
        animal: { animalName, species: 'cat' },
        details: { day: baghdadDay(), time: null, doctorId: null, visitType: 'initial' },
      })),
    },
  });
  expect(booked.status()).toBe(201);
  for (const row of (await booked.json()).rows) {
    const arrived = await page.request.patch(root + '/appointments/' + row.id, {
      headers,
      data: { action: 'arrive', version: 0 },
    });
    expect(arrived.status()).toBe(200);
  }
  await page.goto('/vet?view=work');
  const current = () => page.locator('.workbench-visit:visible');
  const activate = async (name: string) => {
    await page.getByRole('button', { name: new RegExp(name) }).click();
    await expect(current().getByRole('heading', { name: 'الزيارة الحالية — ' + name })).toBeVisible();
  };
  await activate('قط بيطري ألف');
  await current().getByLabel('الشكوى الرئيسة', { exact: true }).fill('ملاحظة اصطناعية ألف');
  await activate('قط بيطري باء');
  await current().getByLabel('الشكوى الرئيسة', { exact: true }).fill('ملاحظة اصطناعية باء');
  await activate('قط بيطري ألف');
  await expect(current().getByLabel('الشكوى الرئيسة', { exact: true })).toHaveValue(
    'ملاحظة اصطناعية ألف',
  );
  await expect(current().getByRole('img', { name: 'تم حفظ الزيارة' })).toBeVisible();
  await page.screenshot({
    path: info.outputPath('vet-workbench.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await current().getByRole('button', { name: 'إكمال الزيارة', exact: true }).click();
  await expect(page.getByText('تم إكمال الزيارة.', { exact: true })).toBeVisible();
  await page.locator('.vet-work-toolbar').getByRole('button', { name: 'سجل الزيارات' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'قط بيطري ألف' }).click();
  await expect(dialog.getByLabel('الشكوى الرئيسة', { exact: true })).toHaveValue(
    'ملاحظة اصطناعية ألف',
  );
  await expect(dialog.getByLabel('الشكوى الرئيسة', { exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'إغلاق' }).click();
  await page.reload();
  await activate('قط بيطري باء');
  await expect(current().getByLabel('الشكوى الرئيسة', { exact: true })).toHaveValue(
    'ملاحظة اصطناعية باء',
  );
});
