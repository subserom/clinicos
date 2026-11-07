import { test, expect } from '@playwright/test';
import { provisionTestClient } from './client-fixture';

test('systems home opens first, routes ClinicOS to sign-in and clearly explains unavailable products', async ({
  page,
}, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1672, height: 941 });
  const mutations: string[] = [];
  page.on('request', (request) => {
    if (
      request.url().includes('/api/') &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())
    )
      mutations.push(request.url());
  });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'اختار النظام المناسب لعملك', exact: true }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(4);
  expect(
    await cards.evaluateAll((elements) =>
      elements.map((element) => element.getAttribute('aria-label')),
    ),
  ).toEqual(['ClinicOS', 'ClinicOS+', 'PharmaOS', 'LabOS']);
  if (info.project.name === 'desktop') {
    const boxes = await cards.evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().x),
    );
    expect(boxes).toEqual([...boxes].sort((a, b) => b - a));
  }
  await page.screenshot({ path: info.outputPath('systems-home.png'), fullPage: true });
  for (const name of ['ClinicOS+', 'PharmaOS', 'LabOS']) {
    const card = page.getByRole('article', { name, exact: true });
    await expect(card.getByText('قيد التجهيز', { exact: true })).toBeVisible();
    const select = card.getByRole('button', {
      name: `اختيار نظام ${name} — قيد التجهيز`,
      exact: true,
    });
    await select.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(dialog).toContainText('هذا النظام قيد التجهيز');
    if (name === 'PharmaOS')
      await dialog.getByRole('button', { name: 'العودة للأنظمة', exact: true }).click();
    else await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(select).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
  }
  expect(mutations).toEqual([]);
  for (const width of [768, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
  }
  await page.getByRole('link', { name: 'اختيار نظام ClinicOS', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'العودة للرئيسية', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('link', { name: 'تسجيل الدخول', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/welcome');
  await expect(
    page.getByRole('heading', { name: 'اختار النظام المناسب لعملك', exact: true }),
  ).toBeVisible();
});

test('selecting ClinicOS reuses an existing account session without exposing workspace data on the public home', async ({
  page,
  baseURL,
}) => {
  const username = `systems-${crypto.randomUUID()}`;
  await provisionTestClient(page.context(), baseURL!, {
    name: 'Synthetic systems tester',
    username,
    password: 'testpass',
    organizationName: 'Synthetic private organization',
    branchName: 'Main',
  });
  const session = (await page.context().cookies()).find(
    (cookie) => cookie.name === 'clinicos_session',
  )!.value;
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'اختار النظام المناسب لعملك', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Synthetic private organization', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'اختيار نظام ClinicOS', exact: true }).click();
  await expect(page.getByRole('heading', { name: /أهلاً بعودتك/ })).toBeVisible();
  const me = await (await page.request.get('/api/auth/me')).json();
  expect(me.user.username).toBe(username);
  expect(me.user.platformAdmin).toBe(false);
  expect(
    (await page.context().cookies()).find((cookie) => cookie.name === 'clinicos_session')!.value,
  ).toBe(session);
  await page.goto('/clinic');
  const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('link', { name: 'إدارة المؤسسة والعملاء', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: /أهلاً بعودتك/ })).toBeVisible();
});
