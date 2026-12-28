import { test, expect } from '@playwright/test';
import { provisionTestClient } from './client-fixture';
test('owner invites branch-scoped colleague and can suspend workspace access', async ({
  page,
  browser,
  baseURL,
}) => {
  const staffEmail = `staff-${crypto.randomUUID()}`;
  await provisionTestClient(page.context(), baseURL!, {
    clientType: 'medical_complex',
    workspaceSystem: 'PharmaOS',
    name: 'مالك تجريبي',
    username: `owner-${crypto.randomUUID()}`,
    password: 'testpass',
    organizationName: 'مؤسسة الدعوات',
    branchName: 'فرع الاستقبال',
  });
  await page.goto('/workspace?manage=1');
  await expect(page.getByRole('heading', { name: /أهلاً بعودتك/ })).toBeVisible();
  await page.getByRole('button', { name: 'دعوة زميل', exact: true }).click();
  await page.getByLabel('اسم المستخدم').fill(staffEmail);
  await page
    .getByRole('combobox', { name: 'الدور', exact: true })
    .selectOption({ label: 'موظف الاستقبال' });
  await page.getByRole('combobox', { name: 'نطاق الوصول', exact: true }).selectOption('branch');
  await page.getByRole('button', { name: 'إنشاء دعوة', exact: true }).click();
  const raw = await page.locator('.token-box code').innerText();
  expect(raw).toMatch(/^[a-f0-9]{64}$/);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const colleague = await context.newPage();
  try {
    await colleague.goto(baseURL! + '/join');
    await colleague.getByLabel('الاسم الكامل', { exact: true }).fill('زميل تجريبي');
    await colleague.getByLabel('اسم المستخدم').fill(staffEmail);
    await colleague.getByLabel('كلمة المرور', { exact: true }).fill('testpass');
    await colleague.getByLabel('رمز الدعوة', { exact: true }).fill(raw);
    await colleague.getByRole('button', { name: 'الانضمام بدعوة', exact: true }).last().click();
    await expect(colleague).toHaveURL(baseURL + '/systems/PharmaOS');
    await expect(colleague.locator('.special-shell')).toBeVisible();
    await expect(colleague.getByRole('button', { name: 'البيع', exact: true })).toHaveCount(0);
    await expect(
      colleague.getByRole('button', { name: 'إعدادات المؤسسة', exact: true }),
    ).toHaveCount(0);
    const identity = await (await colleague.request.get('/api/auth/me')).json();
    const denied = await colleague.request.post(
      `/api/organizations/${identity.workspaces[0].id}/branches`,
      {
        headers: { Origin: 'http://localhost:3000', 'X-Clinicos-CSRF': '1' },
        data: { name: 'Should fail' },
      },
    );
    expect(denied.status()).toBe(403);
    await page.reload();
    await page.getByRole('button', { name: 'دعوة زميل', exact: true }).click();
    page.on('dialog', (dialog) => dialog.accept());
    await page
      .getByRole('row')
      .filter({ hasText: staffEmail })
      .getByRole('button', { name: 'إيقاف الوصول', exact: true })
      .click();
    await expect(page.getByRole('row').filter({ hasText: staffEmail })).toContainText('موقوف');
    await colleague.reload();
    await expect(
      colleague.getByRole('heading', { name: 'الاختيار غير متاح لحسابك' }),
    ).toBeVisible();
    await colleague.goto(baseURL! + '/join');
    await expect(colleague.getByRole('heading', { name: 'قبول الدعوة' })).toBeVisible();
  } finally {
    await context.close();
  }
});
