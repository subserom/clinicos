import 'dotenv/config';
import { test, expect, type Page } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { baghdadDay } from '../../packages/config/src/clinic-time';
import { setTheme } from './theme-helper';
async function go(page: Page, label: string) {
  const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.locator('.clinic-sidebar').getByRole('button', { name: label, exact: true }).click();
}
test('structured prescription, offline/conflicting drafts, late result and original legacy print', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(150000);
  page.setDefaultTimeout(12000);
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب الوصفة الصناعية',
    username: 'documents-' + randomUUID(),
    password: randomBytes(6).toString('hex'),
    organizationName: 'عيادة الوصفة الصناعية',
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
  };
  const patch = async (path: string, data: unknown) => {
    const r = await page.request.patch(root + '/' + path, { headers, data });
    expect(r.status(), path).toBe(200);
    return r.json();
  };
  const { clinicName, branchName, branchId, organizationId, ...profile } = await (
    await page.request.get(root + '/profile')
  ).json();
  await patch('profile', { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] });
  const oldPatient = await post('patients', {
    name: 'مراجع وصفة قديمة صناعي',
    phone: '07000000000',
  });
  const oldQueue = await post('queue', {
    patientId: oldPatient.id,
    day: baghdadDay(),
    walkIn: true,
  });
  const old = await post('queue/' + oldQueue.id + '/start', {});
  const legacy = 'وصفة نصية قديمة محفوظة بدون تحويل';
  const oldSaved = await patch('visits/' + old.id, {
    version: 0,
    reason: 'مراجعة صناعية قديمة',
    examination: '',
    diagnosis: '',
    plan: '',
    prescription: legacy,
    followUpPeriod: '',
    followUpDay: null,
    materials: [],
  });
  await post('visits/' + old.id + '/complete', { version: oldSaved.version });
  const patient = await post('patients', {
    name: 'مراجع الوصفة والنتيجة الصناعي',
    phone: '07000000001',
    sex: 'female',
    ageValue: 36,
    ageUnit: 'years',
  });
  const q = await post('queue', { patientId: patient.id, day: baghdadDay(), walkIn: true });
  const visit = await post('queue/' + q.id + '/start', {});
  const url = 'visits/' + visit.id;
  await page.goto('/clinic');
  await go(page, 'مساحة العمل');
  await page.getByLabel('سبب الزيارة', { exact: true }).fill('كشف صناعي للوصفة والطلبات');
  await page.getByRole('button', { name: 'إضافة دواء', exact: true }).click();
  const values = {
    'اسم الدواء 1': 'دواء صناعي للمعاينة',
    'الشكل الدوائي 1': 'شكل دوائي مسجل',
    'التركيز 1': 'تركيز مسجل',
    'الجرعة المكتوبة من الطبيب 1': 'جرعة صناعية كتبها الطبيب',
    'التكرار 1': 'حسب النص المسجل',
    'المدة 1': 'مدة مسجلة',
    'التعليمات 1': 'تعليمات صناعية بدون اقتراح آلي',
  };
  for (const [label, value] of Object.entries(values))
    await page.getByLabel(label, { exact: true }).fill(value);
  await expect(page.getByRole('button', { name: 'إنهاء الزيارة', exact: true })).toBeDisabled();
  await page.route('**/' + url + '/prescription', (route) =>
    route.request().method() === 'PATCH' ? route.abort('failed') : route.continue(),
  );
  await page.getByRole('button', { name: 'حفظ الوصفة المنظمة', exact: true }).click();
  await expect(
    page.getByText('فشل حفظ الوصفة — يمكنك إعادة المحاولة', { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('اسم الدواء 1', { exact: true })).toHaveValue(
    values['اسم الدواء 1'],
  );
  await page.unroute('**/' + url + '/prescription');
  await page.getByRole('button', { name: 'حفظ الوصفة المنظمة', exact: true }).click();
  await expect(page.getByText('تم حفظ الوصفة', { exact: true })).toBeVisible();
  // A second tab publishes a changed draft; the first tab must keep its edit and reject stale saves.
  const tab = await page.context().newPage();
  await tab.goto('/clinic');
  await go(tab, 'مساحة العمل');
  await tab.getByLabel('التعليمات 1', { exact: true }).fill('تعديل مؤكد من التبويب الثاني');
  await tab.getByRole('button', { name: 'حفظ الوصفة المنظمة', exact: true }).click();
  await expect(tab.getByText('تم حفظ الوصفة', { exact: true })).toBeVisible();
  await page.getByLabel('التعليمات 1', { exact: true }).fill('مسودة محلية متعارضة');
  await page.getByRole('button', { name: 'حفظ الوصفة المنظمة', exact: true }).click();
  await expect(
    page.getByText('تعارض بإصدار الوصفة — راجع النسخة المحفوظة', { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('التعليمات 1', { exact: true })).toHaveValue('مسودة محلية متعارضة');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'إعادة تحميل الوصفة', exact: true }).click();
  await expect(page.getByLabel('التعليمات 1', { exact: true })).toHaveValue(
    'تعديل مؤكد من التبويب الثاني',
  );
  await tab.close();
  await page.getByLabel('نوع طلب الفحص', { exact: true }).selectOption('lab');
  await page.getByLabel('اسم الفحص المطلوب', { exact: true }).fill('فحص صناعي للمتابعة');
  await page.getByLabel('تفاصيل طلب الفحص', { exact: true }).fill('تفاصيل سريرية صناعية خاصة');
  await page.getByRole('button', { name: 'حفظ مسودة طلب الفحص', exact: true }).click();
  const card = page.getByRole('region', { name: 'طلب فحص صناعي للمتابعة', exact: true });
  await card.getByRole('button', { name: 'اعتماد الطلب', exact: true }).click();
  await card.getByRole('button', { name: 'توثيق الإرسال اليدوي', exact: true }).click();
  await expect(page.getByRole('button', { name: 'إنهاء الزيارة', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'إنهاء الزيارة', exact: true }).click();
  await expect(page.getByText('أصل الوصفة المحفوظ', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'معاينة الوصفة', exact: true }).click();
  const print = page.getByRole('dialog', { name: 'معاينة الوصفة', exact: true });
  await expect(print.getByRole('button', { name: 'طباعة', exact: true })).toBeEnabled();
  await expect(print.getByText('دواء صناعي للمعاينة', { exact: false })).toBeVisible();
  await setTheme(page, 'light');
  await page.screenshot({ path: info.outputPath('prescription-light.png'), fullPage: true });
  await page.emulateMedia({ media: 'print' });
  if (info.project.name === 'desktop') {
    const pdf = await page.pdf({ path: info.outputPath('prescription.pdf'), format: 'A4' });
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length).toBe(1);
  }
  await page.screenshot({ path: info.outputPath('prescription-print.png'), fullPage: true });
  await page.emulateMedia({ media: 'screen' });
  await print.getByRole('button', { name: 'إغلاق المعاينة', exact: true }).click();
  // Result arrives after completion. Use the existing scoped private-attachment upload in the same card.
  await card
    .getByLabel('نص النتيجة — فحص صناعي للمتابعة', { exact: true })
    .fill('نتيجة صناعية وصلت بعد إكمال الزيارة');
  await card
    .getByLabel('تعليق الطبيب — فحص صناعي للمتابعة', { exact: true })
    .fill('تعليق الطبيب على النتيجة الصناعية');
  await card.getByLabel('رفع مرفق النتيجة — فحص صناعي للمتابعة', { exact: true }).setInputFiles({
    name: 'synthetic-result.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nSynthetic result only'),
  });
  await expect(
    card.getByLabel('مرفق النتيجة — فحص صناعي للمتابعة', { exact: true }),
  ).not.toHaveValue('');
  await card.getByRole('button', { name: 'إضافة نتيجة مرتبطة بالطلب', exact: true }).click();
  await expect(
    card.getByText('نتيجة صناعية وصلت بعد إكمال الزيارة', { exact: true }),
  ).toBeVisible();
  await card
    .getByLabel('تعليق الطبيب — فحص صناعي للمتابعة', { exact: true })
    .fill('راجعت النتيجة الصناعية');
  await card.getByRole('button', { name: 'توثيق مراجعة النتيجة', exact: true }).click();
  await expect(card.getByText('تحاليل مختبرية · تمت المراجعة', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'إضافة تصحيح للوصفة المنظمة', exact: true }).click();
  await page.getByLabel('التعليمات 1', { exact: true }).fill('تعليمات مصححة مستقلة عن الأصل');
  await page.getByLabel('سبب تصحيح الوصفة', { exact: true }).fill('تصحيح موثق صناعي');
  await page.getByRole('button', { name: 'حفظ تصحيح الوصفة', exact: true }).click();
  await expect(page.getByText('تصحيح موثق صناعي', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'معاينة الوصفة', exact: true }).click();
  await expect(print.getByRole('button', { name: 'طباعة', exact: true })).toBeEnabled();
  await expect(print.getByText('سبب التصحيح: تصحيح موثق صناعي', { exact: true })).toBeVisible();
  await expect(print.getByText('تعليمات مصححة مستقلة عن الأصل', { exact: false })).toBeVisible();
  if (info.project.name === 'desktop') {
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({
      path: info.outputPath('prescription-with-correction.pdf'),
      format: 'A4',
    });
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length).toBe(1);
    await page.emulateMedia({ media: 'screen' });
  }
  await page.screenshot({ path: info.outputPath('prescription-correction.png'), fullPage: true });
  await print.getByRole('button', { name: 'إغلاق المعاينة', exact: true }).click();

  for (const theme of ['light', 'dark', 'glass', 'glass-dark'] as const) {
    await setTheme(page, theme);
    await card.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    await page.screenshot({ path: info.outputPath('orders-' + theme + '.png'), fullPage: true });
    await card.screenshot({ path: info.outputPath('order-card-' + theme + '.png') });
  }
  const doc = await (await page.request.get(root + '/' + url + '/prescription')).json();
  expect(doc.original.items[0].instructions).toBe('تعديل مؤكد من التبويب الثاني');
  expect(doc.changes.at(-1).items[0].instructions).toBe('تعليمات مصححة مستقلة عن الأصل');
  expect(
    (await (await page.request.get(root + '/' + url + '/orders')).json()).rows[0].results,
  ).toHaveLength(1);
  // Open the legacy visit through the existing visit history table.
  await go(page, 'مساحة العمل');
  await page.getByRole('button', { name: 'سجل الزيارات', exact: true }).click();
  const oldRow = page.getByRole('row').filter({ hasText: 'مراجع وصفة قديمة صناعي' });
  await oldRow.getByRole('button').click();
  await page.getByRole('button', { name: 'معاينة الوصفة', exact: true }).click();
  await expect(print.getByText(legacy, { exact: true })).toBeVisible();
  await expect(print.getByRole('button', { name: 'طباعة', exact: true })).toBeEnabled();
  await page.screenshot({ path: info.outputPath('legacy-prescription.png'), fullPage: true });
  if (info.project.name === 'desktop') {
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({ path: info.outputPath('legacy-prescription.pdf'), format: 'A4' });
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length).toBe(1);
    await page.emulateMedia({ media: 'screen' });
  }
});

test('psychiatric prescriptions/orders remain protected; secretary sees only manual dispatch status', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(90000);
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب بيانات نفسية صناعية',
    username: 'private-documents-' + randomUUID(),
    password: randomBytes(6).toString('hex'),
    organizationName: 'عيادة خصوصية صناعية',
    branchName: 'موقع خصوصية صناعي',
  });
  const me = await (await page.request.get('/api/auth/me')).json(),
    org = me.workspaces[0].id,
    branch = me.workspaces[0].branches[0].id,
    root = `/api/organizations/${org}/clinic/${branch}`;
  const post = async (path: string, data: unknown) => {
    const r = await page.request.post(root + '/' + path, { headers, data });
    expect(r.status(), path).toBe(201);
    return r.json();
  };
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
  const assignment = await post('medical-forms/assignments', {
      versionId: '00000000-0000-4000-8000-000000001217',
    }),
    patient = await post('patients', { name: 'مراجع خصوصية صناعي', phone: '07000000000' }),
    q = await post('queue', { patientId: patient.id, day: baghdadDay(), walkIn: true }),
    visit = await post('queue/' + q.id + '/start', { formAssignmentId: assignment.id }),
    url = '/visits/' + visit.id;
  const items = [
    {
      id: randomUUID(),
      name: 'اسم دواء نفسي خاص صناعي',
      form: 'شكل مسجل',
      strength: 'تركيز مسجل',
      dose: 'جرعة مدونة للاختبار',
      frequency: 'تكرار مدون',
      duration: 'مدة مدونة',
      instructions: 'تعليمات خاصة صناعية',
    },
  ];
  expect(
    (
      await page.request.patch(root + url + '/prescription', {
        headers,
        data: { requestKey: randomUUID(), revision: 0, items },
      })
    ).status(),
  ).toBe(200);
  let order = await post('visits/' + visit.id + '/orders', {
    requestKey: randomUUID(),
    kind: 'lab',
    title: 'اسم فحص نفسي خاص صناعي',
    details: 'تفاصيل نفسية سرية صناعية',
  });
  let r = await page.request.patch(root + url + '/orders/' + order.id + '/status', {
    headers,
    data: { requestKey: randomUUID(), revision: 0, status: 'requested', comment: '' },
  });
  expect(r.status()).toBe(200);
  order = await r.json();
  const roles = await (await page.request.get(`/api/organizations/${org}/roles`)).json(),
    doctor = roles.find((x: any) => x.systemKey === 'doctor'),
    secretary = roles.find((x: any) => x.systemKey === 'receptionist');
  const roleResponse = await page.request.post(`/api/organizations/${org}/roles`, {
    headers,
    data: { name: 'عرض نفسي صناعي', permissions: [...doctor.permissions, 'clinical.mental.read'] },
  });
  expect(roleResponse.status()).toBe(201);
  const readRole = await roleResponse.json();
  const staff = async (roleId: string, branchIds = [branch]) => {
    const ctx = await browser.newContext({
        baseURL,
        viewport:
          info.project.name === 'mobile'
            ? { width: 390, height: 844 }
            : { width: 1280, height: 900 },
      }),
      username = 'documents-staff-' + randomUUID();
    expect(
      (
        await ctx.request.post('/api/auth/signup', {
          headers,
          data: { name: 'موظف صناعي', username, password: randomBytes(6).toString('hex') },
        })
      ).status(),
    ).toBe(201);
    const invite = await (
      await page.request.post(`/api/organizations/${org}/invitations`, {
        headers,
        data: { username, roleId, organizationWide: false, branchIds },
      })
    ).json();
    expect(
      (
        await ctx.request.post('/api/invitations/accept', {
          headers,
          data: { token: invite.token },
        })
      ).status(),
    ).toBe(201);
    return ctx;
  };
  const denied = await staff(doctor.id),
    reception = await staff(secretary.id),
    readonly = await staff(readRole.id);
  try {
    for (const ctx of [denied, reception]) {
      for (const path of ['/prescription', '/prescription/print', '/orders'])
        expect((await ctx.request.get(root + url + path)).status()).toBe(403);
      expect(
        (
          await ctx.request.post(root + url + '/orders/' + order.id + '/results', {
            headers,
            data: {
              requestKey: randomUUID(),
              revision: order.revision,
              text: 'محاولة مرفوضة',
              attachmentId: null,
              comment: '',
            },
          })
        ).status(),
      ).toBe(403);
    }
    const rp = await reception.newPage();
    await rp.goto('/clinic');
    await go(rp, 'جدول المراجعين');
    await rp.getByRole('button', { name: 'متابعة الطلبات إدارياً', exact: true }).click();
    const admin = rp.getByRole('dialog', { name: 'متابعة الطلبات إدارياً', exact: true });
    await expect(admin.getByText('طلب فحص · مطلوب', { exact: true })).toBeVisible();
    await expect(rp.getByText('اسم فحص نفسي خاص صناعي', { exact: false })).toHaveCount(0);
    await admin.getByRole('button', { name: 'توثيق الإرسال اليدوي', exact: true }).click();
    await expect(admin.getByText('طلب فحص · مرسل', { exact: true })).toBeVisible();
    const p = await readonly.newPage();
    await p.goto('/clinic');
    await go(p, 'مساحة العمل');
    await expect(p.getByLabel('اسم الدواء 1', { exact: true })).toHaveValue(
      'اسم دواء نفسي خاص صناعي',
    );
    await expect(p.getByLabel('اسم الدواء 1', { exact: true })).toBeDisabled();
    await expect(p.getByRole('button', { name: 'حفظ مسودة طلب الفحص', exact: true })).toHaveCount(
      0,
    );
    await expect(
      p.getByLabel('رفع مرفق النتيجة — اسم فحص نفسي خاص صناعي', { exact: true }),
    ).toHaveCount(0);
    expect((await readonly.request.get(root + url + '/prescription/print')).status()).toBe(200);
    expect(
      (
        await readonly.request.patch(root + url + '/prescription', {
          headers,
          data: { requestKey: randomUUID(), revision: 1, items },
        })
      ).status(),
    ).toBe(403);
    await page.goto('/clinic');
    await go(page, 'مساحة العمل');
    const card = page.getByRole('region', { name: 'طلب اسم فحص نفسي خاص صناعي', exact: true });
    await expect(
      card.getByText('هذا سجل مقيّد؛ إرفاق الملفات مؤجل. احفظ النتيجة النصية داخل الطلب المحمي.', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(card.locator('input[type=file]')).toHaveCount(0);
    await card
      .getByLabel('نص النتيجة — اسم فحص نفسي خاص صناعي', { exact: true })
      .fill('نتيجة نفسية نصية محمية صناعية');
    await card.getByRole('button', { name: 'إضافة نتيجة مرتبطة بالطلب', exact: true }).click();
    await expect(card.getByText('نتيجة نفسية نصية محمية صناعية', { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('restricted-text-results.png'), fullPage: true });
  } finally {
    await denied.close();
    await reception.close();
    await readonly.close();
  }
});
