import { submitAuth } from './auth-cooldown';
import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { database } from '../../apps/api/src/database';
import { hashPassword } from '../../apps/api/src/security';
import { loginPath } from '../../apps/web/app/components/systems/login-catalog';
import { systems } from '../../packages/contracts/src/platform';
import { provisionTestClient } from './client-fixture';
import { provisionSystemEntity } from './specialist-fixture';

async function signIn(page: Page, username: string, password: string) {
  await page.getByLabel('اسم المستخدم', { exact: true }).fill(username);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(password);
  await submitAuth(page, page.getByRole('button', { name: 'تسجيل الدخول', exact: true }), 'login');
}

async function changePassword(page: Page, current: string, replacement: string) {
  await page.getByLabel('كلمة المرور الحالية', { exact: true }).fill(current);
  await page.getByLabel('كلمة المرور الجديدة', { exact: true }).fill(replacement);
  await page.getByLabel('تأكيد كلمة المرور الجديدة', { exact: true }).fill(replacement);
  await submitAuth(
    page,
    page.getByRole('button', { name: 'حفظ كلمة المرور وإنهاء الجلسات', exact: true }),
    'change-password',
  );
}

const destinations = {
  ClinicOS: '/clinic?system=ClinicOS',
  'ClinicOS+': '/complex',
  PharmaOS: '/systems/PharmaOS',
  LabOS: '/systems/LabOS?specialty=radiology',
  VetOS: '/vet',
};

for (const system of systems) {
  test(`${system} keeps its selection through a mandatory password change`, async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(180000);
    const temporary = randomBytes(6).toString('hex');
    const replacement = randomBytes(2).toString('hex');
    let username = 'password-flow-' + randomUUID();
    if (system === 'PharmaOS' || system === 'LabOS' || system === 'VetOS') {
      ({ username } = await provisionSystemEntity(context, baseURL!, system));
      await context.clearCookies();
    } else {
      await provisionTestClient(
        context,
        baseURL!,
        {
          clientType: system === 'ClinicOS+' ? 'medical_complex' : 'doctor',
          name: 'Synthetic account',
          username,
          password: temporary,
          organizationName: 'Synthetic password flow',
          branchName: 'Synthetic branch',
        },
        false,
      );
    }

    const db = database();
    try {
      const user = await db.user.update({
        where: { username },
        data: { mustChangePassword: true, passwordHash: await hashPassword(temporary) },
      });
      if (system === 'LabOS') {
        await db.membership.updateMany({
          where: { userId: user.id },
          data: { labScopes: ['radiology'] },
        });
      }
    } finally {
      await db.$disconnect();
    }

    const login = loginPath(system);
    const selected = login + (system === 'LabOS' ? '?specialty=radiology' : '');
    await page.goto(login + '?returnTo=https%3A%2F%2Fexample.invalid');
    if (system === 'LabOS') await page.getByLabel('اختصاص LabOS').selectOption('radiology');
    await signIn(page, username, temporary);
    await expect(page).toHaveURL(baseURL + selected);
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'غيّر كلمة المرور المؤقتة قبل المتابعة' }),
    ).toBeVisible();

    // The workspace's auth redirect must retain the lab specialty as well.
    const resume = system === 'LabOS' ? '/login?system=LabOS&specialty=radiology' : selected;
    if (system === 'LabOS') {
      await page.goto(destinations.LabOS);
      await expect(page).toHaveURL(baseURL + resume);
    }
    await changePassword(page, temporary, replacement);
    await expect(
      page.locator('header').getByRole('link', { name: system, exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(baseURL + resume);
    expect((await page.request.get('/api/auth/me')).status()).toBe(401);
    await page.reload();

    if (system === 'LabOS') {
      const specialty = page.getByLabel('اختصاص LabOS');
      await expect(specialty).toHaveValue('radiology');
      await specialty.selectOption('pathology');
      await signIn(page, username, replacement);
      await expect(page.locator('#signin-error')).toContainText('النظام أو الاختصاص غير مخوّل');
      await expect(page).toHaveURL(baseURL + resume);
      await specialty.selectOption('radiology');
    }

    await signIn(page, username, replacement);
    await expect(page).toHaveURL(baseURL + destinations[system]);
    await expect(
      page.getByRole('heading', {
        name: system === 'ClinicOS' ? 'مساحة العمل' : 'نظرة عامة',
        exact: true,
      }),
    ).toBeVisible();

    if (system === 'LabOS') {
      for (const denied of ['/systems/PharmaOS', '/systems/LabOS?specialty=pathology']) {
        await page.goto(denied);
        await expect(page.getByRole('heading', { name: 'الاختيار غير متاح لحسابك' })).toBeVisible();
        await expect(page).toHaveURL(baseURL + denied);
      }
    }

    if (system === 'ClinicOS') {
      await page.goto('/clinic?view=settings');
      await page.getByRole('tab', { name: 'الحساب والأمان', exact: true }).click();
      await expect(
        page.getByRole('heading', { name: 'تغيير كلمة المرور', exact: true }),
      ).toBeVisible();
      await changePassword(page, replacement, randomBytes(6).toString('hex'));
      await expect(page).toHaveURL(baseURL + '/login');
      expect((await page.request.get('/api/auth/me')).status()).toBe(401);
    }
  });
}

test('unknown selections do not fall back to a different system or specialty', async ({
  request,
}) => {
  for (const path of [
    '/login?system=https%3A%2F%2Fexample.invalid',
    '/login/labos?specialty=unknown',
  ]) {
    expect((await request.get(path, { maxRedirects: 0 })).status()).toBe(404);
  }
});
