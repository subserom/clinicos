import { expect, test } from '@playwright/test';
import { provisionSpecialist } from './specialist-fixture';
import { addDays, baghdadDay } from '../../packages/config/src/clinic-time';

test('PharmaOS shows sale actions on narrow screens and isolates inventory filters', async ({
  page,
  baseURL,
}) => {
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  const {
    workspaces: [
      {
        branches: [{ id: branch }],
      },
    ],
  } = await (await page.request.get('/api/auth/me')).json();
  const root = '/api/specialist/PharmaOS/' + branch;
  const post = async (path: string, data: object) => {
    const response = await page.request.post(root + path, {
      headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
      data,
    });
    expect(response.status()).toBe(201);
    return response.json();
  };
  const regular = await post('/products', {
    name: 'دواء متاح للاختبار',
    barcode: 'TEST-AVAILABLE',
    unit: 'علبة',
    price: 1000,
  });
  await post('/products', {
    name: 'دواء غير متوفر للاختبار',
    barcode: 'TEST-EMPTY',
    unit: 'علبة',
    price: 1000,
  });
  const supplier = await post('/contacts', { name: 'مورد للاختبار', kind: 'supplier' });
  await post('/purchases', {
    contactId: supplier.id,
    requestKey: crypto.randomUUID(),
    day: baghdadDay(),
    paid: 0,
    lines: [
      {
        productId: regular.id,
        batch: 'TEST-LOT',
        expiresOn: addDays(baghdadDay(), 150),
        quantity: 20,
        unitCost: 500,
      },
    ],
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/systems/PharmaOS?view=inventory');
  await page
    .locator('select')
    .filter({ has: page.locator('option[value=low]') })
    .selectOption('low');
  await expect(page.getByRole('row', { name: /دواء متاح للاختبار/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'فتح قائمة النظام', exact: true }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'البيع', exact: true }).click();

  const results = page.locator('.pharmacy-sale-results');
  const add = results.getByRole('button', { name: 'إضافة دواء متاح للاختبار', exact: true });
  await expect(add).toBeEnabled();
  expect(await results.evaluate((element) => element.scrollWidth)).toBe(
    await results.evaluate((element) => element.clientWidth),
  );
  const [resultBox, addBox] = await Promise.all([results.boundingBox(), add.boundingBox()]);
  expect(addBox!.x).toBeGreaterThanOrEqual(resultBox!.x);
  expect(addBox!.x + addBox!.width).toBeLessThanOrEqual(resultBox!.x + resultBox!.width);

  const bell = page.getByRole('button', { name: /الإشعارات · ١ غير مقروء/ });
  await bell.click();
  await expect(page.getByRole('heading', { name: 'الإشعارات', exact: true })).toBeVisible();
  await expect(page.getByText(/مخزون منخفض · دواء غير متوفر للاختبار/)).toBeVisible();
  await page.getByRole('button', { name: 'تحديد كمقروء', exact: true }).click();
  await expect(page.getByRole('button', { name: /الإشعارات · ٠ غير مقروء/ })).toBeVisible();
  await page.getByRole('button', { name: 'أرشفة', exact: true }).click();
  await expect(page.getByText('لا توجد إشعارات في هذا العرض.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'المؤرشفة', exact: true }).click();
  await expect(page.getByText(/مخزون منخفض · دواء غير متوفر للاختبار/)).toBeVisible();
  await page.getByRole('button', { name: 'استعادة', exact: true }).click();
  await page.getByRole('button', { name: 'النشطة', exact: true }).click();
  await expect(page.getByText(/مخزون منخفض · دواء غير متوفر للاختبار/)).toBeVisible();
});

test('PharmaOS saves a branch logo and sends a backup only to a confirmed pharmacy owner', async ({
  page,
  browser,
  baseURL,
}) => {
  const recipient = await browser.newContext({ baseURL });
  try {
    await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
    await provisionSpecialist(recipient, baseURL!, 'PharmaOS');
    const sender = await (await page.request.get('/api/auth/me')).json();
    const target = await (await recipient.request.get('/api/auth/me')).json();
    const org = sender.workspaces[0];
    const branch = '/api/specialist/PharmaOS/' + org.branches[0].id;
    const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
    await page.goto('/systems/PharmaOS?view=settings');
    const logo = page.getByLabel('ملف شعار الصيدلية', { exact: true });
    await expect(logo).toBeEnabled();
    await logo.setInputFiles({
      name: 'pharmacy-logo.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/z1sAAAAASUVORK5CYII=',
        'base64',
      ),
    });
    await page.getByRole('button', { name: 'حفظ الشعار', exact: true }).click();
    await expect(page.getByText('تم حفظ شعار الصيدلية.', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('img', { name: 'شعار الصيدلية', exact: true })).toBeVisible();
    expect((await recipient.request.get(branch + '/settings')).status()).toBe(403);

    const path = `/api/organizations/${org.id}/data-copies`;
    const sent = await page.request.post(path, {
      headers,
      data: { username: target.user.username, confirmed: true },
    });
    expect(sent.status()).toBe(201);
    const { id } = await sent.json();
    const targetPath = `/api/organizations/${target.workspaces[0].id}/data-copies`;
    const incoming = await (await recipient.request.get(targetPath)).json();
    expect(incoming.incoming).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
    const accepted = await recipient.request.post(`${targetPath}/${id}/accept`, {
      headers,
      data: { confirmed: true },
    });
    expect(accepted.status()).toBe(201);
    const exported = await accepted.json();
    expect(exported.organization.system).toBe('PharmaOS');
    expect(exported.tables.pharmacyBranchSettings[0].logo).toMatch(/^data:image\/png;base64,/);

    await page.getByRole('tab', { name: 'إدارة البيانات', exact: true }).click();
    await page.getByLabel('ملف نسخة PharmaOS', { exact: true }).setInputFiles({
      name: 'pharmacy-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(exported)),
    });
    await expect(page.getByRole('status').filter({ hasText: 'معاينة نسخة' })).toBeVisible();
  } finally {
    await recipient.close();
  }
});
