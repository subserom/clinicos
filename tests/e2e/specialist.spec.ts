import 'dotenv/config';
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { database } from '../../apps/api/src/database';
import { hashPassword, digest, token } from '../../apps/api/src/security';
import { baghdadDay, addDays } from '../../packages/config/src/clinic-time';
async function provision(context: BrowserContext, origin: string, system: 'PharmaOS' | 'LabOS') {
  if (
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.match(/_(test|demo)$/)
  )
    throw Error('Synthetic DB required');
  const db = database(),
    password = randomBytes(6).toString('hex'),
    username = 'spec-ui-' + randomUUID();
  const admin = await db.user.create({
    data: {
      name: 'Synthetic specialist UI fixture',
      platformAdmin: true,
      passwordHash: await hashPassword(password),
    },
  });
  try {
    const raw = token();
    await db.session.create({
      data: { userId: admin.id, tokenHash: digest(raw), expiresAt: new Date(Date.now() + 600000) },
    });
    const result = await context.request.post('/api/platform/entities', {
      headers: { Origin: origin, 'X-Clinicos-CSRF': '1', Cookie: 'clinicos_session=' + raw },
      data: {
        system,
        name: 'Synthetic ' + system,
        governorate: 'بغداد',
        phone: '000',
        accountName: 'Synthetic manager',
        username,
        password,
        labSpecialties: system === 'LabOS' ? ['pathology', 'radiology', 'dental', 'optics'] : [],
        period: {
          planName: 'Synthetic free',
          kind: 'free',
          startsOn: baghdadDay(),
          price: 0,
          requestKey: randomUUID(),
        },
      },
    });
    expect(result.status()).toBe(201);
    const user = await db.user.findUniqueOrThrow({ where: { username } }),
      session = token();
    await db.session.create({
      data: {
        userId: user.id,
        tokenHash: digest(session),
        expiresAt: new Date(Date.now() + 600000),
      },
    });
    await context.addCookies([
      {
        name: 'clinicos_session',
        value: session,
        url: origin,
        httpOnly: true,
        sameSite: 'Lax',
        secure: origin.startsWith('https://'),
      },
    ]);
    return { username };
  } finally {
    await db.session.deleteMany({ where: { userId: admin.id } });
    await db.user.delete({ where: { id: admin.id } });
    await db.$disconnect();
  }
}
async function nav(page: Page, label: string) {
  const toggle = page.getByRole('button', { name: 'فتح قائمة النظام', exact: true });
  if (await toggle.isVisible()) await toggle.click();
  await page.getByRole('navigation').getByRole('button', { name: label, exact: true }).click();
}
const save = async (page: Page) => {
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
};
test('PharmaOS persists real catalog, purchases, stock and checkout and exposes every primary screen in both themes', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  await provision(page.context(), baseURL!, 'PharmaOS');
  await page.goto('/systems/PharmaOS');
  await expect(page.getByRole('heading', { name: 'نظرة عامة', exact: true })).toBeVisible();
  await nav(page, 'الأدوية والمخزون');
  await page.getByRole('button', { name: 'إضافة دواء', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('الاسم التجاري', { exact: true }).fill('Synthetic medicine 500');
  await form.getByLabel('الاسم العلمي', { exact: true }).fill('Synthetic generic');
  await form.getByLabel('الباركود', { exact: true }).fill('DEMO-001');
  await form.getByLabel('سعر وحدة البيع (د.ع)', { exact: true }).fill('1000');
  await save(page);
  await nav(page, 'المشتريات والموردون');
  await page.getByRole('button', { name: 'إضافة مورد', exact: true }).click();
  await form.getByLabel('الاسم', { exact: true }).fill('Synthetic supplier');
  await save(page);
  await page.getByRole('button', { name: 'فاتورة شراء جديدة', exact: true }).click();
  await form.getByLabel('رقم التشغيلة', { exact: true }).fill('DEMO-BATCH');
  await form.getByLabel('تاريخ الصلاحية', { exact: true }).fill(addDays(baghdadDay(), 90));
  await form.getByLabel('الكمية', { exact: true }).fill('3');
  await form.getByLabel('تكلفة الوحدة (د.ع)', { exact: true }).fill('500');
  await save(page);
  await nav(page, 'البيع');
  await page.getByRole('button', { name: 'إضافة Synthetic medicine 500', exact: true }).click();
  await page.getByRole('button', { name: 'إتمام البيع', exact: true }).click();
  await expect(form).toContainText('١٬٠٠٠');
  await save(page);
  await expect(page.getByRole('heading', { name: 'نظرة عامة', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'تفاصيل', exact: true }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.special-print-document')).toBeVisible();
  await expect(page.locator('.special-shell')).toBeHidden();
  await expect(page.locator('.special-print-document')).toContainText('Synthetic medicine 500');
  await page.pdf({ path: info.outputPath('pharmacy-invoice.pdf'), format: 'A4' });
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('dialog').getByRole('button', { name: 'إغلاق', exact: true }).click();
  await nav(page, 'الأدوية والمخزون');
  await expect(page.getByRole('row').filter({ hasText: 'Synthetic medicine 500' })).toContainText(
    '٢ علبة',
  );
  await page.reload();
  await expect(page.getByRole('row').filter({ hasText: 'Synthetic medicine 500' })).toContainText(
    '٢ علبة',
  );
  await nav(page, 'العملاء والديون');
  await page.getByRole('button', { name: 'إضافة عميل', exact: true }).click();
  await form.getByLabel('الاسم', { exact: true }).fill('Synthetic customer');
  await save(page);
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await page.getByLabel('المظهر', { exact: true }).selectOption(theme);
    for (const label of [
      'نظرة عامة',
      'البيع',
      'الأدوية والمخزون',
      'المشتريات والموردون',
      'العملاء والديون',
      'الحسابات والتقارير',
      'الإعدادات',
    ]) {
      await nav(page, label);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(label);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
        false,
      );
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(250);
      await page.screenshot({
        path: info.outputPath('pharma-' + theme + '-' + label + '.png'),
        fullPage: true,
      });
    }
  }
  await page.getByRole('button', { name: 'المظهر الفاتح', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('button', { name: 'المظهر الفاتح', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
test('LabOS runs all four specialty workspaces and preserves drafts through approval and delivery', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(180000);
  await provision(page.context(), baseURL!, 'LabOS');
  const fields: Record<string, string> = {
    pathology: 'الفحوصات والنتائج والوحدات',
    radiology: 'وصف الفحص',
    dental: 'نوع العمل',
    optics: 'العين اليمنى OD — SPH / CYL / AXIS / ADD',
  };
  for (const specialty of ['pathology', 'radiology', 'dental', 'optics']) {
    await page.goto('/systems/LabOS?specialty=' + specialty);
    await expect(page.getByRole('heading', { name: 'نظرة عامة', exact: true })).toBeVisible();
    await nav(page, 'الاستقبال والطلبات');
    await page.getByRole('button', { name: 'تسجيل طلب جديد', exact: true }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('اسم أو رمز المراجع', { exact: true }).fill('DEMO-' + specialty);
    await form
      .getByLabel('الخدمة المطلوبة', { exact: true })
      .fill('Synthetic ' + specialty + ' service');
    await form.getByLabel('سعر الخدمة (د.ع)', { exact: true }).fill('20000');
    await form.getByLabel('المبلغ المقبوض (د.ع)', { exact: true }).fill('5000');
    await save(page);
    await page.getByRole('button', { name: 'فتح الطلب', exact: true }).click();
    await page.getByLabel(fields[specialty], { exact: true }).fill('Synthetic draft only');
    await page.getByRole('button', { name: 'بدء الإجراء', exact: true }).click();
    await expect(page.getByRole('button', { name: 'إرسال للاعتماد', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'إرسال للاعتماد', exact: true }).click();
    await expect(page.getByLabel(fields[specialty], { exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'اعتماد التقرير', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'طباعة التقرير المعتمد', exact: true }),
    ).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.special-print-document')).toBeVisible();
    await expect(page.locator('.special-shell')).toBeHidden();
    await expect(page.locator('.special-print-document')).toContainText('Synthetic draft only');
    if (specialty === 'pathology')
      await page.pdf({ path: info.outputPath('laboratory-report.pdf'), format: 'A4' });
    await page.emulateMedia({ media: 'screen' });
    for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
      await page.getByLabel('المظهر', { exact: true }).selectOption(theme);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(250);
      await page.screenshot({
        path: info.outputPath('lab-' + specialty + '-' + theme + '.png'),
        fullPage: true,
      });
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
        false,
      );
    }
    await page.getByRole('button', { name: 'تسجيل التسليم', exact: true }).click();
    await expect(page.locator('.special-result')).toContainText('تم التسليم');
    await nav(page, 'الحسابات');
    await page.getByRole('button', { name: 'تسجيل دفعة', exact: true }).click();
    await form.getByLabel('مبلغ الدفعة (د.ع)', { exact: true }).fill('15000');
    await save(page);
    await expect(page.getByRole('row').filter({ hasText: 'LAB-' })).toContainText('٠ د.ع');
  }
  for (const label of [
    'نظرة عامة',
    'الاستقبال والطلبات',
    'مساحة الاختصاص',
    'النتائج والتقارير',
    'الحسابات',
    'الإعدادات',
  ]) {
    await nav(page, label);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    await page.screenshot({ path: info.outputPath('lab-' + label + '.png'), fullPage: true });
  }
  await nav(page, 'الإعدادات');
  await page.getByRole('button', { name: 'الفريق والصلاحيات', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'اختصاصات LabOS المصرّح بها لحسابك', exact: true }),
  ).toBeVisible();
});
test('LabOS reception can deliver an approved request without seeing or receiving its clinical results', async ({
  page,
  baseURL,
}) => {
  const provisioned = await provision(page.context(), baseURL!, 'LabOS');
  const db = database();
  try {
    const me = (await page.request.get('/api/auth/me')).json();
    const identity = await me,
      branch = identity.workspaces[0].branches[0].id,
      org = identity.workspaces[0].id;
    const input = {
      reference: 'DEMO-RECEPTION',
      service: 'Synthetic service',
      price: 0,
      paid: 0,
      requestKey: randomUUID(),
    };
    const response = await page.request.post(
      '/api/specialist/LabOS/' + branch + '/requests?specialty=pathology',
      { headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' }, data: input },
    );
    expect(response.status()).toBe(201);
    const row = await response.json();
    await db.labRequest.update({
      where: { id: row.id },
      data: {
        status: 'approved',
        version: 3,
        details: { tests: 'Private synthetic result' },
        approvedBy: identity.user.id,
        approvedAt: new Date(),
      },
    });
    const role = await db.role.create({
      data: {
        organizationId: org,
        name: 'Synthetic reception ' + randomUUID(),
        permissions: ['workspace.view', 'lab.requests'],
      },
    });
    await db.membership.update({
      where: { organizationId_userId: { organizationId: org, userId: identity.user.id } },
      data: { roleId: role.id },
    });
    await page.goto('/systems/LabOS?specialty=pathology&view=requests');
    await expect(
      page.getByRole('heading', { name: 'الاستقبال والطلبات', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Private synthetic result', { exact: true })).not.toBeVisible();
    const delivery = page.waitForResponse(
      (r) => r.url().includes('/requests/' + row.id) && r.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'تسجيل التسليم', exact: true }).click();
    expect((await (await delivery).json()).details).toEqual({});
    await expect(page.getByRole('row').filter({ hasText: 'DEMO-RECEPTION' })).toContainText(
      'تم التسليم',
    );
    const replay = await page.request.post(
      '/api/specialist/LabOS/' + branch + '/requests?specialty=pathology',
      { headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' }, data: input },
    );
    expect((await replay.json()).details).toEqual({});
  } finally {
    await db.$disconnect();
  }
});
