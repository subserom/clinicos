import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { baghdadDay } from '../../packages/config/src/clinic-time';

async function clinic(page: Page, origin: string) {
  await provisionTestClient(page.context(), origin, {
    name: 'طبيب تجريبي',
    username: 'daily-' + randomUUID(),
    password: 'testpass',
    organizationName: 'عيادة تجريبية',
    branchName: 'فرع تجريبي',
  });
  const me = await (await page.request.get('/api/auth/me')).json();
  const org = me.workspaces[0].id;
  const branch = me.workspaces[0].branches[0].id;
  const root = `/api/organizations/${org}/clinic/${branch}`;
  const headers = { Origin: origin, 'X-Clinicos-CSRF': '1' };
  const write = async (path: string, data: object, method = 'POST') => {
    const response = await page.request.fetch(root + '/' + path, { method, headers, data });
    expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
    return response.json();
  };
  const { clinicName, branchName, branchId, organizationId, ...profile } = await (
    await page.request.get(root + '/profile')
  ).json();
  await write(
    'profile',
    { ...profile, defaultFee: 30000, workdays: [0, 1, 2, 3, 4, 5, 6] },
    'PATCH',
  );
  return { org, branch, root, headers, write };
}

test('secretary can use a phone match or register a family member and filter checked-in rows', async ({
  page,
  browser,
  baseURL,
}) => {
  const { org, branch, root, headers, write } = await clinic(page, baseURL!);
  const first = await write('patients', { name: 'المراجع الأول التجريبي', phone: '0770 123 4567' });
  await write('patients', { name: 'المراجع الثاني التجريبي', phone: '٠٧٧٠١٢٣٤٥٦٧' });
  await write('patients', { name: 'مراجع برقم مختلف', phone: '07701234568' });

  const staff = await browser.newContext({ baseURL, viewport: page.viewportSize()! });
  try {
    const username = 'daily-secretary-' + randomUUID();
    expect(
      (
        await staff.request.post('/api/auth/signup', {
          headers,
          data: { name: 'سكرتير تجريبي', username, password: 'testpass' },
        })
      ).status(),
    ).toBe(201);
    const roles = await (await page.request.get(`/api/organizations/${org}/roles`)).json();
    const invitation = await (
      await page.request.post(`/api/organizations/${org}/invitations`, {
        headers,
        data: {
          username,
          roleId: roles.find((role: { systemKey: string }) => role.systemKey === 'receptionist').id,
          organizationWide: false,
          branchIds: [branch],
        },
      })
    ).json();
    expect(
      (
        await staff.request.post('/api/invitations/accept', {
          headers,
          data: { token: invitation.token },
        })
      ).status(),
    ).toBe(201);
    expect((await staff.request.get(`${root}/patients/${first.id}/exam-results`)).status()).toBe(
      403,
    );
    expect(
      (
        await staff.request.get(
          `${root}/finance?from=${baghdadDay()}&to=${baghdadDay()}&shiftDay=${baghdadDay()}`,
        )
      ).status(),
    ).toBe(403);
    const secretary = await staff.newPage();
    await secretary.goto('/clinic');
    const form = secretary.locator('.reception-booking');
    const phone = form.getByLabel('رقم الهاتف', { exact: true });
    const matches = form.getByRole('region', { name: 'ملفات بنفس رقم الهاتف' });
    await phone.fill('+964 (770) 123-4567');
    await expect(matches.getByRole('button')).toHaveCount(2);
    await expect(matches).not.toContainText('مراجع برقم مختلف');
    await phone.fill('07701234568');
    await expect(matches).not.toContainText('المراجع الأول التجريبي');
    await expect(matches.getByRole('button')).toHaveCount(1);
    await phone.fill('+964 (770) 123-4567');
    await matches
      .getByRole('button', { name: /استخدام هذا الملف — المراجع الأول التجريبي/ })
      .click();
    await expect(form.getByLabel('المريض المسجّل', { exact: true })).toHaveValue(first.id);
    const bookingResponse = secretary.waitForResponse(
      (response) =>
        response.url().endsWith('/reception-bookings') && response.request().method() === 'POST',
    );
    await form.getByRole('button', { name: 'تأكيد الحجز', exact: true }).click();
    expect((await (await bookingResponse).json()).patientId).toBe(first.id);
    const table = secretary.locator('.reception-table');
    await table.getByRole('button', { name: 'تسجيل الوصول', exact: true }).click();
    await table.getByRole('button', { name: 'نداء', exact: true }).click();
    const filters = secretary.getByRole('group', { name: 'تصفية سريعة لحالة الحجز' });
    await filters.getByRole('button', { name: 'بانتظار الكشف' }).click();
    await expect(table.locator('tbody tr')).toHaveCount(0);
    await filters.getByRole('button', { name: 'الحاضرون' }).click();
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await filters.getByRole('button', { name: 'قيد الكشف' }).click();
    await expect(table.locator('tbody tr')).toHaveCount(0);
    await form.getByRole('button', { name: 'مريض جديد', exact: true }).click();
    const name = form.getByLabel('الاسم الكامل');
    await name.fill('Test patient');
    await expect(name).toHaveCSS('direction', 'ltr');
    await name.fill('فرد ثالث من العائلة');
    await expect(name).toHaveCSS('direction', 'rtl');
    await phone.fill('07701234567');
    await expect(matches.getByRole('button')).toHaveCount(2);
    const notes = form.getByLabel('ملاحظات التسجيل (اختياري)', { exact: true });
    await notes.scrollIntoViewIfNeeded();
    await expect(notes).toHaveAttribute('rows', '1');
    const initial = (await notes.boundingBox())!.height;
    await notes.fill('English text');
    await expect(notes).toHaveCSS('direction', 'ltr');
    await notes.fill('السطر الأول');
    await expect(notes).toHaveCSS('direction', 'rtl');
    await expect.poll(async () => (await notes.boundingBox())!.height).toBe(initial);
    await notes.press('Enter');
    await notes.press('End');
    await notes.pressSequentially('السطر الثاني');
    await expect(notes).toHaveValue('السطر الأول\nالسطر الثاني');
    await expect.poll(async () => (await notes.boundingBox())!.height).toBeGreaterThan(initial);
    if (page.viewportSize()!.width > 1149) {
      const box = (await notes.boundingBox())!;
      const drag = async (height: number) => {
        const rect = (await notes.boundingBox())!;
        const x = rect.x + 4;
        const y = rect.y + rect.height - 4;
        await secretary.mouse.move(x, y);
        await secretary.mouse.down();
        await secretary.mouse.move(x, y + height, { steps: 6 });
        await secretary.mouse.up();
      };
      await drag(40);
      await expect
        .poll(async () => (await notes.boundingBox())!.height)
        .toBeGreaterThan(box.height);
      const expanded = (await notes.boundingBox())!.height;
      await drag(-25);
      await expect.poll(async () => (await notes.boundingBox())!.height).toBeLessThan(expanded);
    }
    await form.getByRole('button', { name: 'حفظ المريض وتأكيد الحجز' }).click();
    await expect(form.getByText(/تم تأكيد الحجز · فرد ثالث من العائلة/)).toBeVisible();
    await expect(matches).toHaveCount(0);
  } finally {
    await staff.close();
  }
});

test('doctor compares recorded measurements by unit and opens actual shift payments', async ({
  page,
  baseURL,
}) => {
  const { root, write } = await clinic(page, baseURL!);
  const patient = await write('patients', { name: 'مراجع نتائج تجريبي', phone: '07700000111' });
  const queue = await write('queue', { patientId: patient.id, day: baghdadDay(), walkIn: true });
  const visit = await write(`queue/${queue.id}/start`, {});
  const orders = `visits/${visit.id}/orders`;
  const order = await write(orders, {
    kind: 'lab',
    title: 'فحص تجريبي',
    details: '',
    requestKey: randomUUID(),
  });
  let current = await write(
    `${orders}/${order.id}/status`,
    {
      requestKey: randomUUID(),
      revision: order.revision,
      status: 'requested',
    },
    'PATCH',
  );
  for (const [value, unit] of [
    [30, 'mmol/L'],
    [100, 'mg/dL'],
    [125, 'mg/dL'],
  ] as const) {
    current = await write(`${orders}/${order.id}/results`, {
      revision: current.revision,
      requestKey: randomUUID(),
      text: '',
      comment: '',
      attachmentId: null,
      measurement: { value, unit },
    });
  }
  const saved = await write(
    `visits/${visit.id}`,
    {
      version: visit.version,
      reason: 'ملاحظات تجريبية',
      examination: '',
      diagnosis: '',
      plan: '',
      prescription: '',
      followUpPeriod: '',
      followUpDay: null,
      materials: [],
    },
    'PATCH',
  );
  await write(`visits/${visit.id}/complete`, { version: saved.version });
  for (const [method, amount] of [
    ['cash', 12000],
    ['card', 7000],
  ] as const) {
    await write(`visits/${visit.id}/payments`, {
      requestKey: randomUUID(),
      method,
      amount,
      receivedOn: baghdadDay(),
    });
  }
  const open = async (label: string) => {
    const drawer = page.locator('.workspace-drawer-toggle');
    if (await drawer.isVisible()) await drawer.click();
    await page
      .locator('.workspace-sidebar')
      .getByRole('button', { name: label, exact: true })
      .click();
  };
  await page.goto('/clinic');
  await open('المرضى');
  await page.getByRole('button', { name: 'عرض الملف', exact: true }).click();
  const comparison = page.locator('.clinic-card').filter({
    has: page.getByRole('heading', { name: 'مقارنة نتائج الفحوص', exact: true }),
  });
  await expect(comparison.getByText(/الفرق \(الثانية/)).toContainText('٢٥ mg/dL');
  const results = await (
    await page.request.get(`${root}/patients/${patient.id}/exam-results`)
  ).json();
  await comparison
    .getByRole('combobox', { name: 'النتيجة الأولى', exact: true })
    .selectOption(results.find((result: { unit: string }) => result.unit === 'mmol/L').id);
  await expect(
    comparison.getByText('يتطلب حساب الفرق قيمتين رقميتين بوحدة قياس متطابقة.'),
  ).toBeVisible();
  await open('الحسابات');
  const shift = page.locator('.clinic-card').filter({
    has: page.getByRole('heading', { name: 'ملخّص الوردية', exact: true }),
  });
  await expect(shift.getByRole('button', { name: /نقداً · ١٢٬٠٠٠/ })).toBeEnabled();
  await shift.getByRole('button', { name: /بطاقة · ٧٬٠٠٠/ }).click();
  await expect(page.getByLabel('طريقة دفع الحسابات', { exact: true })).toHaveValue('card');
  const payments = page.locator('.clinic-card').filter({
    has: page.getByRole('heading', { name: 'الدفعات المقبوضة في الفترة' }),
  });
  await expect(payments.locator('tbody tr')).toHaveCount(1);
  await expect(payments.locator('tbody')).toContainText('٧٬٠٠٠');
  await expect(payments.locator('tbody')).not.toContainText('١٢٬٠٠٠');
});
