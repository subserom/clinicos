import 'dotenv/config';
import { test, expect } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { reportStaff, reportGo, openNotifications } from './clinic-report-fixture';
import { baghdadDay, addDays } from '../../packages/config/src/clinic-time';
import { setTheme } from './theme-helper';
async function fixture(page: any, baseURL: string) {
  const headers = { Origin: baseURL, 'X-Clinicos-CSRF': '1' };
  await provisionTestClient(page.context(), baseURL, {
    name: 'طبيب تقارير صناعي',
    username: 'report-browser-' + randomUUID(),
    password: randomBytes(6).toString('hex'),
    organizationName: 'عيادة التقارير الصناعية',
    branchName: 'الموقع الصناعي',
  });
  const me = await (await page.request.get('/api/auth/me')).json(),
    org = me.workspaces[0].id,
    branch = me.workspaces[0].branches[0].id,
    root = `/api/organizations/${org}/clinic/${branch}`;
  const post = async (path: string, data: unknown) => {
      const r = await page.request.post(root + '/' + path, { headers, data });
      expect(r.status(), path).toBe(201);
      return r.json();
    },
    patch = async (path: string, data: unknown) => {
      const r = await page.request.patch(root + '/' + path, { headers, data });
      expect(r.status(), path).toBe(200);
      return r.json();
    };
  const { clinicName, branchName, branchId, organizationId, ...profile } = await (
    await page.request.get(root + '/profile')
  ).json();
  await patch('profile', { ...profile, defaultFee: 25000, workdays: [0, 1, 2, 3, 4, 5, 6] });
  const visit = async (patient: any, mental = false) => {
    const q = await post('queue', { patientId: patient.id, day: baghdadDay(), walkIn: true }),
      assignment = mental
        ? await post('medical-forms/assignments', {
            versionId: '00000000-0000-4000-8000-000000001217',
          })
        : null,
      v = await post(
        'queue/' + q.id + '/start',
        assignment ? { formAssignmentId: assignment.id } : {},
      ),
      d = await patch('visits/' + v.id, {
        version: 0,
        reason: 'زيارة صناعية للتقرير',
        examination: '',
        diagnosis: '',
        plan: '',
        prescription: 'وصفة نصية صناعية',
        followUpPeriod: '',
        followUpDay: null,
        materials: [],
      });
    await post('visits/' + v.id + '/complete', { version: d.version });
    return v;
  };
  return { headers, org, branch, root, post, patch, visit };
}
test('overview/report filters reconcile cash, partial payments, patient counts and safe CSV; notifications persist', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  page.setDefaultTimeout(12000);
  const x = await fixture(page, baseURL!),
    today = baghdadDay(),
    yesterday = addDays(today, -1),
    patient = await x.post('patients', { name: '=1+1 صناعي', phone: '07000000000' }),
    first = await x.visit(patient);
  await x.post('visits/' + first.id + '/payments', {
    requestKey: randomUUID(),
    amount: 10000,
    receivedOn: yesterday,
    method: 'cash',
  });
  await x.post('visits/' + first.id + '/payments', {
    requestKey: randomUUID(),
    amount: 5000,
    receivedOn: today,
    method: 'card',
  });
  const second = await x.visit(patient);
  await x.post('visits/' + second.id + '/payments', {
    requestKey: randomUUID(),
    amount: 5000,
    receivedOn: today,
    method: 'cash',
  });
  const expense = await x.post('expenses', {
    requestKey: randomUUID(),
    description: '@SUM(1,1) صناعي',
    category: 'other',
    amount: 10000,
    dueOn: today,
  });
  await x.post('expenses/' + expense.id + '/payments', {
    requestKey: randomUUID(),
    amount: 2000,
    paidOn: yesterday,
    method: 'cash',
  });
  await x.post('expenses/' + expense.id + '/payments', {
    requestKey: randomUUID(),
    amount: 3000,
    paidOn: today,
    method: 'card',
  });
  await x.post('expenses/' + expense.id + '/payments', {
    requestKey: randomUUID(),
    amount: 1000,
    paidOn: today,
  });
  await page.goto('/clinic');
  await reportGo(page, 'نظرة عامة');
  await expect(
    page
      .getByRole('heading', { name: 'زيارات مكتملة اليوم', exact: true })
      .locator('..')
      .locator('..'),
  ).toContainText('٢');
  await expect(
    page.getByRole('heading', { name: 'مرضى فريدون في الفترة', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'المقبوض اليوم', exact: true }).locator('..').locator('..'),
  ).toContainText('١٠٬٠٠٠');
  await expect(page.getByLabel('بداية فترة التقرير', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'قائمة انتظار اليوم' })).toBeVisible();
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    await page.screenshot({ path: info.outputPath('overview-' + theme + '.png'), fullPage: true });
  }
  const one = await (await page.request.get(x.root + `/reports?from=${today}&to=${today}`)).json();
  expect(one.financial).toMatchObject({
    received: 10000,
    paid: 4000,
    net: 6000,
    patientDebt: 30000,
    clinicDebt: 4000,
    unrecordedPaid: 1000,
  });
  expect(one.activity).toMatchObject({
    completedVisits: 2,
    uniquePatients: 1,
    newPatients: 1,
    returningPatients: 0,
    returnVisits: 1,
  });
  await page.getByRole('button', { name: 'فتح التقارير والتصدير', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'قائمة انتظار اليوم' })).toHaveCount(0);
  await page.getByLabel('بداية فترة التقرير', { exact: true }).fill(today);
  await page.getByLabel('نهاية فترة التقرير', { exact: true }).fill(today);
  await page.getByLabel('طريقة دفع التقرير', { exact: true }).selectOption('card');
  await page.getByRole('button', { name: 'تطبيق فلاتر التقرير', exact: true }).click();
  await expect(
    page
      .getByRole('heading', { name: 'المقبوض في الفترة', exact: true })
      .locator('..')
      .locator('..'),
  ).toContainText('٥٬٠٠٠');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'تصدير CSV مطابق للتقرير', exact: true }).click();
  const file = await download,
    stream = await file.createReadStream();
  let csv = '';
  for await (const part of stream!) csv += part.toString('utf8');
  expect(csv).toContain("'=1+1 صناعي");
  expect(csv).toContain("'@SUM(1,1) صناعي");
  expect(csv).toContain('بطاقة');
  expect(csv).not.toContain('نقداً');
  expect(csv.split('\r\n').filter(Boolean)).toHaveLength(3);
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    await page.screenshot({ path: info.outputPath('reports-' + theme + '.png'), fullPage: true });
  }
  await page.getByLabel('بداية فترة التقرير', { exact: true }).fill(yesterday);
  await page.getByLabel('نهاية فترة التقرير', { exact: true }).fill(yesterday);
  await page.getByLabel('طريقة دفع التقرير', { exact: true }).selectOption('all');
  await page.getByRole('button', { name: 'تطبيق فلاتر التقرير', exact: true }).click();
  await expect(
    page
      .getByRole('heading', { name: 'زيارات مكتملة في الفترة', exact: true })
      .locator('..')
      .locator('..'),
  ).toContainText('٠');
  await expect(
    page
      .getByRole('heading', { name: 'المقبوض في الفترة', exact: true })
      .locator('..')
      .locator('..'),
  ).toContainText('١٠٬٠٠٠');
  const row = await x.post('visits/' + second.id + '/orders', {
    requestKey: randomUUID(),
    kind: 'lab',
    title: 'فحص التقرير الصناعي',
    details: 'تفاصيل سريرية صناعية',
  });
  await x.patch('visits/' + second.id + '/orders/' + row.id + '/status', {
    requestKey: randomUUID(),
    revision: 0,
    status: 'requested',
    comment: '',
  });
  const before = await (await page.request.get(x.root + '/notifications?category=clinical')).json();
  expect(before.rows).toHaveLength(0);
  await x.post('visits/' + second.id + '/orders/' + row.id + '/results', {
    requestKey: randomUUID(),
    revision: 1,
    text: 'نتيجة صناعية بعد إكمال الزيارة',
    attachmentId: null,
    comment: 'تعليق صناعي',
  });
  await openNotifications(page);
  const bellCount = page.locator('.clinic-notification-count');
  await expect(bellCount).toBeVisible();
  await page.getByLabel('نوع الإشعار', { exact: true }).selectOption('clinical');
  const notice = page.locator('.clinic-notification');
  await expect(notice).toHaveCount(1);
  await expect(notice.getByRole('heading', { name: /^نتيجة فحص جديدة —/ })).toBeVisible();
  await page.getByRole('button', { name: 'تحديث الإشعارات', exact: true }).click();
  await expect(notice).toHaveCount(1);
  const unreadBefore = (
    await (await page.request.get(x.root + '/notifications?status=unread&limit=1')).json()
  ).unread;
  await notice.getByRole('button', { name: 'فتح الزيارة والنتيجة', exact: true }).click();
  await expect(
    page.getByRole('dialog').getByText('نتيجة صناعية بعد إكمال الزيارة', { exact: true }),
  ).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'إغلاق', exact: true }).click();
  await openNotifications(page);
  await page.getByLabel('نوع الإشعار', { exact: true }).selectOption('clinical');
  if (unreadBefore === 1) await expect(bellCount).toHaveCount(0);
  else await expect(bellCount).toHaveText(new Intl.NumberFormat('ar-IQ').format(unreadBefore - 1));
  await expect(notice.getByText('مقروء', { exact: true })).toBeVisible();
  await notice.getByRole('button', { name: 'أرشفة الإشعار', exact: true }).click();
  await expect(notice).toHaveCount(0);
  await page.getByLabel('حالة إشعاراتي', { exact: true }).selectOption('archived');
  await expect(notice).toHaveCount(1);
  await page.reload();
  await openNotifications(page);
  await page.getByLabel('نوع الإشعار', { exact: true }).selectOption('clinical');
  await page.getByLabel('حالة إشعاراتي', { exact: true }).selectOption('archived');
  await expect(notice.getByText('مؤرشف', { exact: true })).toBeVisible();
  const archived = (
    await (
      await page.request.get(x.root + '/notifications?category=clinical&status=archived')
    ).json()
  ).rows[0];
  expect(archived.readAt).toBeTruthy();
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    await page.screenshot({
      path: info.outputPath('notifications-' + theme + '.png'),
      fullPage: true,
    });
  }
  await notice.getByRole('button', { name: 'فتح الزيارة والنتيجة', exact: true }).click();
  await expect(page.getByText('نتيجة صناعية بعد إكمال الزيارة', { exact: true })).toBeVisible();
});
test('reception sees only administrative notices; psychiatric results stay absent from notices, links, reports and CSV', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(90000);
  const x = await fixture(page, baseURL!),
    ordinary = await x.post('patients', { name: 'مراجع إداري صناعي', phone: '07000000000' }),
    privatePatient = await x.post('patients', {
      name: 'مراجع نفسي صناعي محمي',
      phone: '07000000001',
    }),
    normal = await x.visit(ordinary),
    mental = await x.visit(privatePatient, true),
    orders = [];
  for (const v of [normal, mental]) {
    const row = await x.post('visits/' + v.id + '/orders', {
      requestKey: randomUUID(),
      kind: 'lab',
      title: v === mental ? 'اسم فحص نفسي سري' : 'اسم فحص سريري',
      details: 'تفاصيل لا تعرض للاستقبال',
    });
    await x.patch('visits/' + v.id + '/orders/' + row.id + '/status', {
      requestKey: randomUUID(),
      revision: 0,
      status: 'requested',
      comment: '',
    });
    await x.post('visits/' + v.id + '/orders/' + row.id + '/results', {
      requestKey: randomUUID(),
      revision: 1,
      text: v === mental ? 'نتيجة نفسية ممنوعة للاستقبال' : 'نتيجة عادية خاصة بالطبيب',
      attachmentId: null,
      comment: '',
    });
    orders.push(row);
  }
  const reception = await reportStaff(browser, baseURL!, x.org, x.branch),
    secondReception = await reportStaff(browser, baseURL!, x.org, x.branch),
    doctor = await reportStaff(browser, baseURL!, x.org, x.branch, 'doctor');
  try {
    const rp = await reception.newPage();
    await rp.setViewportSize(
      info.project.name === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 },
    );
    await rp.goto('/clinic');
    await openNotifications(rp);
    const notices = rp.locator('.clinic-notification');
    await expect(notices).toHaveCount(1);
    await expect(notices).toContainText('طلب فحص معتمد للمتابعة الإدارية');
    await expect(rp.getByText('مراجع نفسي صناعي محمي', { exact: true })).toHaveCount(0);
    await notices.getByRole('button', { name: 'تحديد كمقروء', exact: true }).click();
    await expect(notices.getByText('مقروء', { exact: true })).toBeVisible();
    const another = await (await secondReception.request.get(x.root + '/notifications')).json();
    expect(another.rows[0].readAt).toBeNull();
    await notices.getByRole('button', { name: 'فتح المتابعة الإدارية', exact: true }).click();
    await expect(
      rp.getByRole('dialog', { name: 'متابعة الطلبات إدارياً', exact: true }),
    ).toBeVisible();
    await expect(rp.getByText('نتيجة عادية خاصة بالطبيب', { exact: true })).toHaveCount(0);
    await expect(rp.getByText('اسم فحص سريري', { exact: true })).toHaveCount(0);
    await rp.getByRole('button', { name: 'إغلاق المتابعة الإدارية', exact: true }).click();
    await rp.screenshot({ path: info.outputPath('notifications-reception.png'), fullPage: true });
    const today = baghdadDay(),
      url = x.root + `/reports/export.csv?from=${today}&to=${today}&kind=visits`;
    expect((await reception.request.get(url)).status()).toBe(403);
    const data = await (
      await doctor.request.get(x.root + `/reports?from=${today}&to=${today}`)
    ).json();
    expect(data.activity.completedVisits).toBe(1);
    expect(JSON.stringify(data)).not.toContain(mental.id);
    const out = await doctor.request.get(url);
    expect(out.status()).toBe(200);
    expect(await out.text()).not.toContain(mental.id);
    expect(await out.text()).not.toContain('مراجع نفسي صناعي محمي');
    const ownerNotices = await (await page.request.get(x.root + '/notifications')).json(),
      secret = ownerNotices.rows.find(
        (r: any) => r.kind === 'clinical_result' && r.orderId === orders[1].id,
      );
    expect(secret).toBeTruthy();
    for (const ctx of [reception, doctor]) {
      expect(
        (
          await ctx.request.patch(x.root + '/notifications/' + secret.id, {
            headers: x.headers,
            data: { read: true },
          })
        ).status(),
      ).toBe(404);
      expect((await ctx.request.get(x.root + '/visits/' + mental.id + '/orders')).status()).toBe(
        403,
      );
    }
    const visible = await (await doctor.request.get(x.root + '/notifications')).json();
    expect(visible.rows.some((r: any) => r.orderId === orders[1].id)).toBe(false);
  } finally {
    await reception.close();
    await secondReception.close();
    await doctor.close();
  }
});
