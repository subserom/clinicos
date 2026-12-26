import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { addDays, baghdadDay } from '../../packages/config/src/clinic-time';
import { provisionSpecialist } from './specialist-fixture';
import { setTheme } from './theme-helper';

test('PharmaOS collects a credit payment and shows matching statements and reports', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1440, height: 900 });
  await provisionSpecialist(page.context(), baseURL!, 'PharmaOS');
  await page.addInitScript(() => {
    window.print = () => {
      document.body.dataset.printedText =
        document.querySelector('.special-print-document')?.textContent || '';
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
  async function post(path: string, data: unknown) {
    const response = await page.request.post(base + path, { data, headers });
    expect(response.status(), path + ': ' + (await response.text())).toBe(201);
    return response.json();
  }
  const product = await post('/products', {
    name: 'صنف اختبار البيع الآجل',
    barcode: 'CREDIT-TEST',
    unit: 'علبة',
    price: 25000,
  });
  const supplier = await post('/contacts', { name: 'مورد الاختبار', kind: 'supplier' });
  const customer = await post('/contacts', {
    name: 'عميل الاختبار',
    phone: '07901234567',
    kind: 'customer',
  });
  await post('/purchases', {
    contactId: supplier.id,
    day: baghdadDay(),
    paid: 0,
    method: 'cash',
    requestKey: crypto.randomUUID(),
    lines: [
      {
        productId: product.id,
        batch: 'CREDIT-STOCK',
        quantity: 5,
        unitCost: 10000,
        expiresOn: addDays(baghdadDay(), 45),
      },
    ],
  });
  await page.goto('/systems/PharmaOS?view=sales');
  await setTheme(page, 'glass-dark');
  async function nav(name: string) {
    const menu = page.getByRole('button', { name: 'فتح قائمة النظام', exact: true });
    if (await menu.isVisible()) await menu.click();
    await page
      .getByRole('navigation', { name: 'تنقل PharmaOS' })
      .getByRole('button', { name, exact: true })
      .click();
  }
  const capture = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      await page.evaluate(() => window.innerWidth),
    );
    if (info.project.name === 'mobile') {
      expect(
        await page
          .locator('.special-table-wrap:has(.pharmacy-mobile-table)')
          .evaluateAll((tables) => tables.every((table) => table.scrollWidth <= table.clientWidth)),
      ).toBe(true);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: info.outputPath(name + '.png'),
      fullPage: true,
      animations: 'disabled',
    });
  };
  const amount = (value: number) => new Intl.NumberFormat('ar-IQ').format(value) + ' د.ع';
  const save = () =>
    page.getByRole('dialog').getByRole('button', { name: 'حفظ', exact: true }).click();

  await page.getByRole('button', { name: 'إضافة صنف اختبار البيع الآجل', exact: true }).click();
  await page
    .getByRole('group', { name: 'اختيار الدفع في الكاشير' })
    .getByRole('button', { name: 'آجل' })
    .click();
  await page.getByRole('button', { name: 'إتمام البيع', exact: true }).click();
  await expect(page.getByLabel('المبلغ المقبوض (د.ع)')).toHaveValue('0');
  await page.getByLabel('المبلغ المقبوض (د.ع)').fill('10000');
  await expect(page.getByLabel('العميل للبيع الآجل')).toHaveJSProperty('required', true);
  await page.getByLabel('العميل للبيع الآجل').selectOption(customer.id);
  await save();
  await expect(page.getByText('تم إتمام البيع بنجاح. الكاشير جاهز للزبون التالي.')).toBeVisible();

  await nav('العملاء والديون');
  const search = page.getByRole('textbox', { name: 'ابحث باسم العميل أو الهاتف' });
  await search.fill('٠٧٩٠١٢٣٤٥٦٧');
  await page.getByRole('button', { name: /عميل الاختبار/ }).click();
  const customerDetail = page.getByRole('region', { name: 'تفاصيل العميل' });
  await expect(customerDetail).toContainText(amount(15000));

  await page.getByRole('tab', { name: 'الديون', exact: true }).click();
  await page.getByRole('button', { name: 'مدفوعة جزئيًا', exact: true }).click();
  const debtTable = page.getByRole('region', { name: 'قائمة فواتير الديون' });
  await expect(debtTable).toContainText(amount(15000));
  await debtTable.getByRole('button', { name: 'استلام دفعة', exact: true }).click();
  await page.getByLabel('مبلغ الدفعة (د.ع)').fill('5000');
  await page.getByLabel('طريقة الدفع').selectOption('card');
  await save();
  await expect(debtTable).toContainText(amount(10000));
  await expect(debtTable).toContainText(amount(15000));
  await page.getByRole('button', { name: 'طباعة وصل الاستلام', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed-text', /وصل استلام دفعة/);
  await capture('02-customer-debts');
  await page.getByRole('tab', { name: 'العملاء', exact: true }).click();
  const ledger = page.getByRole('region', { name: 'حركات كشف الحساب' });
  await expect(ledger).toContainText(amount(10000));
  await expect(ledger).toContainText('بطاقة');
  await capture('01-customer-statement');

  await nav('التقارير');
  await expect(page.getByRole('heading', { name: 'التقارير' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'المبيعات', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const sales = page.getByRole('region', { name: 'ملخص المبيعات حسب اليوم' });
  await expect(sales).toContainText(amount(25000));
  await expect(
    page
      .getByRole('combobox', { name: 'الفرع', exact: true })
      .getByRole('option', { name: 'كل الفروع' }),
  ).toHaveCount(0);
  const yesterday = addDays(baghdadDay(), -1);
  await page.getByLabel('من', { exact: true }).fill(yesterday);
  await page.getByLabel('إلى', { exact: true }).fill(yesterday);
  await page.getByRole('button', { name: 'تطبيق', exact: true }).click();
  await expect(page.getByText('لا توجد بيانات ضمن الفلاتر المحددة.')).toBeVisible();
  await page.getByLabel('إلى', { exact: true }).fill(baghdadDay());
  await page.getByLabel('من', { exact: true }).fill(baghdadDay());
  await page.getByRole('button', { name: 'تطبيق', exact: true }).click();
  await expect(sales).toContainText(amount(25000));
  await capture('03-report-sales');

  for (const [tab, section, filename] of [
    ['الأرباح', 'مجمل الربح حسب اليوم', '04-report-profit'],
    ['المخزون', 'الأرصدة الحالية', '05-report-stock'],
    ['المشتريات', 'ملخص المشتريات حسب المورد', '06-report-purchases'],
    ['الديون', 'أرصدة العملاء وتحصيلات الفترة', '07-report-debts'],
  ]) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
    await expect(page.getByRole('region', { name: section, exact: true })).toBeVisible();
    await capture(filename);
  }
  const report = page.getByRole('region', { name: 'أرصدة العملاء وتحصيلات الفترة' });
  await expect(report).toContainText(amount(10000));
  await expect(report).toContainText(amount(5000));
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'تصدير CSV', exact: true }).click();
  const path = await (await download).path();
  const csv = await readFile(path!, 'utf8');
  expect(csv).toContain('"10000","5000"');
  expect(csv).toContain(baghdadDay());
  await page.getByRole('button', { name: 'طباعة', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute(
    'data-printed-text',
    /أرصدة العملاء وتحصيلات الفترة/,
  );

  await report.getByRole('link', { name: 'عميل الاختبار', exact: true }).click();
  await expect(page.getByRole('region', { name: 'حركات كشف الحساب' })).toContainText(amount(10000));
});
