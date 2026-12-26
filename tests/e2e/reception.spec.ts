import 'dotenv/config';
import { test, expect } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { setTheme } from './theme-helper';
import { addDays, baghdadDay } from '../../packages/config/src/clinic-time';

test('reception registers, books, pages ten patients and retains privacy in every theme', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(150000);
  page.setDefaultTimeout(15000);
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1600, height: 1100 });
  const suffix = randomUUID(),
    password = randomBytes(6).toString('hex'),
    headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب اصطناعي',
    username: 'reception-ui-' + suffix,
    password,
    organizationName: 'عيادة النخيل — تجربة',
    branchName: 'موقع بغداد التجريبي',
  });
  const me = await (await page.request.get('/api/auth/me')).json(),
    org = me.workspaces[0].id,
    branch = me.workspaces[0].branches[0].id,
    root = `/api/organizations/${org}/clinic/${branch}`;
  const { clinicName, branchName, branchId, organizationId, ...profile } = await (
    await page.request.get(root + '/profile')
  ).json();
  expect(
    (
      await page.request.patch(root + '/profile', {
        headers,
        data: { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] },
      })
    ).status(),
  ).toBe(200);
  await page.goto('/clinic?view=queue');
  await expect(
    page.getByRole('heading', { name: 'جدول المراجعين', level: 1, exact: true }),
  ).toBeVisible();
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'فتح القائمة', exact: true }).click();
  await expect(page.locator('.clinic-sidebar nav > button')).toHaveText([
    'نظرة عامة',
    'مساحة العمل',
    'المرضى',
    'جدول المراجعين',
    'الحسابات',
    'التقارير',
    'إعدادات العيادة',
  ]);
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'إغلاق القائمة', exact: true }).click();
  await expect(page.getByRole('button', { name: 'حجز دور', exact: true })).toHaveCount(0);
  await expect(page.locator('.global-theme')).toContainText('موقع بغداد التجريبي');
  const bell = page.locator('.clinic-notification-entry');
  await expect(bell).toHaveAccessibleName(/^الإشعارات/);
  await expect(bell.locator('.clinic-notification-count')).toHaveCount(0);
  await expect(page.locator('.global-clock span').last()).not.toHaveText('توقيت بغداد');
  await expect(page.locator('.global-clock span').last()).not.toContainText(/[0-9٠-٩]{4}/);
  const theme = page.locator('.appearance-toggles');
  expect((await bell.boundingBox())!.x).toBeLessThan((await theme.boundingBox())!.x);
  const form = page.locator('.reception-booking');
  const ticketActions = form.getByRole('group', { name: 'تذكرة الحجز الأخير' });
  const previewTicket = ticketActions.getByRole('button', { name: 'معاينة', exact: true });
  const printTicket = ticketActions.getByRole('button', { name: 'طباعة', exact: true });
  await expect(previewTicket).toBeDisabled();
  await expect(printTicket).toBeDisabled();
  const saveBooking = form.getByRole('button', { name: 'حفظ المريض وتأكيد الحجز', exact: true });
  const cancelBooking = form.getByRole('button', { name: 'إلغاء', exact: true });
  const [saveBox, cancelBox, previewBox, printBox] = await Promise.all(
    [saveBooking, cancelBooking, previewTicket, printTicket].map((button) => button.boundingBox()),
  );
  expect([cancelBox!.y, previewBox!.y, printBox!.y]).toEqual(Array(3).fill(saveBox!.y));
  expect(Math.max(previewBox!.x + previewBox!.width, printBox!.x + printBox!.width)).toBeLessThan(
    Math.min(saveBox!.x, cancelBox!.x),
  );
  const patientModes = form.getByRole('group', { name: 'نوع المريض' }).getByRole('button');
  const bookingModes = form.getByRole('group', { name: 'طريقة الحجز' }).getByRole('button');
  for (const [buttons, labels] of [
    [patientModes, ['مريض جديد', 'مريض مسجّل']],
    [bookingModes, ['دور بالتسلسل', 'موعد محدد']],
  ] as const) {
    await expect(buttons).toHaveText([...labels]);
    await expect(buttons.first()).toHaveAttribute('aria-pressed', 'true');
    expect((await buttons.first().boundingBox())!.x).toBeGreaterThan(
      (await buttons.last().boundingBox())!.x,
    );
  }
  const appointmentTime = form.getByLabel('وقت الموعد', { exact: true });
  await expect(appointmentTime).toBeHidden();
  await expect(appointmentTime).toBeDisabled();
  const bookingLayout = () =>
    form.evaluate((panel) => {
      const card = panel.getBoundingClientRect();
      const relativeRect = (selector: string) => {
        const rect = panel.querySelector(selector)!.getBoundingClientRect();
        return { top: rect.top - card.top, width: rect.width, height: rect.height };
      };
      return {
        width: card.width,
        height: card.height,
        switcher: relativeRect('[aria-label="طريقة الحجز"]'),
        fee: relativeRect('[name="consultationFee"]'),
        ticket: relativeRect('[aria-label="تذكرة الحجز الأخير"]'),
      };
    });
  const queueLayout = await bookingLayout();
  await bookingModes.last().click();
  await expect(appointmentTime).toBeVisible();
  await expect(appointmentTime).toBeEnabled();
  expect(await bookingLayout()).toEqual(queueLayout);
  await bookingModes.first().click();
  await expect(appointmentTime).toBeHidden();
  expect(await bookingLayout()).toEqual(queueLayout);
  await expect(form.getByRole('checkbox', { name: /حضور مباشر الآن/ })).toHaveCount(0);
  await expect(form.getByText(/رقم الدور يُخصّص تلقائياً/)).toHaveCount(0);
  await expect(page.getByText('اختيار خدمة أو قالب للكشف', { exact: true })).toHaveCount(0);
  await expect(form.getByLabel('تاريخ الميلاد', { exact: true })).toHaveCount(0);
  await form.getByLabel('الاسم الكامل', { exact: true }).fill('مراجع جديد اصطناعي');
  await form.getByLabel('رقم الهاتف', { exact: true }).fill('07000000000');
  await form.getByLabel('العمر', { exact: true }).fill('8');
  await form.getByLabel('وحدة العمر', { exact: true }).selectOption('months');
  await form.getByLabel('الجنس', { exact: true }).selectOption('male');
  await form.getByLabel('الحالة الاجتماعية', { exact: true }).selectOption('single');
  await form.getByLabel('الحالة المهنية', { exact: true }).selectOption('student');
  await form.getByLabel('العنوان', { exact: true }).fill('بغداد — عنوان اصطناعي');
  await form.getByLabel('ملاحظات التسجيل (اختياري)', { exact: true }).fill('تسجيل اصطناعي');
  await form.getByRole('button', { name: 'موعد محدد', exact: true }).click();
  await form.getByLabel('وقت الموعد', { exact: true }).fill('18:30');
  await form.getByLabel('سعر الكشفية (د.ع)', { exact: true }).fill('25000');
  const paymentMethod = form.getByRole('combobox', { name: 'طريقة الدفع', exact: true });
  await expect(paymentMethod).toHaveValue('cash');
  await paymentMethod.selectOption('card');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath('registration-before-save.png'), fullPage: true });
  expect(
    await form.locator('form').evaluate((f: HTMLFormElement) =>
      Array.from(f.elements)
        .filter((e: any) => e.willValidate && !e.validity.valid)
        .map((e: any) => ({ name: e.name, message: e.validationMessage })),
    ),
  ).toEqual([]);
  const savedResponse = page.waitForResponse(
    (r) => r.url().endsWith('/reception-bookings') && r.request().method() === 'POST',
    { timeout: 10000 },
  );
  await form.getByRole('button', { name: 'حفظ المريض وتأكيد الحجز', exact: true }).click();
  const response = await savedResponse;
  expect(response.status()).toBe(201);
  const saved = await response.json();
  expect(saved.patient.ageUnit).toBe('months');
  expect(saved.status).toBe('booked');
  expect(saved.consultationFee).toBe(25000);
  expect(saved.consultationPaymentMethod).toBe('card');
  await expect(page.locator('.reception-table tbody')).toContainText('مراجع جديد اصطناعي');
  await expect(page.locator('.reception-table tbody')).toContainText('بانتظار الحضور');
  await previewTicket.click();
  const ticket = page.getByRole('dialog', { name: 'معاينة تذكرة الحجز', exact: true });
  await expect(ticket).toContainText('مراجع جديد اصطناعي');
  await expect(ticket).toContainText('18:30');
  await expect(ticket.getByRole('img', { name: 'رمز QR للحجز' })).toBeVisible();
  const href = await ticket
    .getByRole('link', { name: 'فتح الحجز في جدول المراجعين' })
    .getAttribute('href');
  const ticketUrl = new URL(href!);
  expect(ticketUrl.origin).toBe(baseURL);
  expect(Object.fromEntries(ticketUrl.searchParams)).toEqual({
    org,
    branch,
    view: 'queue',
    day: saved.day,
    entry: saved.id,
  });
  if (info.project.name === 'desktop') {
    for (const width of ['58mm', '80mm']) {
      await page.pdf({
        path: info.outputPath(`booking-ticket-${width}.pdf`),
        width,
        height: '105mm',
      });
    }
  }
  await page.keyboard.press('Escape');
  await expect(ticket).toHaveCount(0);
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.ticketPrint = 'called';
    };
  });
  await printTicket.click();
  await expect(ticket).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-ticket-print', 'called');
  await ticket.getByRole('button', { name: 'إغلاق', exact: true }).click();
  if (info.project.name === 'desktop') {
    const scan = await page.context().newPage();
    await scan.goto(ticketUrl.href);
    await expect(scan.locator('.reception-table tbody tr')).toHaveCount(1);
    await expect(scan.locator('.reception-table tbody')).toContainText(saved.patient.name);
    await scan.close();
    const guest = await browser.newPage();
    await guest.goto(ticketUrl.href);
    await expect(guest).toHaveURL(/\/login(?:[/?#]|$)/);
    await guest.close();
  }
  for (let i = 0; i < 11; i++)
    expect(
      (
        await page.request.post(root + '/reception-bookings', {
          headers,
          data: {
            requestKey: randomUUID(),
            patient: { name: 'مراجع اصطناعي ' + i, phone: '07000000000' },
            booking: { day: baghdadDay(), walkIn: i < 2 },
          },
        })
      ).status(),
    ).toBe(201);
  await page.reload();
  await expect(page.locator('.reception-table tbody tr')).toHaveCount(10);
  await expect(page.locator('.reception-pagination')).toContainText('١٢');
  await page.getByRole('button', { name: 'تحميل المزيد', exact: true }).click();
  await expect(page.locator('.reception-table tbody tr')).toHaveCount(12);
  await page.getByLabel('حالة الحجز', { exact: true }).selectOption('arrived');
  await expect(page.locator('.reception-table tbody tr')).toHaveCount(2);
  const arrivedRows = page.locator('.reception-table tbody');
  await expect(arrivedRows.getByRole('button', { name: 'بدء الكشف', exact: true })).toHaveCount(0);
  await expect(
    arrivedRows.getByRole('button', { name: 'نداء', exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'بدء كشف التالي', exact: true })).toHaveCount(0);
  await expect(page.locator('.reception-stats')).toContainText('الحجوزات المطابقة');
  await page.getByLabel('حالة الحجز', { exact: true }).selectOption('');
  await page.getByLabel('ابحث في قائمة المراجعين', { exact: true }).fill('مراجع جديد اصطناعي');
  await expect(page.locator('.reception-table tbody tr')).toHaveCount(1);
  await page
    .locator('.reception-table')
    .getByRole('button', { name: 'تسجيل الوصول', exact: true })
    .click();
  await expect(page.locator('.reception-table tbody')).toContainText('بانتظار الكشف');
  await expect(
    page.locator('.reception-table').getByRole('button', { name: 'تسجيل الوصول', exact: true }),
  ).toHaveCount(0);
  await page.getByLabel('ابحث في قائمة المراجعين', { exact: true }).fill('');
  const booking = page.locator('.reception-booking');
  await booking.getByRole('button', { name: 'مريض جديد', exact: true }).click();
  for (const theme of ['light', 'dark', 'glass', 'glass-dark'] as const) {
    await setTheme(page, theme);
    const root = page.locator('html');
    await expect(root).toHaveCSS('overscroll-behavior-y', 'none');
    await expect(page.locator('body')).toHaveCSS('overscroll-behavior-y', 'none');
    if (theme.startsWith('glass')) {
      await expect(root).toHaveCSS('background-attachment', /^fixed(?:, fixed)*$/);
      await expect(page.locator('body')).toHaveCSS('background-image', 'none');
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    const top = await page
      .locator('.global-theme')
      .evaluate((el) => el.getBoundingClientRect().top);
    await page.evaluate(() => window.scrollTo(0, 150));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const scrolledTop = await page
      .locator('.global-theme')
      .evaluate((el) => el.getBoundingClientRect().top);
    expect(Math.abs(scrolledTop - top)).toBeLessThanOrEqual(2);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: info.outputPath('schedule-' + theme + '.png'), fullPage: true });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page
      .locator('.reception-booking')
      .getByRole('button', { name: 'مريض جديد', exact: true })
      .click();
  }
  if (info.project.name === 'desktop') {
    const dimensions = await page.locator('.clinic-sidebar').boundingBox();
    expect(dimensions!.y).toBeLessThan(16);
    expect(dimensions!.height).toBeGreaterThan(670);
    const rows = await page.locator('.reception-table tbody tr').count();
    expect(rows).toBe(10);
  }
  // Real invitation grants receptionist operations while preserving server clinical restrictions.
  const reception = await browser.newContext({
    baseURL,
    viewport:
      info.project.name === 'mobile' ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
  });
  const username = 'reception-secretary-' + suffix;
  expect(
    (
      await reception.request.post('/api/auth/signup', {
        headers,
        data: { name: 'سكرتير اصطناعي', username, password },
      })
    ).status(),
  ).toBe(201);
  const roles = await (await page.request.get(`/api/organizations/${org}/roles`)).json();
  const invitation = await (
    await page.request.post(`/api/organizations/${org}/invitations`, {
      headers,
      data: {
        username,
        roleId: roles.find((r: any) => r.systemKey === 'receptionist').id,
        organizationWide: false,
        branchIds: [branch],
      },
    })
  ).json();
  expect(
    (
      await reception.request.post('/api/invitations/accept', {
        headers,
        data: { token: invitation.token },
      })
    ).status(),
  ).toBe(201);
  const secretary = await reception.newPage();
  await secretary.goto('/clinic?view=work');
  await expect(
    secretary.getByRole('heading', { name: 'جدول المراجعين', level: 1, exact: true }),
  ).toBeVisible();
  await secretary.goto('/clinic');
  await expect(
    secretary.getByRole('heading', { name: 'جدول المراجعين', level: 1, exact: true }),
  ).toBeVisible();
  await expect(secretary.locator('.reception-table tbody tr')).toHaveCount(10);
  await expect(secretary.getByRole('button', { name: 'مريض جديد', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    secretary.getByRole('button', { name: 'دور بالتسلسل', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    secretary.locator('.clinic-sidebar').getByRole('button', { name: 'التقارير', exact: true }),
  ).toHaveCount(0);
  await expect(secretary.getByRole('button', { name: 'بدء الكشف', exact: true })).toHaveCount(0);
  expect(
    (
      await reception.request.post(`${root}/queue/${saved.id}/start`, { headers, data: {} })
    ).status(),
  ).toBe(403);
  expect((await reception.request.get(root + '/visits')).status()).toBe(403);
  const dayFilter = secretary.getByLabel('يوم جدول المراجعين', { exact: true });
  await dayFilter.fill(addDays(baghdadDay(), 1));
  await expect(secretary.locator('.reception-table tbody tr')).toHaveCount(0);
  await expect(secretary.locator('.reception-stats strong').first()).toHaveText('٠');
  await dayFilter.fill(baghdadDay());
  for (const name of ['مراجع اصطناعي 0', 'مراجع اصطناعي 1']) {
    const row = secretary.getByRole('row').filter({ hasText: new RegExp(name + '(?![0-9])') });
    await row.getByRole('button', { name: 'نداء', exact: true }).click();
    await expect(row).toContainText('تم النداء');
  }
  const popup = secretary.waitForEvent('popup');
  await secretary.getByRole('link', { name: 'شاشة الانتظار', exact: true }).click();
  const screen = await popup;
  await expect(screen.locator('.waiting-person.called')).toHaveCount(2);
  await page.goto('/clinic');
  await expect(
    page.getByRole('heading', { name: 'مساحة العمل', level: 1, exact: true }),
  ).toBeVisible();
  await page.getByTitle('مراجع اصطناعي 0', { exact: true }).click();
  await expect(page.getByRole('heading', { name: /^الزيارة الحالية —/ })).toBeVisible();
  await expect(screen.locator('.waiting-person.current')).toContainText('مراجع اصطناعي 0', {
    timeout: 15000,
  });
  await expect(screen.locator('.waiting-person.called')).toContainText('مراجع اصطناعي 1');
  await screen.close();
  await page.goto('/clinic?view=queue');
  await expect(page.locator('.reception-table tbody')).toContainText('قيد الكشف');
  await expect(page.getByRole('button', { name: 'فتح الكشف الحالي', exact: true })).toHaveCount(0);
  await secretary.screenshot({ path: info.outputPath('secretary-schedule.png'), fullPage: true });
  await reception.close();

  const started = await page.request.post(`${root}/queue/${saved.id}/start`, { headers, data: {} });
  expect(started.status()).toBe(201);
  const visit = await started.json();
  expect(visit.fee).toBe(25000);
  const draft = await page.request.patch(`${root}/visits/${visit.id}`, {
    headers,
    data: {
      version: visit.version,
      reason: 'سبب تجريبي',
      examination: 'فحص تجريبي',
      diagnosis: 'تشخيص تجريبي',
      plan: 'خطة تجريبية',
      prescription: '',
      followUpPeriod: '',
      followUpDay: null,
      materials: [],
    },
  });
  expect(draft.status()).toBe(200);
  expect(
    (
      await page.request.post(`${root}/visits/${visit.id}/complete`, {
        headers,
        data: { version: (await draft.json()).version },
      })
    ).status(),
  ).toBe(201);
  await page.goto('/clinic?view=accounts');
  await page
    .getByRole('row', { name: /مراجع جديد اصطناعي/ })
    .getByRole('button', { name: 'دفعة / خصم', exact: true })
    .click();
  await expect(page.locator('select[name="method"]')).toHaveValue('card');
  await expect(page.getByLabel('المبلغ المقبوض بالدينار', { exact: true })).toHaveValue('25000');
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.paymentPrinted = 'yes';
    };
  });
  await page.getByRole('button', { name: 'تسجيل الدفعة', exact: true }).click();
  const paid = page.getByRole('dialog', { name: 'معاينة الوصل', exact: true });
  await expect(paid.getByRole('img', { name: 'رمز QR للحجز' })).toBeVisible();
  await expect(paid).toContainText('18:30');
  await expect(page.locator('body')).toHaveAttribute('data-payment-printed', 'yes');

  await page.goto('/clinic?view=queue');
  await form.getByLabel('الاسم الكامل', { exact: true }).fill('مراجع تسلسل اصطناعي');
  await form.getByLabel('رقم الهاتف', { exact: true }).fill('07000000001');
  await form.getByRole('button', { name: 'حفظ المريض وتأكيد الحجز', exact: true }).click();
  await page.getByLabel('ابحث في قائمة المراجعين', { exact: true }).fill('مراجع تسلسل اصطناعي');
  const queueBooking = page.getByRole('row').filter({ hasText: 'مراجع تسلسل اصطناعي' });
  await expect(queueBooking).toContainText('بانتظار الحضور');
  await queueBooking.getByRole('button', { name: 'تسجيل الوصول', exact: true }).click();
  await expect(queueBooking).toContainText('بانتظار الكشف');
  await previewTicket.click();
  await expect(ticket.locator('.booking-ticket')).toContainText('مراجع تسلسل اصطناعي');
  await expect(ticket.locator('.booking-ticket')).toContainText('دور بالتسلسل');
});
