import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { provisionTestClient } from './client-fixture';
import { provisionSpecialist } from './specialist-fixture';
import { setTheme } from './theme-helper';

const systems = [
  ['ClinicOS', '/clinic', 'إعدادات العيادة', 'العيادة والدوام', 'الفريق والدعوات'],
  ['ClinicOS+', '/complex', 'إعدادات المجمع', 'بيانات المجمع', 'الغرف والدوام'],
  ['PharmaOS', '/systems/PharmaOS', 'إعدادات الصيدلية', 'بيانات الصيدلية', 'الفريق والدعوات'],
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
    const grip = sidebar.getByRole('separator', { name: 'تغيير عرض القائمة', exact: true });
    if (page.viewportSize()!.width > 1149) {
      const settings = sidebar.getByRole('button', { name: label, exact: true });
      const text = settings.locator('.workspace-sidebar-label');
      await expect(settings).toBeVisible();
      await expect(sidebar).toHaveCSS('transition-duration', '0.18s, 0.18s');
      const wide = (await sidebar.boundingBox())!.width;
      const textWidth = (await text.boundingBox())!.width;
      for (const theme of ['light', 'glass', 'dark', 'glass-dark']) {
        await setTheme(page, theme);
        await expect(text).toHaveCSS('font-size', '14px');
        await expect.poll(async () => (await text.boundingBox())!.width).toBe(textWidth);
      }
      const bar = page.locator('.global-theme');
      const barWidth = (await bar.boundingBox())!.width;
      const direction = await grip.evaluate((node) =>
        getComputedStyle(node).direction === 'rtl' ? -1 : 1,
      );
      const dragSidebar = async (distance: number, expectWidthDuringDrag?: number) => {
        // A restored width can be ready while the entry animation still covers the grip.
        await grip.hover();
        const box = (await grip.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + distance * direction, y, { steps: 6 });
        if (expectWidthDuringDrag !== undefined) {
          await expect
            .poll(async () => (await sidebar.boundingBox())!.width)
            .toBe(expectWidthDuringDrag);
          const clipped = (await text.boundingBox())!.width;
          expect(clipped).toBeGreaterThan(0);
          expect(clipped).toBeLessThan(textWidth);
        }
        await page.mouse.up();
      };
      await dragSidebar(-10, 210);
      await expect(grip).toHaveAttribute('aria-valuenow', '220');
      await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(wide);
      await dragSidebar(-30, 190);
      await expect(grip).toHaveAttribute('aria-valuenow', '76');
      await expect(sidebar).toHaveAttribute('data-compact', 'true');
      await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(76);
      await expect(text).toBeHidden();
      await expect(settings.locator('svg')).toBeVisible();
      await expect.poll(async () => (await bar.boundingBox())!.width).toBeGreaterThan(barWidth);
      await expect(settings).toBeVisible();
      await page.reload();
      await expect(grip).toHaveAttribute('aria-valuenow', '76');
      await expect(sidebar).toHaveAttribute('data-compact', 'true');
      await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(76);
      await dragSidebar(30, 106);
      await expect(grip).toHaveAttribute('aria-valuenow', '220');
      await expect(sidebar).not.toHaveAttribute('data-compact', 'true');
      await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(wide);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(sidebar).toHaveCSS('transition-duration', '0s');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    } else {
      await expect(sidebar.locator('.workspace-sidebar-resizer')).toBeHidden();
    }
    if (page.viewportSize()!.width <= 1149) await page.locator('.workspace-drawer-toggle').click();
    await page
      .locator('.workspace-sidebar')
      .getByRole('button', { name: label, exact: true })
      .click();
    const heading = system === 'ClinicOS' ? 'إعدادات العيادات' : label;
    await expect(page.getByRole('heading', { name: heading, level: 1, exact: true })).toBeVisible();
    await expect(page.locator('html')).toHaveCSS('overscroll-behavior-y', 'none');
    const tablist = page.getByRole('tablist', { name: 'تبويبات ' + heading });
    const initial = tablist.getByRole('tab', { name: firstTab, exact: true });
    await expect(initial).toHaveAttribute('aria-selected', 'true');
    const draft = page.getByLabel('اسم الطبيب', { exact: true });
    if (system === 'ClinicOS') {
      await expect(tablist.getByRole('tab', { name: 'القوالب الطبية' })).toHaveCount(0);
      const profile = page.getByRole('tabpanel', { name: firstTab, exact: true });
      await expect(profile.locator(':scope > section').last()).toHaveText(/إدارة القوالب الطبية/);
      await draft.fill('طبيب تجريبي');
    }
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
      await expect(prescription).not.toBeChecked();
      await prescription.check();
      await receipt.check();
      await contact.getByRole('button', { name: 'حفظ إعدادات التواصل' }).click();
      await expect(contact.getByRole('status')).toHaveText('تم حفظ إعدادات التواصل.');
      expect(await (await page.request.get(path)).json()).toEqual({
        documentTypes: ['prescription', 'receipt'],
      });
      const bad = await page.request.patch(path, {
        headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
        data: { documentTypes: ['prescription', 'unknown'] },
      });
      expect(bad.status()).toBe(400);
    } else if (system === 'PharmaOS') {
      await expect(contact.getByRole('heading', { name: 'إعدادات التواصل' })).toBeVisible();
      const receipt = contact.getByRole('checkbox', { name: 'وصل بيع الصيدلية', exact: true });
      await receipt.check();
      await contact.getByRole('button', { name: 'حفظ إعدادات التواصل' }).click();
      await expect(contact.getByRole('status')).toHaveText('تم حفظ إعدادات التواصل.');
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
      await tablist.getByRole('tab', { name: 'الخدمات والأسعار', exact: true }).click();
      const prices = page.getByRole('tabpanel', { name: 'الخدمات والأسعار', exact: true });
      await prices.getByLabel('أجرة الكشف الافتراضية بالدينار').fill('25000');
      await prices.getByRole('button', { name: 'حفظ الخدمات والأسعار' }).click();
      await expect(prices.getByRole('status')).toHaveText('تم حفظ الخدمات والأسعار.');
      expect(await readProfile()).toMatchObject({
        defaultFee: 25000,
        doctorName: original.doctorName,
      });
      await tablist.getByRole('tab', { name: 'الإشعارات', exact: true }).click();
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
        defaultFee: 25000,
      });
      await tablist.getByRole('tab', { name: 'إدارة البيانات', exact: true }).click();
      const data = page.getByRole('tabpanel', { name: 'إدارة البيانات', exact: true });
      const backup = await page.request.post(`/api/organizations/${org.id}/export`, {
        headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
        data: {},
      });
      expect(backup.ok()).toBe(true);
      const attachment = data.getByLabel('ملف نسخة ClinicOS', { exact: true });
      await expect(
        data.getByRole('button', { name: 'اختيار ملف البيانات', exact: true }),
      ).toBeVisible();
      await attachment.setInputFiles({
        name: 'backup.json',
        mimeType: 'application/json',
        buffer: await backup.body(),
      });
      await expect(data.getByRole('status')).toContainText('معاينة نسخة');
      await expect(data.getByText(/المرفقات الطبية ·/)).toBeVisible();
      await expect(data.getByRole('button', { name: 'اختيار زيارة للنقل' })).toHaveCount(0);
      await expect(data.getByRole('heading', { name: 'نسخ البيانات إلى نظام آخر' })).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
  });
}
