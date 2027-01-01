import { expect, test } from '@playwright/test';
import { baghdadDay, addDays } from '../../packages/config/src/clinic-time';
import { provisionSpecialist } from './specialist-fixture';
import { setTheme } from './theme-helper';

test('PharmaOS records actual sales and purchases across the twelve workspace screens', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(90000);
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1440, height: 900 });
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  const {
    workspaces: [
      {
        branches: [{ id }],
      },
    ],
  } = await (await page.request.get('/api/auth/me')).json();
  const base = '/api/specialist/PharmaOS/' + id;
  async function post(path: string, data: unknown) {
    const response = await page.request.post(base + path, {
      data,
      headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
    });
    expect(response.status(), path).toBe(201);
    return response.json();
  }
  const product = await post('/products', {
    name: 'دواء اختبار ألف',
    scientificName: 'Synthetic A',
    unit: 'علبة',
    barcode: 'SYN-A',
    price: 1000,
    lowThreshold: 25,
  });
  const supplier = await post('/contacts', { name: 'مورد تجريبي ألف', kind: 'supplier' });
  await post('/purchases', {
    requestKey: crypto.randomUUID(),
    contactId: supplier.id,
    paid: 1000,
    day: baghdadDay(),
    lines: [
      {
        productId: product.id,
        batch: 'LOT-SYN-A',
        expiresOn: addDays(baghdadDay(), 45),
        quantity: 20,
        unitCost: 500,
      },
    ],
  });
  const sale = await post('/sales', {
    requestKey: crypto.randomUUID(),
    paid: 2000,
    method: 'cash',
    lines: [{ productId: product.id, quantity: 2 }],
  });
  const operations = await (
    await page.request.get(base + '/operations?from=' + baghdadDay() + '&to=' + baghdadDay())
  ).json();
  const line = operations.lines.find((row: { invoiceId: string }) => row.invoiceId === sale.id);
  await post('/operations/returns', {
    requestKey: crypto.randomUUID(),
    invoiceId: sale.id,
    day: baghdadDay(),
    refunded: 1000,
    method: 'cash',
    disposition: 'restock',
    reason: 'مرتجع تجريبي موثق',
    lines: [{ lineId: line.id, quantity: 1 }],
  });
  await page.goto('/systems/PharmaOS');
  await setTheme(page, 'glass-dark');

  const snapshot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      await page.evaluate(() => window.innerWidth),
    );
    await page.screenshot({
      path: info.outputPath(name + '.png'),
      fullPage: true,
      animations: 'disabled',
    });
  };
  const nav = async (name: string) => {
    const menu = page.getByRole('button', { name: 'فتح قائمة النظام', exact: true });
    if (await menu.isVisible()) await menu.click();
    await page
      .getByRole('navigation', { name: 'تنقل PharmaOS' })
      .getByRole('button', { name, exact: true })
      .click();
  };
  const tab = async (name: string) => page.getByRole('tab', { name, exact: true }).click();
  await expect(page.getByText('آخر عمليات البيع', { exact: true })).toBeVisible();
  await snapshot('12-overview');

  await nav('البيع');
  await expect(page.locator('.pharmacy-product small').first()).toHaveText('Synthetic A');
  await page.getByRole('button', { name: 'إضافة دواء اختبار ألف', exact: true }).click();
  const checkout = page.getByRole('button', { name: 'إتمام البيع' });
  await expect(checkout).toBeEnabled();
  if (info.project.name === 'mobile') {
    const heading = await page.getByRole('heading', { name: 'الفاتورة الحالية' }).boundingBox();
    const button = await checkout.boundingBox();
    expect(button!.y).toBeGreaterThan(heading!.y + heading!.height);
  }
  await snapshot('01-cashier');
  await page.getByRole('button', { name: 'تعليق الفاتورة', exact: true }).click();
  await expect(page.getByRole('status').getByText(/تم تعليق الفاتورة/)).toBeVisible();
  await tab('الفواتير');
  const lists = page.getByRole('group', { name: 'قوائم فواتير البيع' });
  await expect(lists.getByRole('button', { name: /المسجّلة/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: 'استكمال البيع' })).toHaveCount(0);
  await lists.getByRole('button', { name: /المعلّقة/ }).click();
  await expect(
    page.getByRole('article').getByRole('button', { name: 'استكمال البيع' }),
  ).toBeVisible();
  await lists.getByRole('button', { name: /المسجّلة/ }).click();
  const filters = page.getByRole('button', { name: 'الفلاتر', exact: true });
  await filters.click();
  await page.getByRole('combobox', { name: 'تصفية الفواتير حسب الحالة' }).selectOption('complete');
  await page.getByRole('button', { name: 'تطبيق', exact: true }).click();
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: 'تفاصيل', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'تفاصيل الفاتورة', exact: true })).toBeVisible();
  await snapshot('02-sales-invoices');
  await page.getByRole('button', { name: 'إنشاء مرتجع', exact: true }).click();
  await expect(page.getByLabel('فاتورة المرتجع')).toHaveValue(sale.id);
  await tab('المرتجعات');
  await expect(page.getByRole('button', { name: 'تحديث العمليات' })).toHaveCount(0);
  await filters.click();
  await page
    .getByRole('group', { name: 'خيارات التصفية' })
    .getByLabel('من تاريخ')
    .fill(addDays(baghdadDay(), 1));
  await page.getByRole('button', { name: 'تطبيق', exact: true }).click();
  await expect(page.getByText('لا توجد مرتجعات مطابقة.')).toBeVisible();
  await filters.click();
  await page.getByRole('button', { name: 'إعادة ضبط', exact: true }).click();
  await page.getByRole('button', { name: /^RTN-/ }).click();
  await expect(page.getByText('السبب مرتجع تجريبي موثق')).toBeVisible();
  await snapshot('03-sales-returns');

  await nav('الأدوية والمخزون');
  await expect(page.getByRole('row', { name: /دواء اختبار ألف/ })).toBeVisible();
  await page.getByRole('button', { name: 'دواء اختبار ألف', exact: true }).click();
  await expect(page.locator('.inv-lots')).toContainText('LOT-SYN-A');
  await page.getByRole('button', { name: 'تعديل الصنف', exact: true }).click();
  await expect(page.getByLabel('الصنف المراد تعديله')).toHaveValue(product.id);
  await snapshot('04-products');
  const purchaseList = page.getByRole('button', { name: 'قائمة شراء النواقص' });
  await purchaseList.click();
  const purchaseQuantity = page.getByLabel('كمية الشراء — دواء اختبار ألف');
  await expect(purchaseQuantity).toHaveValue('7');
  await purchaseQuantity.fill('4');
  await expect(purchaseQuantity).toHaveValue('4');
  await purchaseList.click();
  await page.getByRole('button', { name: /تشغيلات قريبة الانتهاء/ }).click();
  await expect(page.getByRole('row', { name: /LOT-SYN-A/ })).toBeVisible();
  await page.getByRole('button', { name: 'دواء اختبار ألف', exact: true }).click();
  await snapshot('05-batches');
  await tab('الجرد');
  await page.getByRole('button', { name: 'جرد جديد' }).click();
  await page.getByRole('button', { name: 'جرد جزئي' }).click();
  await page.getByLabel('تشغيلة الجرد').selectOption({ label: 'دواء اختبار ألف — LOT-SYN-A' });
  await page.getByRole('button', { name: 'إضافة تشغيلة للجرد' }).click();
  await page.getByLabel('سبب تسوية المخزون').fill('جرد تجريبي');
  const count = page.getByLabel('الكمية الفعلية بالجرد LOT-SYN-A');
  const approve = page.getByRole('button', { name: 'اعتماد التسوية' });
  await expect(count).toHaveValue('');
  await expect(approve).toBeDisabled();
  await count.fill('0');
  await expect(approve).toBeEnabled();
  await count.clear();
  await expect(approve).toBeDisabled();
  await count.fill('19');
  await page.getByRole('button', { name: 'حفظ المسودة', exact: true }).click();
  await expect(page.getByText('تم حفظ مسودة الجرد.', { exact: true })).toBeVisible();
  await snapshot('06-stock-count');
  await page.getByRole('button', { name: 'جرد جديد', exact: true }).click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: /جرد شامل/ }).click();
  await expect(count).toHaveValue('');
  await expect(approve).toBeDisabled();
  await tab('حركة المخزون');
  await expect(page.getByRole('table').getByText('شراء', { exact: true })).toBeVisible();
  await snapshot('07-stock-movements');

  await nav('المشتريات والموردون');
  const approved = page.getByRole('region', { name: 'الفواتير المعتمدة والمستلمة' });
  await approved.getByRole('button').first().click();
  await expect(page.getByRole('complementary', { name: 'تفاصيل فاتورة الشراء' })).toContainText(
    'مورد تجريبي ألف',
  );
  await snapshot('08-purchase-invoices');
  await tab('الموردون وحساباتهم');
  await page.getByRole('button', { name: 'مورد تجريبي ألف', exact: true }).click();
  await snapshot('09-suppliers');
  await tab('مرتجعات الشراء');
  await expect(page.getByLabel('فاتورة المرتجع')).toBeVisible();
  const source = operations.lines.find((row: { invoiceId: string }) => row.invoiceId !== sale.id);
  await page.getByLabel('فاتورة المرتجع', { exact: true }).selectOption(source.invoiceId);
  await page.getByLabel('كمية مرتجع ' + source.id, { exact: true }).fill('1');
  await page.getByLabel('سبب المرتجع', { exact: true }).fill('إرجاع للمورد بدون استرداد نقدي');
  await page.getByRole('button', { name: 'تسجيل المرتجع', exact: true }).click();
  await page.getByRole('button', { name: /^RTN-/ }).click();
  await expect(page.locator('.pharmacy-return-totals')).toContainText(
    'المخصوم من مستحقات المورد ٥٠٠ د.ع',
  );
  await page.getByRole('button', { name: 'الفاتورة الأصلية', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('دواء اختبار ألف');
  await page.getByRole('dialog').getByRole('button', { name: 'إغلاق', exact: true }).click();
  await snapshot('10-purchase-returns');
  await tab('الموردون وحساباتهم');
  await page.getByRole('button', { name: 'مورد تجريبي ألف', exact: true }).click();
  await page.getByRole('button', { name: 'كشف الحساب', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'كشف حساب المورد بالدينار العراقي' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'طباعة كشف المورد' })).toBeVisible();
  await snapshot('11-supplier-accounts');
});

test('PharmaOS barcode checkout remains on the cashier and auto-prints a receipt once', async ({
  page,
  baseURL,
}) => {
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  await page.addInitScript(() => {
    window.print = () => {
      document.body.dataset.printedReceipt = document.querySelector('.pharmacy-thermal-receipt')?.textContent || '';
      document.body.dataset.prints = String(Number(document.body.dataset.prints || 0) + 1);
    };
  });
  const {
    workspaces: [
      {
        branches: [{ id }],
      },
    ],
  } = await (await page.request.get('/api/auth/me')).json();
  const base = '/api/specialist/PharmaOS/' + id;
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  const item = await (
    await page.request.post(base + '/products', {
      headers,
      data: { name: 'دواء اختبار الطباعة', unit: 'علبة', barcode: 'PRINT-CODE', price: 600 },
    })
  ).json();
  const supplier = await (
    await page.request.post(base + '/contacts', {
      headers,
      data: { name: 'مورد اختبار الطباعة', kind: 'supplier' },
    })
  ).json();
  expect(
    (
      await page.request.post(base + '/purchases', {
        headers,
        data: {
          requestKey: crypto.randomUUID(),
          contactId: supplier.id,
          paid: 0,
          day: baghdadDay(),
          lines: [
            {
              productId: item.id,
              batch: 'PRINT-LOT',
              expiresOn: addDays(baghdadDay(), 90),
              quantity: 5,
              unitCost: 300,
            },
          ],
        },
      })
    ).status(),
  ).toBe(201);
  await page.goto('/systems/PharmaOS?view=settings');
  await page.getByRole('tab', { name: 'البيع والطباعة', exact: true }).click();
  const toggle = page.getByRole('checkbox', {
    name: 'طباعة الفاتورة تلقائياً بعد إتمام البيع',
    exact: true,
  });
  await expect(toggle).toBeChecked();

  await page.goto('/systems/PharmaOS?view=sales');
  const scan = page.getByRole('textbox', { name: 'امسح الباركود أو ابحث عن دواء' });
  await expect(scan).toBeFocused();
  await page
    .getByRole('group', { name: 'تصفية منتجات الكاشير' })
    .getByRole('button', { name: 'منتهي الصلاحية', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'إضافة دواء اختبار الطباعة' })).toHaveCount(0);
  await page.getByRole('button', { name: 'مسح الباركود', exact: true }).click();
  await expect(scan).toBeFocused();
  await scan.fill('PRINT-CODE');
  await scan.press('Enter');
  await expect(page.getByRole('button', { name: 'حذف دواء اختبار الطباعة' })).toBeVisible();
  await page
    .getByRole('group', { name: 'اختيار الدفع في الكاشير' })
    .getByRole('button', { name: 'بطاقة' })
    .click();
  const paid = Number(await page.getByLabel('المبلغ المقبوض (د.ع)').inputValue());
  const postedSale = page.waitForResponse((response) =>
    response.url().endsWith('/sales') && response.request().method() === 'POST',
  );
  await page.keyboard.press('F2');
  const response = await postedSale;
  expect(response.request().postDataJSON()).toMatchObject({ method: 'card', paid });
  await expect(page.getByRole('dialog', { name: 'تأكيد البيع' })).toHaveCount(0);
  await expect(page.locator('.pharmacy-sale-completed')).toHaveText('تم البيع');
  await expect(page.locator('body')).toHaveAttribute('data-prints', '1');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.pharmacy-thermal-receipt')).toHaveCount(0);
  const { reference: code } = await response.json();
  await expect(page.locator('body')).toHaveAttribute('data-printed-receipt', new RegExp(code));
  await expect(scan).toBeFocused();
  await expect(page.getByRole('tab', { name: 'الكاشير', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('button', { name: 'حذف دواء اختبار الطباعة' })).toHaveCount(0);
  await expect(page.locator('body')).toHaveAttribute('data-prints', '1');
  await scan.fill(code);
  await scan.press('Enter');
  await expect(page.getByRole('button', { name: 'إنشاء مرتجع', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'معاينة وطباعة', exact: true })).toBeVisible();
});

test('PharmaOS saves a manual product photo and restores the cashier icon on removal', async ({ page, baseURL }) => {
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  const { workspaces } = await (await page.request.get('/api/auth/me')).json();
  const branch = workspaces[0].branches[0].id;
  const product = await page.request.post('/api/specialist/PharmaOS/' + branch + '/products', {
    headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
    data: { name: 'اختبار الصورة', barcode: 'IMG-TEST', price: 1000 },
  });
  expect(product.status()).toBe(201);
  const { id } = await product.json();
  async function edit() {
    await page.goto('/systems/PharmaOS?view=inventory');
    await page.getByRole('button', {name:'اختبار الصورة', exact:true}).click();
    await page.getByRole('button',{name:'تعديل الصنف',exact:true}).click();
  }
  async function save() {
    const saved = page.waitForResponse(r => r.request().method() === 'PATCH' && r.url().endsWith('/products/' + id));
    await page.getByRole('button',{name:'حفظ تعديل الصنف'}).click();
    expect((await saved).ok()).toBeTruthy();
    await page.goto('/systems/PharmaOS?view=sales');
  }
  await edit();
  const pixel = await page.evaluate(() => document.createElement('canvas').toDataURL('image/png').split(',')[1]);
  await page.getByLabel('رفع صورة من الجهاز').setInputFiles({name:'box.png', mimeType:'image/png',buffer:Buffer.from(pixel,'base64')});
  await expect(page.getByAltText('معاينة صورة الصنف')).toHaveAttribute('src',/^data:image\/jpeg/);
  await save();
  const card = page.getByRole('button',{name:'إضافة اختبار الصورة'});
  await expect(card.locator('img')).toBeVisible();
  await edit();
  await page.getByRole('button',{name:'حذف الصورة'}).click();
  await save();
  await expect(card.locator('.pharmacy-product-icon svg')).toBeVisible();
});
