import { expect, test } from '@playwright/test';
import { provisionSystemEntity } from './specialist-fixture';
import { setTheme } from './theme-helper';

test('VetOS registers, weighs and attaches photos to an animal across reloads', async ({
  page,
  context,
  baseURL,
}, info) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(12000);
  await provisionSystemEntity(context, baseURL!, 'VetOS');
  await page.goto('/vet?view=animals');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  if (info.project.name === 'desktop') {
    for (const viewport of [
      { width: 1366, height: 768 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(viewport);
      await expect
        .poll(() =>
          page.evaluate(() => {
            const content = document.querySelector('main')!.getBoundingClientRect();
            const sidebar = document.querySelector('.workspace-sidebar')!.getBoundingClientRect();
            return content.right <= sidebar.left;
          }),
        )
        .toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        viewport.width,
      );
    }
  }
  await setTheme(page, 'light');
  await page.getByRole('button', { name: 'إضافة حيوان', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'مالك جديد', exact: true }).click();
  await dialog.getByLabel('اسم المالك', { exact: true }).fill('مالك تجريبي للقطط');
  await dialog.getByLabel('رقم الهاتف', { exact: true }).fill('٠٧٧١٢٣٤٥٦٧٨');
  await dialog.getByLabel('اسم الحيوان', { exact: true }).fill('قطة بيطرية تجريبية');
  await dialog.getByRole('combobox', { name: 'النوع', exact: true }).selectOption('cat');
  await dialog
    .getByRole('combobox', { name: 'السلالة أو الصنف', exact: true })
    .selectOption('persian');
  await page.route('**/records/animals', async (r) => {
    if (r.request().method() === 'POST') await r.abort('failed');
    else await r.continue();
  });
  await dialog.getByRole('button', { name: 'حفظ وفتح الملف', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('تعذّر إتمام العملية');
  await expect(dialog.getByLabel('اسم الحيوان', { exact: true })).toHaveValue('قطة بيطرية تجريبية');
  await page.unroute('**/records/animals');
  await dialog.getByRole('button', { name: 'حفظ وفتح الملف', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'قطة بيطرية تجريبية', exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'القياسات والوزن', exact: true }).click();
  await expect(page.getByText('لم يُسجّل الوزن بعد.', { exact: true })).toBeVisible();
  const weights = page.getByRole('tabpanel');
  for (const [value, unit] of [
    ['1', 'kg'],
    ['1050', 'g'],
  ]) {
    await weights.getByRole('button', { name: 'الوزن +', exact: true }).click();
    const weighing = page.getByRole('dialog');
    await weighing.getByLabel('الوزن', { exact: true }).fill(value);
    await weighing.getByRole('combobox').selectOption(unit);
    await weighing.getByRole('button', { name: 'حفظ', exact: true }).click();
    await expect(weighing).toHaveCount(0);
  }
  await expect(page.getByRole('img', { name: 'منحنى تغير الوزن', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'المرفقات', exact: true }).click();
  await page.getByRole('button', { name: 'رفع أو تغيير الصورة الشخصية', exact: true }).click();
  await page
    .getByRole('dialog')
    .locator('input[type=file]')
    .setInputFiles({
      name: 'synthetic-cat.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2WQAAAAASUVORK5CYII=',
        'base64',
      ),
    });
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(
    page.getByRole('img', { name: 'الصورة الشخصية للحيوان', exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'القياسات والوزن', exact: true }).click();
  await expect(page.getByRole('img', { name: 'منحنى تغير الوزن', exact: true })).toBeVisible();
  await page.screenshot({
    path: info.outputPath('vet-weight-history.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'مالك تجريبي للقطط', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'مالك تجريبي للقطط', exact: true })).toBeVisible();
  await page.screenshot({
    path: info.outputPath('vet-owner-profile.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await page.reload();
  await setTheme(page, 'dark');
  await page.getByRole('tab', { name: 'الحيوانات', exact: true }).click();
  await page.getByRole('searchbox').fill('قطة بيطرية');
  await page.getByRole('button', { name: 'قطة بيطرية تجريبية', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'قطة بيطرية تجريبية', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'الصورة الشخصية للحيوان', exact: true }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({
    path: info.outputPath('vet-animal-profile.png'),
    fullPage: true,
    animations: 'disabled',
  });
});

test('VetOS transfers ownership and restores an archived animal to its prior state', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(65000);
  page.setDefaultTimeout(12000);
  await provisionSystemEntity(context, baseURL!, 'VetOS');
  const identity = await (await page.request.get('/api/auth/me')).json();
  const {
    id: org,
    branches: [{ id: branch }],
  } = identity.workspaces[0];
  const root = '/api/vet/' + org + '/branches/' + branch + '/records';
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  const animalResponse = await page.request.post(root + '/animals', {
    headers,
    data: {
      requestKey: crypto.randomUUID(),
      owner: { fullName: 'مالك سابق اصطناعي', phone: '07700000001' },
      animal: { species: 'sheep', animalName: 'حيوان لنقل الملكية' },
    },
  });
  expect(animalResponse.status()).toBe(201);
  const ownerResponse = await page.request.post(root + '/owners', {
    headers,
    data: {
      requestKey: crypto.randomUUID(),
      data: { fullName: 'مالك جديد اصطناعي', phone: '07700000002' },
    },
  });
  expect(ownerResponse.status()).toBe(201);
  await page.goto('/vet?view=animals');
  await page.getByRole('tab', { name: 'الحيوانات', exact: true }).click();
  await page.getByRole('button', { name: 'حيوان لنقل الملكية', exact: true }).click();
  await page.getByRole('button', { name: 'نقل الملكية', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox').fill('مالك جديد');
  await dialog.getByRole('button', { name: /مالك جديد اصطناعي/ }).click();
  await dialog.getByRole('button', { name: 'نقل الملكية', exact: true }).click();
  await expect(dialog.getByRole('status')).toContainText('مالك سابق اصطناعي');
  await dialog.getByRole('button', { name: 'تأكيد نقل الملكية', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('tab', { name: 'سجل الملكية', exact: true }).click();
  await expect(page.getByRole('tabpanel')).toContainText('مالك سابق اصطناعي');
  await expect(page.getByRole('tabpanel')).toContainText('مالك جديد اصطناعي');
  const state = page.locator('.vet-profile-header');
  for (const option of ['deceased', 'archived']) {
    await state.getByRole('button', { name: 'الحالة', exact: true }).click();
    await dialog.getByRole('combobox', { name: 'الحالة', exact: true }).selectOption(option);
    if (option === 'deceased')
      await dialog.getByLabel('سبب النفوق', { exact: true }).fill('سبب اصطناعي موثق');
    await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(state).toContainText(option === 'deceased' ? 'نافق' : 'مؤرشف');
  }
  await state.getByRole('button', { name: 'استعادة', exact: true }).click();
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(state).toContainText('نافق');
});

test('VetOS edits and archives the selected owner from the owners table', async ({
  page,
  context,
  baseURL,
}) => {
  await provisionSystemEntity(context, baseURL!, 'VetOS');
  const {
    workspaces: [
      {
        id: org,
        branches: [{ id: branch }],
      },
    ],
  } = await (await page.request.get('/api/auth/me')).json();
  const response = await page.request.post(
    '/api/vet/' + org + '/branches/' + branch + '/records/owners',
    {
      headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
      data: {
        requestKey: crypto.randomUUID(),
        data: {
          fullName: 'مالك تجريبي للتعديل',
          phone: '07700000001',
          alternatePhone: '07700000002',
        },
      },
    },
  );
  expect(response.status()).toBe(201);
  await page.goto('/vet?view=animals');
  const owner = page.getByRole('row').filter({ hasText: 'مالك تجريبي للتعديل' });
  await owner.getByRole('button', { name: 'تعديل', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('هاتف بديل', { exact: true })).toHaveValue('07700000002');
  await dialog.getByLabel('اسم المالك', { exact: true }).fill('مالك تجريبي بعد التعديل');
  await dialog.getByRole('button', { name: 'حفظ', exact: true }).click();
  const updated = page.getByRole('row').filter({ hasText: 'مالك تجريبي بعد التعديل' });
  await updated.getByRole('button', { name: 'أرشفة', exact: true }).click();
  await expect(updated).toHaveCount(0);
  await page.getByText('التصفية', { exact: true }).click();
  await page.getByRole('combobox', { name: 'الحالة', exact: true }).selectOption('archived');
  await updated.getByRole('button', { name: 'استعادة', exact: true }).click();
  await expect(updated).toHaveCount(0);
  await page.getByRole('combobox', { name: 'الحالة', exact: true }).selectOption('');
  await expect(updated).toBeVisible();
});
