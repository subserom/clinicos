import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { provisionSpecialist } from './specialist-fixture';

const systems = [
  ['ClinicOS', '/clinic', 'إعدادات العيادات', 'العيادة والدوام والأسعار', 'الفريق والدعوات'],
  ['ClinicOS+', '/complex', 'إعدادات المجمع', 'بيانات المجمع', 'الغرف والدوام'],
  ['PharmaOS', '/systems/PharmaOS', 'إعدادات الصيدلية', 'بيانات الجهة', 'الربط مع الأنظمة'],
  [
    'LabOS',
    '/systems/LabOS?specialty=pathology',
    'إعدادات المختبر',
    'بيانات الجهة',
    'إعدادات الاختصاص',
  ],
] as const;

for (const [system, path, label, firstTab, otherTab] of systems) {
  test(`${system} labels settings and switches between distinct settings panels`, async ({
    page,
    baseURL,
    request,
  }) => {
    if (system === 'PharmaOS' || system === 'LabOS') {
      await provisionSpecialist(page.context(), baseURL!, system);
    } else {
      await provisionTestClient(page.context(), baseURL!, {
        clientType: system === 'ClinicOS' ? 'doctor' : 'medical_complex',
        name: 'مالك تجريبي',
        username: 'settings-' + randomUUID(),
        password: 'testpass',
        organizationName: 'جهة تجريبية للتبويبات',
        branchName: 'موقع تجريبي',
      });
    }
    await page.goto(path);
    const sidebar = page.locator('.workspace-sidebar');
    if (page.viewportSize()!.width > 1149) {
      const settings = sidebar.getByRole('button', { name: label, exact: true });
      await expect(settings).toBeVisible();
      const wide = (await sidebar.boundingBox())!.width;
      const bar = page.locator('.global-theme');
      const barWidth = (await bar.boundingBox())!.width;
      await sidebar.getByRole('button', { name: 'طيّ القائمة', exact: true }).click();
      await expect(sidebar).toHaveAttribute('data-compact', 'true');
      expect((await sidebar.boundingBox())!.width).toBeLessThan(wide);
      await expect.poll(async () => (await bar.boundingBox())!.width).toBeGreaterThan(barWidth);
      await expect(settings).toBeVisible();
      await page.reload();
      await expect(sidebar).toHaveAttribute('data-compact', 'true');
      await sidebar.getByRole('button', { name: 'توسيع القائمة', exact: true }).click();
      await expect(sidebar).not.toHaveAttribute('data-compact', 'true');
    } else {
      await expect(sidebar.locator('.workspace-sidebar-toggle')).toBeHidden();
    }
    if (page.viewportSize()!.width <= 1149) await page.locator('.workspace-drawer-toggle').click();
    await page
      .locator('.workspace-sidebar')
      .getByRole('button', { name: label, exact: true })
      .click();
    await expect(page.getByRole('heading', { name: label, level: 1, exact: true })).toBeVisible();
    await expect(page.locator('html')).toHaveCSS('overscroll-behavior-y', 'none');
    const tablist = page.getByRole('tablist', { name: 'تبويبات ' + label });
    const initial = tablist.getByRole('tab', { name: firstTab, exact: true });
    await expect(initial).toHaveAttribute('aria-selected', 'true');
    const draft = page.getByLabel('اسم الطبيب', { exact: true });
    if (system === 'ClinicOS') await draft.fill('طبيب تجريبي');
    await tablist.getByRole('tab', { name: otherTab, exact: true }).click();
    await expect(page.getByRole('tabpanel', { name: otherTab, exact: true })).toBeVisible();
    await expect(page.getByRole('tabpanel', { name: firstTab, exact: true })).toHaveCount(0);
    await expect(page.getByRole('tabpanel')).toHaveCount(1);
    await page.keyboard.press('Home');
    await expect(initial).toBeFocused();
    await expect(initial).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel', { name: firstTab, exact: true })).toBeVisible();
    await tablist.getByRole('tab', { name: 'التواصل', exact: true }).click();
    const contact = page.getByRole('tabpanel', { name: 'التواصل', exact: true });
    if (system === 'ClinicOS') {
      const me = await (await page.request.get('/api/auth/me')).json();
      const org = me.workspaces[0];
      const path = `/api/organizations/${org.id}/clinic/${org.branches[0].id}/communication-settings`;
      expect((await request.get(path)).status()).toBe(401);
      await expect(contact.getByRole('heading', { name: 'إعدادات التواصل' })).toBeVisible();
      const prescription = contact.getByRole('checkbox', { name: 'الوصفة الطبية', exact: true });
      const receipt = contact.getByRole('checkbox', { name: 'وصل الدفع', exact: true });
      const whatsapp = contact.getByRole('checkbox', { name: 'تفعيل واتساب لهذا الفرع' });
      const reminder = contact.getByRole('checkbox', { name: 'تفعيل تذكير المتابعة' });
      const days = contact.getByLabel('عدد الأيام قبل الموعد');
      const time = contact.getByLabel('ساعة التذكير (بتوقيت بغداد)');
      await expect(prescription).not.toBeChecked();
      await expect(whatsapp).not.toBeChecked();
      await expect(reminder).not.toBeChecked();
      await expect(days).toHaveValue('2');
      await expect(time).toHaveValue('10:00');
      await whatsapp.check();
      await reminder.check();
      await days.fill('3');
      await time.fill('09:30');
      await prescription.check();
      await receipt.check();
      await contact.getByRole('button', { name: 'حفظ إعدادات التواصل' }).click();
      await expect(contact.getByRole('status')).toHaveText('تم حفظ إعدادات التواصل.');
      const preferences = {
        whatsappEnabled: true,
        followUpReminderEnabled: true,
        followUpReminderDaysBefore: 3,
        followUpReminderLocalTime: '09:30',
      };
      expect(await (await page.request.get(path)).json()).toEqual({
        documentTypes: ['prescription', 'receipt'],
        ...preferences,
      });
      await initial.click();
      await tablist.getByRole('tab', { name: 'التواصل', exact: true }).click();
      await expect(whatsapp).toBeChecked();
      await expect(reminder).toBeChecked();
      await expect(days).toHaveValue('3');
      await expect(time).toHaveValue('09:30');
      await expect(contact.getByRole('button', { name: /إرسال/ })).toHaveCount(0);
      const legacy = await page.request.patch(path, {
        headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
        data: { documentTypes: ['prescription', 'receipt'] },
      });
      expect(legacy.ok()).toBeTruthy();
      expect(await legacy.json()).toEqual({
        documentTypes: ['prescription', 'receipt'],
        ...preferences,
      });
      const invalidTiming = await page.request.patch(path, {
        headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
        data: {
          documentTypes: [],
          followUpReminderDaysBefore: 0,
          followUpReminderLocalTime: '25:00',
        },
      });
      expect(invalidTiming.status()).toBe(400);
      const bad = await page.request.patch(path, {
        headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
        data: { documentTypes: ['prescription', 'unknown'] },
      });
      expect(bad.status()).toBe(400);
    } else {
      await expect(contact).toBeEmpty();
    }
    await tablist.getByRole('tab', { name: 'الإشعارات', exact: true }).click();
    const notifications = page.getByRole('tabpanel', { name: 'الإشعارات', exact: true });
    await expect(notifications.getByRole('heading', { name: 'إعدادات الإشعارات' })).toBeVisible();
    if (system === 'ClinicOS') {
      const me = await (await page.request.get('/api/auth/me')).json();
      const org = me.workspaces[0];
      const profileUrl = `/api/organizations/${org.id}/clinic/${org.branches[0].id}/profile`;
      const readProfile = async () => {
        const response = await page.request.get(profileUrl);
        expect(response.ok()).toBe(true);
        return response.json();
      };
      const original = await readProfile();
      await notifications.getByLabel('تنبيه الانتظار بعد دقائق').fill('45');
      await notifications.getByRole('button', { name: 'حفظ إعدادات الإشعارات' }).click();
      await expect(notifications.getByRole('status')).toHaveText('تم حفظ إعدادات الإشعارات.');
      expect(await readProfile()).toMatchObject({
        waitingAlertMinutes: 45,
        doctorName: original.doctorName,
      });
      await initial.click();
      await expect(draft).toHaveValue('طبيب تجريبي');
      await page.getByRole('button', { name: 'حفظ إعدادات العيادة' }).click();
      await expect(page.getByText('تم حفظ إعدادات العيادة.')).toBeVisible();
      expect(await readProfile()).toMatchObject({
        waitingAlertMinutes: 45,
        doctorName: 'طبيب تجريبي',
      });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
  });
}
