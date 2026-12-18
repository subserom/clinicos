import { expect, test } from '@playwright/test';
import { baghdadDay } from '../../packages/config/src/clinic-time';
import { provisionSystemEntity } from './specialist-fixture';

test('requests reviewable tests and approves the owner-facing prescription', async ({
  baseURL,
  context,
  page,
}, info) => {
  test.setTimeout(100000);
  await provisionSystemEntity(context, baseURL!, 'VetOS');
  const {
    workspaces: [
      {
        id: organization,
        branches: [{ id: branch }],
      },
    ],
  } = await (await page.request.get('/api/auth/me')).json();
  const root = '/api/vet/' + organization + '/branches/' + branch;
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  const booking = await page.request.post(root + '/appointments', {
    headers,
    data: {
      requestKey: crypto.randomUUID(),
      owner: { fullName: 'مالك فحوص تجريبي', phone: '07700008888' },
      items: [
        {
          kind: 'new',
          animal: { animalName: 'قطة الفحوص التجريبية', species: 'cat' },
          details: { day: baghdadDay(), time: null, doctorId: null, visitType: 'initial' },
        },
      ],
    },
  });
  expect(booking.status()).toBe(201);
  const appointment = (await booking.json()).rows[0].id;
  const arrived = await page.request.patch(root + '/appointments/' + appointment, {
    headers,
    data: { action: 'arrive', version: 0 },
  });
  expect(arrived.status()).toBe(200);
  await page.goto('/vet?view=work');
  await page.getByRole('button', { name: /قطة الفحوص التجريبية/ }).click();
  await page.getByRole('button', { name: 'الفحوصات', exact: true }).click();
  const exams = page.getByRole('dialog', { name: 'الفحوصات' });
  await exams.getByRole('button', { name: 'طلب فحوصات' }).click();
  await exams.getByText('الدم', { exact: true }).click();
  await exams.getByRole('checkbox', { name: 'CBC', exact: true }).check();
  await exams.getByRole('button', { name: 'حفظ', exact: true }).click();
  await exams.getByRole('button', { name: 'إدخال النتيجة' }).click();
  await exams.getByLabel('تقرير الفحص').fill('نتيجة اصطناعية للاختبار');
  await exams.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(exams.getByText('نتيجة واردة', { exact: true })).toBeVisible();
  await exams.getByRole('button', { name: 'اعتماد القراءة' }).click();
  await expect(exams.getByText('تمّت المراجعة', { exact: true })).toBeVisible();
  await exams.getByRole('button', { name: 'إغلاق' }).click();

  await page.getByRole('button', { name: 'الوصفة البيطرية', exact: true }).click();
  const rx = page.getByRole('dialog', { name: 'الوصفة البيطرية' });
  for (const [field, value] of [
    ['الدواء', 'دواء اصطناعي'],
    ['الجرعة', '1'],
    ['وحدة الجرعة', 'mL'],
    ['طريق الإعطاء', 'طريق اصطناعي'],
    ['التكرار', 'تكرار اصطناعي'],
    ['المدة', 'مدة اصطناعية'],
    ['الكمية', '2'],
    ['وحدة الكمية', 'mL'],
  ])
    await rx.getByLabel(field, { exact: true }).fill(value);
  await rx.getByRole('button', { name: 'اعتماد الوصفة', exact: true }).click();
  await rx.getByRole('button', { name: /معاينة الوصفة/ }).click();
  await expect(rx.getByText('دواء اصطناعي', { exact: true })).toBeVisible();
  await rx.screenshot({ path: info.outputPath('vet-prescription.png'), animations: 'disabled' });
});
