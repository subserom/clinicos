import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { database } from '../../apps/api/src/database';
import { digest, hashPassword, token } from '../../apps/api/src/security';
import { baghdadDay } from '../../packages/config/src/clinic-time';
import { provisionTestClient } from './client-fixture';

test('shows surgeries by specialty and keeps operation records scoped to clinical staff and the branch', async ({
  page,
  browser,
  baseURL,
}) => {
  await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب تجريبي',
    username: 'surgery-' + randomUUID(),
    password: 'testpass',
    organizationName: 'عيادة العمليات التجريبية',
    branchName: 'الموقع الأول',
  });
  const identity = await (await page.request.get('/api/auth/me')).json();
  const org = identity.workspaces[0].id;
  const branch = identity.workspaces[0].branches[0].id;
  const root = `/api/organizations/${org}/clinic/${branch}`;
  const url = `/clinic?org=${org}&branch=${branch}`;
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  const db = database();
  let sibling!: string, secretaryToken!: string;
  try {
    sibling = (
      await db.branch.create({ data: { organizationId: org, name: 'عيادة الأنف والأذن والحنجرة' } })
    ).id;
    const user = await db.user.create({
      data: {
        name: 'سكرتير تجريبي',
        username: 'reception-' + randomUUID(),
        passwordHash: await hashPassword('testpass'),
      },
    });
    const role = await db.role.findFirstOrThrow({
      where: { organizationId: org, systemKey: 'receptionist' },
    });
    const membership = await db.membership.create({
      data: { userId: user.id, organizationId: org, roleId: role.id, organizationWide: false },
    });
    await db.membershipBranch.create({
      data: { membershipId: membership.id, branchId: branch, organizationId: org },
    });
    secretaryToken = token();
    await db.session.create({
      data: {
        userId: user.id,
        tokenHash: digest(secretaryToken),
        expiresAt: new Date(Date.now() + 300000),
      },
    });
  } finally {
    await db.$disconnect();
  }

  expect((await page.request.get(root + '/surgeries')).status()).toBe(403);
  await page.goto(url + '&view=surgeries');
  await expect(page.getByRole('heading', { name: 'مساحة العمل', exact: true })).toBeVisible();
  const nav = page.locator('.workspace-sidebar');
  const surgeryTab = nav.locator('button[title="العمليات"]');
  await expect(surgeryTab).toHaveCount(0);
  const drawer = page.getByRole('button', { name: 'فتح القائمة', exact: true });
  if (await drawer.isVisible()) await drawer.click();
  await nav.getByRole('button', { name: 'إعدادات العيادة', exact: true }).click();
  await page.getByLabel('الاختصاص', { exact: true }).fill('نسائية وتوليد');
  await page.getByRole('button', { name: 'حفظ إعدادات العيادة', exact: true }).click();
  await expect(surgeryTab).toHaveCount(1);

  const patientResponse = await page.request.post(root + '/patients', {
    headers,
    data: { name: 'مراجع عمليات تجريبي', phone: '07000000000' },
  });
  expect(patientResponse.status()).toBe(201);
  const patient = await patientResponse.json();
  if (await drawer.isVisible()) await drawer.click();
  await nav.getByRole('button', { name: 'العمليات', exact: true }).click();
  await page.getByRole('button', { name: 'إضافة عملية', exact: true }).click();
  await page
    .getByRole('searchbox', { name: 'ابحث عن المريض بالاسم أو رقم الملف' })
    .fill('مراجع عمليات');
  await page.getByRole('button', { name: /مراجع عمليات تجريبي/ }).click();
  await page.getByLabel('اسم العملية', { exact: true }).fill('إجراء تجريبي');
  await page.getByLabel('وقت العملية (اختياري)', { exact: true }).fill('10:30');
  await page.getByRole('button', { name: 'حفظ العملية', exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: 'إجراء تجريبي' });
  await expect(row).toContainText('مجدولة');
  await row.getByRole('button', { name: 'تعديل', exact: true }).click();
  await page.getByLabel('اسم العملية', { exact: true }).fill('إجراء تجريبي محدّث');
  await page.getByRole('button', { name: 'حفظ العملية', exact: true }).click();
  await expect(row).toContainText('إجراء تجريبي محدّث');
  await row.getByRole('button', { name: 'إكمال', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد', exact: true }).click();
  await expect(row).toContainText('مكتملة');

  await page.goto(url + '&view=surgeries');
  await expect(row).toContainText('مكتملة');
  const { rows } = await (await page.request.get(root + '/surgeries')).json();
  expect(rows).toHaveLength(1);
  const other = `/api/organizations/${org}/clinic/${sibling}/surgeries`;
  const siblingResponse = await page.request.get(other);
  expect(siblingResponse.status()).toBe(200);
  expect((await siblingResponse.json()).rows).toEqual([]);
  await page.goto(`/clinic?org=${org}&branch=${sibling}&view=surgeries`);
  await expect(page.getByRole('heading', { name: 'العمليات', exact: true })).toBeVisible();
  const input = {
    patientId: patient.id,
    requestKey: randomUUID(),
    title: 'إجراء آخر',
    day: baghdadDay(),
    time: null,
    notes: '',
  };
  expect((await page.request.post(other, { headers, data: input })).status()).toBe(404);
  expect(
    (
      await page.request.patch(other + '/' + rows[0].id, {
        headers,
        data: { action: 'cancel', version: 2 },
      })
    ).status(),
  ).toBe(404);

  const secretary = await browser.newContext({ baseURL, viewport: page.viewportSize() });
  try {
    await secretary.addCookies([
      { name: 'clinicos_session', value: secretaryToken, url: baseURL! },
    ]);
    const reception = await secretary.newPage();
    await reception.goto(url + '&view=surgeries');
    await expect(
      reception.getByRole('heading', { name: 'جدول المراجعين', exact: true }),
    ).toBeVisible();
    await expect(reception.locator('.workspace-sidebar button[title="العمليات"]')).toHaveCount(0);
    expect((await secretary.request.get(root + '/surgeries')).status()).toBe(403);
    expect(
      (await secretary.request.post(root + '/surgeries', { headers, data: input })).status(),
    ).toBe(403);
  } finally {
    await secretary.close();
  }
});
