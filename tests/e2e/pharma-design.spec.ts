import { expect, test } from '@playwright/test';
import { provisionSpecialist } from './specialist-fixture';
import { addDays, baghdadDay } from '../../packages/config/src/clinic-time';
import { setTheme } from './theme-helper';

test('PharmaOS keeps desktop section tabs on one line beside the title', async ({
  page,
  baseURL,
  isMobile,
}) => {
  test.skip(isMobile, 'Desktop workspace layout');
  await page.setViewportSize({ width: 1150, height: 900 });
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  await page.goto('/systems/PharmaOS');
  const nav = page.getByRole('navigation', { name: 'تنقل PharmaOS' });
  const main = page.getByRole('main');
  for (const name of [
    'البيع',
    'الأدوية والمخزون',
    'المشتريات والموردون',
    'العملاء والديون',
    'التقارير',
    'إعدادات الصيدلية',
  ]) {
    await nav.getByRole('button', { name, exact: true }).click();
    const title = main.getByRole('heading', { name, level: 1, exact: true });
    const tabs = main.getByRole('tablist');
    await expect(title).toBeVisible();
    await expect(tabs).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const heading = (await title.boundingBox())!;
    const strip = (await tabs.boundingBox())!;
    expect(strip.height, name).toBe(48);
    expect(strip.x, name).toBeGreaterThanOrEqual(0);
    expect(strip.x + strip.width, name).toBeLessThan(heading.x);
    expect(
      Math.abs(strip.y + strip.height / 2 - heading.y - heading.height / 2),
      name,
    ).toBeLessThan(1);
    await expect(tabs.getByRole('tab', { selected: true })).toHaveCSS('height', '38px');
  }
});

test('PharmaOS shares the compact workspace heading and refreshes stock without resetting filters', async ({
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
  await page.goto('/systems/PharmaOS?view=inventory');
  const top = page.locator('.workspace-site-heading');
  const title = page.getByRole('heading', { name: 'الأدوية والمخزون', exact: true, level: 1 });
  const header = page.locator('header.workspace-section-heading');
  await expect(top.getByText('Synthetic PharmaOS')).toBeVisible();
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    await expect(title).toHaveCSS('font-size', '18px');
    const desktop = await page.evaluate(() => matchMedia('(min-width: 1150px)').matches);
    await expect(header).toHaveCSS('margin-bottom', desktop ? '12px' : '4px');
    await expect(top.locator('small')).toHaveCSS('font-size', '12px');
    if (theme.startsWith('glass'))
      await expect(page.locator('.special-shell')).toHaveCSS(
        'background-color',
        'rgba(0, 0, 0, 0)',
      );
  }
  await expect(header.getByRole('button', { name: 'تحديث', exact: true })).toHaveCount(0);
  const search = page.getByRole('textbox', { name: 'ابحث بالاسم أو الباركود أو رقم التشغيلة' });
  await search.fill('AUTO-REFRESH');
  const row = page.getByRole('row', { name: /صنف التحديث التلقائي/ });
  await expect(row).toHaveCount(0);
  const created = await page.request.post('/api/specialist/PharmaOS/' + branch + '/products', {
    headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
    data: { name: 'صنف التحديث التلقائي', barcode: 'AUTO-REFRESH', unit: 'علبة', price: 1000 },
  });
  expect(created.status()).toBe(201);
  await expect(row).toBeVisible({ timeout: 20000 });
  await expect(search).toHaveValue('AUTO-REFRESH');
});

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
  await page.clock.install();
  await page.goto('/systems/PharmaOS');
  await page.getByRole('button', { name: /أصناف بمخزون منخفض/ }).click();
  await expect(page.getByRole('button', { name: /مخزون منخفض/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'الفلاتر' }).click();
  await expect(page.getByRole('combobox', { name: 'حالة المخزون', exact: true })).toHaveValue(
    'low',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('row', { name: /دواء غير متوفر للاختبار/ })).toBeVisible();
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

  await page.getByRole('button', { name: 'فتح قائمة النظام', exact: true }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'البيع', exact: true }).click();
  await add.click();
  const remove = page.getByRole('button', { name: 'حذف دواء متاح للاختبار', exact: true });
  await expect(remove).toBeVisible();
  await post('/sales', {
    requestKey: crypto.randomUUID(),
    paid: 20000,
    lines: [{ productId: regular.id, quantity: 20 }],
  });
  const refreshed = page.waitForResponse((response) => new URL(response.url()).pathname === root);
  await page.clock.fastForward(16000);
  expect((await refreshed).ok()).toBe(true);
  await expect(remove).toBeVisible();
  await expect(page.getByRole('button', { name: 'إتمام البيع' })).toBeDisabled();
  await expect(page.getByText(/تغيّر توفر أحد الأصناف/)).toBeVisible();
  await remove.click();
  await expect(remove).toHaveCount(0);
  const resumed = page.waitForResponse((response) => new URL(response.url()).pathname === root);
  await page.clock.fastForward(16000);
  expect((await resumed).ok()).toBe(true);
});

test('PharmaOS manages branch invitations and clinic links from the same settings tab', async ({
  page,
  browser,
  baseURL,
}) => {
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  const {
    workspaces: [workspace],
  } = await (await page.request.get('/api/auth/me')).json();
  const staff = 'pharma-staff-' + crypto.randomUUID();
  await page.goto('/systems/PharmaOS?view=settings');
  await expect(page.getByRole('tab', { name: 'بيانات الصيدلية', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'الربط مع الأنظمة', exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'الفريق والدعوات', exact: true }).click();
  const panel = page.getByRole('tabpanel', { name: 'الفريق والدعوات', exact: true });
  await expect(panel.getByRole('table', { name: 'أعضاء فريق الصيدلية' })).toContainText(
    'مالك الصيدلية',
  );
  await expect(panel.getByRole('region', { name: 'ربط الأنظمة' })).toBeVisible();
  await panel.getByLabel('اسم المستخدم المدعو', { exact: true }).fill(staff);
  await panel
    .getByRole('combobox', { name: 'دور العضو', exact: true })
    .selectOption({ label: 'مدير الصيدلية' });
  await expect(panel.getByRole('combobox', { name: 'نطاق الوصول', exact: true })).toHaveValue(
    workspace.branches[0].id,
  );
  await panel.getByRole('button', { name: 'إنشاء دعوة', exact: true }).click();
  const code = panel.getByLabel('رمز الدعوة', { exact: true });
  await expect(code).toHaveValue(/^[a-f0-9]{64}$/);
  const invitationCode = await code.inputValue();
  const invite = await panel
    .getByRole('link', { name: 'فتح صفحة الدخول بدعوة' })
    .getAttribute('href');
  const context = await browser.newContext({ baseURL });
  try {
    const guest = await context.newPage();
    await guest.goto(invite!);
    await guest.getByLabel('الاسم الكامل', { exact: true }).fill('موظف صيدلية تجريبي');
    await guest.getByLabel('اسم المستخدم', { exact: true }).fill(staff);
    await guest.getByLabel('كلمة المرور', { exact: true }).fill('testpass');
    await guest.getByLabel('رمز الدعوة', { exact: true }).fill(invitationCode);
    await guest.getByRole('button', { name: 'الانضمام بدعوة', exact: true }).last().click();
    await expect(guest.locator('.special-shell')).toBeVisible();
    const me = await (await guest.request.get('/api/auth/me')).json();
    expect(me.workspaces[0].organizationWide).toBe(false);
    expect(me.workspaces[0].branches.map((branch: { id: string }) => branch.id)).toEqual([
      workspace.branches[0].id,
    ]);

    await page.reload();
    await page.getByRole('tab', { name: 'الفريق والدعوات', exact: true }).click();
    const staffRow = page.getByRole('row', { name: new RegExp(staff) });
    await expect(staffRow).toContainText('نشط');
    page.once('dialog', (dialog) => dialog.accept());
    await staffRow.getByRole('button', { name: 'إيقاف الوصول' }).click();
    await expect(staffRow).toContainText('موقوف');
  } finally {
    await context.close();
  }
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

test('PharmaOS matches the approved cashier proportions and keeps stock actions beside tabs', async ({
  page,
  baseURL,
  isMobile,
}) => {
  test.skip(isMobile, 'Desktop workspace layout');
  await page.setViewportSize({ width: 1536, height: 960 });
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  await page.goto('/systems/PharmaOS?view=sales');
  await setTheme(page, 'glass-dark');
  const catalog = page.locator('.pharmacy-pos .pharmacy-catalog');
  const cart = page.locator('.pharmacy-pos .special-cart');
  await expect(catalog).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const left = (await cart.boundingBox())!;
  const right = (await catalog.boundingBox())!;
  expect(left.y).toBe(right.y);
  expect(left.height).toBe(right.height);
  expect(left.height).toBeGreaterThanOrEqual(780);
  expect(Math.abs(right.width / left.width - 1.25)).toBeLessThan(0.01);
  expect(right.x - left.x - left.width).toBeCloseTo(16, 0);
  await page.goto('/systems/PharmaOS?view=inventory');
  for (const name of ['الجرد', 'حركة المخزون']) {
    const tab = page.getByRole('tab', { name, exact: true });
    await tab.click();
    const action = page.getByRole('button', {
      name: name === 'الجرد' ? 'جرد جديد' : 'تصدير',
      exact: true,
    });
    await expect(action).toBeVisible();
    for (const width of [1150, 1536]) {
      await page.setViewportSize({ width, height: 960 });
      const a = (await action.boundingBox())!,
        t = (await tab.boundingBox())!;
      expect(Math.abs(a.y + a.height / 2 - t.y - t.height / 2), name).toBeLessThan(1);
    }
  }
  const period = page.getByLabel('فترة حركة المخزون');
  await period.selectOption('1');
  await expect(period).toHaveValue('1');
});
