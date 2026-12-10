import 'dotenv/config';
import { test, expect } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import { database } from '../../apps/api/src/database';
import { baghdadDay } from '../../packages/config/src/clinic-time';
import { specialtyTemplates } from '../../packages/contracts/src/specialty-templates';
import { provisionTestClient } from './client-fixture';
import { reportGo, openNotifications, reportStaff } from './clinic-report-fixture';
import { setTheme } from './theme-helper';

test('v1 complete synthetic clinic journey, scoped files, late result, receipts, audit and logout', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(150000);
  page.setDefaultTimeout(15000);
  const username = 'v1-synthetic-' + randomUUID(),
    password = randomBytes(6).toString('hex');
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  await provisionTestClient(
    page.context(),
    baseURL!,
    {
      name: 'طبيب تثبيت صناعي',
      username,
      password,
      organizationName: 'نسخة عرض صناعية V1',
      branchName: 'موقع أول صناعي',
    },
    false,
  );
  const db = database();
  let org: string;
  try {
    const owner = await db.user.findUniqueOrThrow({ where: { username } });
    const row = await db.organization.findFirstOrThrow({ where: { ownerAccountId: owner.id } });
    org = row.id;
    await db.organization.update({ where: { id: org }, data: { clinicMode: null } });
    await db.branch.updateMany({ where: { organizationId: org }, data: { clinicActive: false } });
  } finally {
    await db.$disconnect();
  }
  await page.goto('/login?system=ClinicOS');
  await page.getByLabel('اسم المستخدم', { exact: true }).fill(username);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(password);
  // Keyboard submission uses the same accessible form as pointer interaction.
  await page.getByLabel('كلمة المرور', { exact: true }).press('Enter');
  await page.getByRole('button', { name: 'إضافة عيادة', exact: true }).click();
  const add = page.getByRole('dialog');
  await add.getByLabel('اسم العيادة', { exact: true }).fill('عيادة تثبيت صناعية');
  await add.getByLabel('الموقع', { exact: true }).fill('بغداد — موقع صناعي');
  await add.getByRole('button', { name: 'حفظ العيادة', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'مساحة العمل', exact: true })).toBeVisible();
  const me = await (await page.request.get('/api/auth/me')).json();
  const workspace = me.workspaces.find((w: any) => w.id === org!);
  const branch = workspace.branches.find((b: any) => b.clinicActive !== false).id;
  const root = `/api/organizations/${org!}/clinic/${branch}`;
  const post = async (path: string, data: unknown) => {
    const r = await page.request.post(root + '/' + path, { headers, data });
    expect(r.status(), path + ': ' + (await r.text())).toBe(201);
    return r.json();
  };
  const patch = async (path: string, data: unknown) => {
    const r = await page.request.patch(root + '/' + path, { headers, data });
    expect(r.status(), path).toBe(200);
    return r.json();
  };
  const { clinicName, branchName, branchId, organizationId, ...profile } = await (
    await page.request.get(root + '/profile')
  ).json();
  await patch('profile', { ...profile, defaultFee: 25000, workdays: [0, 1, 2, 3, 4, 5, 6] });
  const roles = await (await page.request.get(`/api/organizations/${org!}/roles`)).json();
  const reception = await browser.newContext({ baseURL, viewport: page.viewportSize()! });
  try {
    const staffName = 'v1-secretary-' + randomUUID();
    expect(
      (
        await reception.request.post('/api/auth/signup', {
          headers,
          data: { name: 'سكرتير صناعي', username: staffName, password },
        })
      ).status(),
    ).toBe(201);
    const invite = await page.request.post(`/api/organizations/${org!}/invitations`, {
      headers,
      data: {
        username: staffName,
        roleId: roles.find((r: any) => r.systemKey === 'receptionist').id,
        organizationWide: false,
        branchIds: [branch],
      },
    });
    expect(invite.status()).toBe(201);
    expect(
      (
        await reception.request.post('/api/invitations/accept', {
          headers,
          data: { token: (await invite.json()).token },
        })
      ).status(),
    ).toBe(201);
    const rp = await reception.newPage();
    await rp.goto('/clinic');
    await rp.getByRole('button', { name: 'تسجيل مريض', exact: true }).click();
    await rp.getByLabel('اسم المريض', { exact: true }).fill('مراجع V1 صناعي فقط');
    await rp.getByLabel('رقم الهاتف', { exact: true }).fill('07000000000');
    await rp.getByLabel('العمر', { exact: true }).fill('35');
    await rp.getByRole('button', { name: 'حفظ بيانات المريض', exact: true }).click();
    await rp.getByRole('button', { name: 'حجز دور للمريض', exact: true }).click();
    await rp.getByRole('button', { name: 'دور بالتسلسل', exact: true }).click();
    await rp.getByRole('button', { name: 'تأكيد الحجز', exact: true }).click();
    const appointmentRow = rp.getByRole('row').filter({ hasText: 'مراجع V1 صناعي فقط' });
    await appointmentRow.getByRole('button', { name: 'تسجيل الوصول', exact: true }).click();
    await expect(appointmentRow).toContainText('بانتظار الكشف');
    const cardiac = specialtyTemplates.find((t) => t.code === 'cardiology')!;
    const assignment = await post('medical-forms/assignments', {
      versionId: cardiac.versionId,
      doctorId: me.user.id,
    });
    const queue = await (await page.request.get(root + '/queue')).json();
    await post('queue/' + queue.next.id + '/start', { formAssignmentId: assignment.id });
    await reportGo(page, 'مساحة العمل');
    await page.getByTitle('مراجع V1 صناعي فقط', { exact: true }).click();
    const form = page.locator('.dynamic-medical-form');
    await form.getByLabel('سبب الزيارة', { exact: true }).fill('مراجعة قلب صناعية');
    await form
      .getByLabel('ECG — وصف تخطيط القلب', { exact: true })
      .fill('وصف صناعي بدون استنتاج طبي');
    await expect(form.getByText('تم الحفظ', { exact: true })).toBeVisible();
    const current = (await (await page.request.get(root + '/queue')).json()).current;
    const visit = current.visit,
      url = 'visits/' + visit.id;
    await page.getByRole('button', { name: 'إضافة دواء', exact: true }).click();
    for (const [label, value] of Object.entries({
      'اسم الدواء 1': 'دواء صناعي',
      'الشكل الدوائي 1': 'شكل مسجل',
      'التركيز 1': 'تركيز مسجل',
      'الجرعة المكتوبة من الطبيب 1': 'نص صناعي للطبيب',
      'التكرار 1': 'نص مسجل',
      'المدة 1': 'مدة مسجلة',
      'التعليمات 1': 'بيانات عرض فقط',
    }))
      await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByRole('button', { name: 'حفظ الوصفة المنظمة', exact: true }).click();
    await expect(page.getByText('تم حفظ الوصفة', { exact: true })).toBeVisible();
    const order = await post(url + '/orders', {
      requestKey: randomUUID(),
      kind: 'lab',
      title: 'فحص V1 صناعي',
      details: 'تفاصيل سريرية محمية',
    });
    await patch(url + '/orders/' + order.id + '/status', {
      requestKey: randomUUID(),
      revision: 0,
      status: 'requested',
      comment: '',
    });
    await page.reload();
    await reportGo(page, 'مساحة العمل');
    await page.getByRole('button', { name: 'إنهاء الزيارة', exact: true }).click();
    await expect(page.getByText('أصل الوصفة المحفوظ', { exact: true })).toBeVisible();
    const file = await post('patients/' + current.patient.id + '/attachments', {
      requestKey: randomUUID(),
      filename: 'synthetic-v1.pdf',
      mime: 'application/pdf',
      contentBase64: Buffer.from('%PDF-1.4\nSynthetic V1 only').toString('base64'),
    });
    await post(url + '/orders/' + order.id + '/results', {
      requestKey: randomUUID(),
      revision: 1,
      text: 'نتيجة V1 بعد إكمال الزيارة',
      attachmentId: file.id,
      comment: 'تعليق صناعي',
    });
    const receipt = {
      requestKey: randomUUID(),
      amount: 10000,
      method: 'cash',
      receivedOn: baghdadDay(),
    };
    await post(url + '/payments', receipt);
    await post(url + '/payments', receipt);
    const expense = await post('expenses', {
      requestKey: randomUUID(),
      description: 'مصروف صناعي V1',
      category: 'other',
      amount: 5000,
      dueOn: baghdadDay(),
    });
    await post('expenses/' + expense.id + '/payments', {
      requestKey: randomUUID(),
      amount: 2000,
      method: 'cash',
      paidOn: baghdadDay(),
    });
    const reportURL = root + `/reports?from=${baghdadDay()}&to=${baghdadDay()}&method=cash`;
    const report = await (await page.request.get(reportURL)).json();
    expect(report.financial.received).toBe(10000);
    expect(report.financial.paid).toBe(2000);
    expect(report.financial.net).toBe(8000);
    const csv = await page.request.get(
      root +
        `/reports/export.csv?from=${baghdadDay()}&to=${baghdadDay()}&method=cash&kind=cashflow`,
    );
    expect(csv.status()).toBe(200);
    expect(await csv.text()).toContain('10000');
    const backup = await page.request.post(`/api/organizations/${org!}/export`, {
      headers,
      data: {},
    });
    expect(backup.status()).toBe(201);
    const exportedFile = (await backup.json()).tables.clinicalAttachment.find(
      (f: any) => f.id === file.id,
    );
    expect(exportedFile.contentBase64).toBe(
      Buffer.from('%PDF-1.4\nSynthetic V1 only').toString('base64'),
    );
    for (const suffix of ['/prescription/print', '/medical-form', '/orders'])
      expect((await reception.request.get(root + '/' + url + suffix)).status()).toBe(403);
    expect((await reception.request.get(root + '/attachments/' + file.id)).status()).toBe(403);
    const d = database();
    let second: string;
    try {
      second = (
        await d.branch.create({
          data: { organizationId: org!, name: 'فرع منع صناعي', address: 'بغداد' },
        })
      ).id;
    } finally {
      await d.$disconnect();
    }
    const otherBranch = await reportStaff(browser, baseURL!, org!, second, 'doctor');
    try {
      expect((await otherBranch.request.get(root + '/' + url + '/orders')).status()).toBe(403);
      expect((await otherBranch.request.get(root + '/attachments/' + file.id)).status()).toBe(403);
    } finally {
      await otherBranch.close();
    }
    await reportGo(page, 'نظرة عامة');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/Cairo/i);
    for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
      await setTheme(page, theme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
        false,
      );
      await page.screenshot({
        path: info.outputPath('v1-overview-' + theme + '.png'),
        fullPage: true,
      });
    }
    await openNotifications(page);
    await page.getByLabel('نوع الإشعار', { exact: true }).selectOption('clinical');
    await expect(page.locator('.clinic-notification')).toHaveCount(1);
    await page.getByRole('button', { name: 'تحديث الإشعارات', exact: true }).click();
    await expect(page.locator('.clinic-notification')).toHaveCount(1);
    await page.screenshot({ path: info.outputPath('v1-notification.png'), fullPage: true });
    await page.getByRole('button', { name: 'فتح الزيارة والنتيجة', exact: true }).click();
    await expect(page.getByText('نتيجة V1 بعد إكمال الزيارة', { exact: true })).toBeVisible();
    const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
    if (await menu.isVisible()) await menu.click();
    await page.locator('.workspace-sidebar-account > summary').click();
    await page.getByRole('button', { name: 'تسجيل الخروج', exact: true }).click();
    await expect(page.getByLabel('اسم المستخدم', { exact: true })).toBeVisible();
    expect((await page.request.get(root + '/' + url + '/orders')).status()).toBe(401);
  } finally {
    await reception.close();
  }
});
