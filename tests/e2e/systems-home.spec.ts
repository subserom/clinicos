import { vetFixture } from '../vet-fixture';
import { setTheme } from './theme-helper';
import 'dotenv/config';
import { test, expect } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { database } from '../../apps/api/src/database';
import { hashPassword, token, digest } from '../../apps/api/src/security';
import { systems } from '../../packages/contracts/src/platform';
import { baghdadDay } from '../../packages/config/src/clinic-time';
let db: ReturnType<typeof database>, adminId: string, raw: string;
const pass = randomBytes(6).toString('hex'),
  accounts: Record<string, string> = {};
test.beforeAll(async () => {
  if (
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.match(/_(test|demo)$/)
  )
    throw Error('Synthetic database required');
  db = database();
  const admin = await db.user.create({
    data: {
      name: 'Synthetic systems UI',
      passwordHash: await hashPassword(pass),
      platformAdmin: true,
    },
  });
  adminId = admin.id;
  raw = token();
  await db.session.create({
    data: { userId: adminId, tokenHash: digest(raw), expiresAt: new Date(Date.now() + 600000) },
  });
});
test.afterAll(async () => {
  await db.session.deleteMany({ where: { userId: adminId } });
  await db.user.delete({ where: { id: adminId } });
  await db.$disconnect();
});
test('all systems share the OS mark and use their selected login, enforce lab specialty and preserve theme across navigation', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(180000);
  const submitLogin = async () => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const response = page.waitForResponse(
        (r) => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
      if ((await response).status() !== 429) return;
      await expect(page.locator('#signin-error')).toContainText('محاولات دخول كثيرة');
      await page.waitForTimeout(10000);
    }
    throw Error('Login rate limit did not recover');
  };
  for (const system of systems) {
    const username = 'system-ui-' + randomUUID();
    accounts[system] = username;
    const provision = await page.request.post('/api/platform/entities', {
      headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1', Cookie: 'clinicos_session=' + raw },
      data: {
        system,
        name: 'Synthetic ' + system,
        governorate: 'ذي قار',
        phone: '000',
        accountName: 'Synthetic manager',
        username,
        password: pass,
        labSpecialties: system === 'LabOS' ? ['pathology'] : [],
        ...(system === 'VetOS' ? { vet: vetFixture } : {}),
        period: {
          planName: 'Synthetic free',
          kind: 'free',
          startsOn: baghdadDay(),
          price: 0,
          paid: 0,
          requestKey: randomUUID(),
        },
      },
    });
    expect(provision.status()).toBe(201);
    await page.context().clearCookies();
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'اختر النظام المناسب لعملك', exact: true }),
    ).toBeVisible();
    const homeMark = page.locator('header a[href="/"] svg.os-icon');
    await expect(homeMark).toBeVisible();
    const paths = await homeMark
      .locator('path')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('d')));
    expect(paths).toHaveLength(3);
    const card = page.getByRole('article', { name: system, exact: true });
    await expect(card.locator('svg.os-icon')).toBeVisible();
    expect(
      await card
        .locator('svg.os-icon path')
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('d'))),
    ).toEqual(paths);
    await setTheme(page, 'dark');
    const bar = page.locator('.global-theme');
    await expect(bar).toHaveCSS('background-color', 'rgb(16, 30, 42)');
    await page.getByRole('link', { name: 'اختيار نظام ' + system, exact: true }).click();
    await expect(
      page.locator('header').getByRole('link', { name: system, exact: true }),
    ).toBeVisible();
    const loginMark = page.locator('header svg.os-icon');
    await expect(loginMark).toBeVisible();
    expect(
      await page.locator('header a').evaluateAll((links) =>
        links.every((link) => {
          const { left, right } = link.getBoundingClientRect();
          return left >= 0 && right <= window.innerWidth;
        }),
      ),
    ).toBe(true);
    await expect(loginMark.locator('path').first()).toHaveCSS('fill', 'rgb(0, 191, 174)');
    await expect(loginMark.locator('path').last()).toHaveCSS('fill', 'rgb(255, 255, 255)');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(bar).toHaveCSS('background-color', 'rgb(16, 30, 42)');
    await page.getByLabel('اسم المستخدم', { exact: true }).fill(username);
    await page.getByLabel('كلمة المرور', { exact: true }).fill(pass);
    if (system === 'LabOS') {
      await page.getByLabel('اختصاص LabOS').selectOption('radiology');
      await submitLogin();
      await expect(page.locator('#signin-error')).toContainText('غير مخوّل');
      await page.getByLabel('اختصاص LabOS').selectOption('pathology');
    }
    await submitLogin();
    const intro = page.getByRole('status').filter({ has: page.locator('svg.os-icon') });
    await expect(intro).toHaveText(system);
    await page.waitForURL((url) => !url.pathname.startsWith('/login'));
    if (system === 'ClinicOS') {
      await page.getByRole('button', { name: 'إضافة عيادة', exact: true }).click();
      await page
        .getByRole('dialog')
        .getByLabel('اسم العيادة', { exact: true })
        .fill('Synthetic primary clinic');
      await page
        .getByRole('dialog')
        .getByLabel('الموقع', { exact: true })
        .fill('Synthetic Baghdad');
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'حفظ العيادة', exact: true })
        .click();
    }
    await expect(
      page.getByRole('heading', {
        name: system === 'ClinicOS' ? 'مساحة العمل' : 'نظرة عامة',
        exact: true,
      }),
    ).toBeVisible();
    const sidebarBrand = page.locator('.workspace-sidebar-brand');
    await expect(sidebarBrand).toContainText(system);
    await expect(sidebarBrand.locator('svg.os-icon')).toHaveCount(1);
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('os-intro-handoff')))
      .toBeNull();
    expect(await intro.count()).toBe(0);
    await page.reload();
    await expect(intro).toHaveText(system);
    await expect(intro).toBeHidden();
    await expect(sidebarBrand).toContainText(system);
    if (system === 'PharmaOS') {
      await page.goto('/');
      await page.getByRole('link', { name: 'اختيار نظام PharmaOS', exact: true }).click();
      await expect(intro).toHaveText('PharmaOS');
      await expect(intro).toBeHidden();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.reload();
      await expect(sidebarBrand).toContainText(system);
      await expect(intro).toHaveCount(0);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
    if (info.project.name === 'desktop') {
      await page.screenshot({ path: info.outputPath('workspace-' + system + '.png') });
    }
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(16, 30, 42)');
    if (system === 'LabOS') {
      await page.goto('/systems/LabOS?specialty=radiology');
      await expect(
        page.getByRole('heading', { name: 'الاختيار غير متاح لحسابك', exact: true }),
      ).toBeVisible();
    }
  }
  await page.context().clearCookies();
  await page.goto('/');
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath('systems-' + theme + '.png'), fullPage: true });
    await page.getByRole('link', { name: 'اختيار نظام LabOS', exact: true }).click();
    await page.screenshot({ path: info.outputPath('login-' + theme + '.png'), fullPage: true });
    await page.getByRole('link', { name: 'العودة لاختيار النظام', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  }
  for (const width of [768, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
  }
  await setTheme(page, 'system');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem('clinicos-theme'))).toBe('system');
});
