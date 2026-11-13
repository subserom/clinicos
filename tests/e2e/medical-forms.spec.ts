import 'dotenv/config';
import { test, expect } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { generalTemplateId, generalVersionId } from '../../packages/contracts/src/medical-forms';
import { baghdadDay } from '../../packages/config/src/clinic-time';
test('custom forms render safe typed widgets and retain the published snapshot after upgrades', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  page.setDefaultTimeout(15000);
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب نماذج صناعي',
    username: 'forms-ui-' + randomUUID(),
    password: randomBytes(6).toString('hex'),
    organizationName: 'عيادة النماذج الصناعية',
    branchName: 'موقع صناعي',
  });
  const me = await (await page.request.get('/api/auth/me')).json(),
    o = me.workspaces[0].id,
    b = me.workspaces[0].branches[0].id,
    root = `/api/organizations/${o}/clinic/${b}`;
  const post = async (path: string, data: unknown) => {
    const r = await page.request.post(root + '/' + path, { headers, data });
    expect(r.status()).toBe(201);
    return r.json();
  };
  const patch = async (path: string, data: unknown) => {
    const r = await page.request.patch(root + '/' + path, { headers, data });
    expect(r.status()).toBe(200);
    return r.json();
  };
  const { clinicName, branchName, branchId, organizationId, ...profile } = await (
    await page.request.get(root + '/profile')
  ).json();
  await patch('profile', { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] });
  const copy = await post('medical-forms/templates/' + generalTemplateId + '/clone', {
    name: 'قالب مراجعة صناعي',
    versionId: generalVersionId,
  });
  const definition = {
    ...copy.version.definition,
    fields: [
      ...copy.version.definition.fields,
      { id: 'short', type: 'short_text', label: 'نص قصير صناعي' },
      { id: 'extra', type: 'long_text', label: 'نص طويل صناعي' },
      { id: 'count', type: 'number', label: 'عدد صناعي' },
      { id: 'date', type: 'date', label: 'تاريخ صناعي' },
      { id: 'time', type: 'time', label: 'وقت صناعي' },
      {
        id: 'severity',
        type: 'select',
        label: 'شدة صناعية',
        options: [
          { value: 'mild', label: 'بسيط' },
          { value: 'severe', label: 'شديد' },
        ],
      },
      {
        id: 'symptoms',
        type: 'multi_select',
        label: 'اختيارات صناعية',
        options: [
          { value: 'one', label: 'الأول' },
          { value: 'two', label: 'الثاني' },
        ],
      },
      { id: 'confirmed', type: 'checkbox', label: 'تأكيد صناعي', required: true },
      {
        id: 'side',
        type: 'radio',
        label: 'الجانب الصناعي',
        options: [
          { value: 'left', label: 'يسار' },
          { value: 'right', label: 'يمين' },
        ],
      },
      { id: 'pressure', type: 'measurement', label: 'ضغط صناعي', units: ['mmHg'], required: true },
      {
        id: 'vitals',
        type: 'vitals',
        label: 'علامات صناعية',
        metrics: ['pulse', 'oxygen'],
        required: true,
      },
      {
        id: 'repeat',
        type: 'repeating_table',
        label: 'جدول صناعي',
        columns: [
          { id: 'name', type: 'short_text', label: 'الخدمة الصناعية', required: true },
          { id: 'value', type: 'number', label: 'النتيجة الصناعية' },
        ],
      },
      {
        id: 'notice',
        type: 'note',
        label: 'ملاحظة آمنة',
        text: '<script>window.__medicalFormExecuted=true</script>',
      },
      { id: 'file', type: 'attachment', label: 'مرفق صناعي' },
      {
        id: 'widget',
        type: 'custom',
        widget: 'segmented',
        label: 'تخصيص مرئي',
        options: [
          { value: 'low', label: 'منخفض' },
          { value: 'high', label: 'مرتفع' },
        ],
      },
      { id: 'rating', type: 'custom', widget: 'rating', label: 'تقييم صناعي' },
    ],
  };
  await patch('medical-forms/versions/' + copy.version.id, { revision: 0, definition });
  await post('medical-forms/versions/' + copy.version.id + '/publish', { revision: 1 });
  const assignment = await post('medical-forms/assignments', {
    versionId: copy.version.id,
    doctorId: me.user.id,
  });
  const patient = await post('patients', { name: 'مراجع نموذج صناعي', phone: '07000000000' });
  const file = await post('patients/' + patient.id + '/attachments', {
    filename: 'synthetic.pdf',
    mime: 'application/pdf',
    contentBase64: Buffer.from('%PDF-1.4\nSynthetic only').toString('base64'),
  });
  await post('queue', { patientId: patient.id, day: baghdadDay(), walkIn: true });
  await post('inventory', {
    requestKey: randomUUID(),
    name: 'مادة نموذج صناعية',
    quantity: 2,
    unitCost: 0,
    lowThreshold: 0,
    expiresOn: null,
    paid: 0,
  });
  await page.goto('/clinic?view=queue');
  await page
    .getByLabel('النموذج الطبي للزيارة الجديدة', { exact: true })
    .selectOption(assignment.id);
  await page.getByRole('button', { name: 'بدء الكشف', exact: true }).click();
  const panel = page.locator('.dynamic-medical-form');
  await expect(panel).toBeVisible();
  // An explicit save also locks materials when there were no prior field edits.
  let releaseSave!: () => void;
  const waitingSave = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });
  await page.route('**/medical-form', async (route) => {
    if (route.request().method() === 'PATCH') await waitingSave;
    await route.continue();
  });
  await panel.getByRole('button', { name: 'حفظ النموذج الطبي', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'المادة', exact: true })).toBeDisabled();
  const savedEmpty = page.waitForResponse(
    (r) => r.url().endsWith('/medical-form') && r.request().method() === 'PATCH',
  );
  releaseSave();
  await savedEmpty;
  await page.unroute('**/medical-form');
  await expect(page.getByRole('combobox', { name: 'المادة', exact: true })).toBeEnabled();
  await page.getByRole('combobox', { name: 'المادة', exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'إضافة المادة', exact: true }).click();
  await expect(page.locator('.autosave')).toContainText('تم الحفظ');
  await panel.getByLabel('سبب الزيارة', { exact: true }).fill('سبب صناعي محفوظ بالقالب');
  await expect(page.getByRole('button', { name: 'إنهاء الزيارة', exact: true })).toBeDisabled();
  await expect(page.locator('.autosave')).toContainText('إجابات نموذج غير محفوظة');
  if (info.project.name === 'desktop') {
    await page
      .locator('.clinic-sidebar')
      .getByRole('button', { name: 'المرضى', exact: true })
      .click();
    await expect(
      page.getByText('احفظ النموذج الطبي قبل مغادرة الزيارة.', { exact: true }),
    ).toBeVisible();
    await expect(panel.getByLabel('سبب الزيارة', { exact: true })).toHaveValue(
      'سبب صناعي محفوظ بالقالب',
    );
  }
  await expect(page.getByRole('button', { name: 'إضافة المادة', exact: true })).toBeDisabled();
  await panel.getByLabel('التشخيص', { exact: true }).fill('تشخيص صناعي');
  await panel.getByLabel('نص قصير صناعي', { exact: true }).fill('<img src=x onerror=alert(1)>');
  await panel.getByLabel('نص طويل صناعي', { exact: true }).fill('نص طويل');
  await panel.getByLabel('عدد صناعي', { exact: true }).fill('3');
  await panel.getByLabel('تاريخ صناعي', { exact: true }).fill(baghdadDay());
  await panel.getByLabel('وقت صناعي', { exact: true }).fill('17:30');
  await panel.getByLabel('شدة صناعية', { exact: true }).selectOption('mild');
  await panel.getByLabel('اختيارات صناعية', { exact: true }).selectOption(['one', 'two']);
  await panel.getByRole('checkbox', { name: 'تأكيد صناعي', exact: true }).check();
  await panel.getByRole('radio', { name: 'يسار', exact: true }).check();
  await panel.getByLabel('ضغط صناعي — القيمة', { exact: true }).fill('120');
  await panel.getByLabel('علامات صناعية — النبض', { exact: true }).fill('72');
  await panel.getByLabel('علامات صناعية — تشبع الأوكسجين', { exact: true }).fill('98');
  await panel.getByRole('button', { name: 'إضافة صف — جدول صناعي', exact: true }).click();
  await panel.getByLabel('الخدمة الصناعية · 1', { exact: true }).fill('خدمة صناعية');
  await panel.getByLabel('النتيجة الصناعية · 1', { exact: true }).fill('5');
  await panel.getByLabel('مرفق صناعي', { exact: true }).selectOption(file.id);
  await panel.getByRole('button', { name: 'منخفض', exact: true }).click();
  await panel.getByLabel('تقييم صناعي', { exact: true }).fill('7');
  expect(await panel.locator('script,img').count()).toBe(0);
  expect(await page.evaluate(() => (window as any).__medicalFormExecuted)).toBeUndefined();
  const queue = await (await page.request.get(root + '/queue')).json(),
    visitId = queue.current.visit.id;
  const updated = page.waitForResponse(
    (r) => r.url().endsWith('/visits/' + visitId) && r.request().method() === 'GET',
  );
  await panel.getByRole('button', { name: 'حفظ النموذج الطبي', exact: true }).click();
  await updated;
  await expect(page.locator('.autosave')).toContainText('تم الحفظ');
  await page.getByRole('button', { name: 'إزالة', exact: true }).click();
  await expect(page.locator('.autosave')).toContainText('تم الحفظ');
  await panel.getByLabel('نص طويل صناعي', { exact: true }).fill('بعد حفظ المواد');
  const reloaded = page.waitForResponse(
    (r) => r.url().endsWith('/visits/' + visitId) && r.request().method() === 'GET',
  );
  await panel.getByRole('button', { name: 'حفظ النموذج الطبي', exact: true }).click();
  await reloaded;
  await expect(page.locator('.autosave')).toContainText('تم الحفظ');
  const before = await (
    await page.request.get(root + '/visits/' + visitId + '/medical-form')
  ).json();
  expect(before.form.values.pressure).toEqual({ value: 120, unit: 'mmHg' });
  expect(before.form.values.widget).toBe('low');
  const next = await post('medical-forms/templates/' + copy.id + '/versions', {
    sourceVersionId: copy.version.id,
  });
  await patch('medical-forms/versions/' + next.id, {
    revision: 0,
    definition: {
      ...definition,
      fields: definition.fields.map((f: any) =>
        f.id === 'pressure' ? { ...f, label: 'ضغط بإصدار جديد', units: ['kPa'] } : f,
      ),
    },
  });
  await post('medical-forms/versions/' + next.id + '/publish', { revision: 1 });
  await patch('medical-forms/assignments/' + assignment.id, { revision: 0, versionId: next.id });
  await page.reload();
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'فتح القائمة', exact: true }).click();
  await page
    .locator('.clinic-sidebar')
    .getByRole('button', { name: 'مساحة العمل', exact: true })
    .click();
  await expect(panel.getByLabel('ضغط صناعي — القيمة', { exact: true })).toHaveValue('120');
  await expect(panel.getByLabel('ضغط بإصدار جديد — القيمة', { exact: true })).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath('dynamic-medical-form.png'), fullPage: true });
  await page.getByRole('button', { name: 'إنهاء الزيارة', exact: true }).click();
  await expect(
    page.getByText(
      'تم إكمال الزيارة وتحديث الدور والمخزون. التعديلات التالية تُحفظ كتصحيح موثّق.',
      { exact: true },
    ),
  ).toBeVisible();
  const after = await (
    await page.request.get(root + '/visits/' + visitId + '/medical-form')
  ).json();
  expect(after.completed).toBe(true);
  expect(after.form.definitionSnapshot).toEqual(before.form.definitionSnapshot);
  expect(after.form.values).toEqual(before.form.values);
  await expect(panel.getByLabel('ضغط صناعي — القيمة', { exact: true })).toBeDisabled();
});
