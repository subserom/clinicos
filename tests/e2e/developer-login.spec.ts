import { test, expect } from '@playwright/test';

test('developer entry follows runtime gate and opens metadata-only Platform Admin', async ({
  page,
}, info) => {
  await page.goto('/login');
  await expect(
    page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last(),
  ).toBeVisible();
  const button = page.getByRole('button', { name: 'دخول كمطوّر', exact: true });
  if (process.env.DEV_LOGIN_E2E !== 'enabled') {
    await expect(button).toHaveCount(0);
    if (process.env.DEV_LOGIN_E2E === 'production-ui') {
      expect((await (await page.request.get('/api/auth/developer-access')).json()).enabled).toBe(
        true,
      );
      return;
    }
    const r = await page.request.post('/api/auth/developer-login', {
      headers: { Origin: 'http://localhost:3000', 'X-Clinicos-CSRF': '1' },
      data: {},
    });
    expect(r.status()).toBe(404);
    return;
  }
  await expect(button).toBeVisible();
  await button.click();
  await expect(
    page.getByRole('heading', { name: 'إدارة المنصة.', level: 1, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'قبول الدعوة', exact: true })).toHaveCount(0);
  const me = await (await page.request.get('/api/auth/me')).json();
  expect(me.user.platformAdmin).toBe(true);
  expect(me.user.email).toBe(process.env.DEV_DEMO_EMAIL);
  expect(me.workspaces).toEqual([]);
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'إدارة المنصة.', level: 1, exact: true }),
  ).toBeVisible();
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'مساحة العمل', exact: true }).click();
  await page.getByRole('button', { name: 'تسجيل الخروج', exact: true }).click();
  await expect(page.getByRole('button', { name: 'دخول كمطوّر', exact: true })).toBeVisible();
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
});
