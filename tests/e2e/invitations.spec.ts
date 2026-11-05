import { test, expect } from '@playwright/test';
test('owner invites branch-scoped colleague and can suspend workspace access', async ({
  page,
  browser,
}) => {
  // Separate contexts are real independent authenticated browser sessions.
  await page.goto('/');
  await page.getByRole('button', { name: 'إنشاء مؤسسة', exact: true }).first().click();
  const staffEmail = `staff-${crypto.randomUUID()}@example.test`;
  await page.getByLabel('الاسم الكامل', { exact: true }).fill('مالك تجريبي');
  await page.getByLabel('البريد الإلكتروني').fill(`owner-${crypto.randomUUID()}@example.test`);
  await page.getByLabel('كلمة المرور').fill('test-password-long-2026');
  await page.getByLabel('اسم المؤسسة', { exact: true }).fill('مؤسسة الدعوات');
  await page.getByLabel('اسم الفرع الأول').fill('فرع الاستقبال');
  await page.getByRole('button', { name: 'إنشاء مؤسسة', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: /أهلاً بعودتك/ })).toBeVisible();
  await page.getByRole('button', { name: 'دعوة زميل', exact: true }).click();
  await page.getByLabel('البريد الإلكتروني').fill(staffEmail);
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
    await colleague.goto('/');
    await colleague.getByRole('button', { name: 'الانضمام بدعوة', exact: true }).first().click();
    await colleague.getByLabel('الاسم الكامل', { exact: true }).fill('زميل تجريبي');
    await colleague.getByLabel('البريد الإلكتروني').fill(staffEmail);
    await colleague.getByLabel('كلمة المرور').fill('staff-password-long-2026');
    await colleague.getByLabel('رمز الدعوة', { exact: true }).fill(raw);
    await colleague.getByRole('button', { name: 'الانضمام بدعوة', exact: true }).last().click();
    await expect(colleague.getByRole('heading', { name: /أهلاً بعودتك/ })).toBeVisible();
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
    await expect(colleague.getByRole('heading', { name: 'قبول الدعوة' })).toBeVisible();
  } finally {
    await context.close();
  }
});
