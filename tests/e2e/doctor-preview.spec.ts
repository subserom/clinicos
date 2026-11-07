import 'dotenv/config';
import { test, expect } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import { database } from '../../apps/api/src/database';
import { hashPassword, digest, token } from '../../apps/api/src/security';

const password = randomBytes(6).toString('hex');
const suffix = randomUUID();
const username = `preview-${suffix}`;
const ordinary = `reader-${suffix}`;
let db: ReturnType<typeof database>;
test.beforeAll(async () => {
  if (
    !process.env.DATABASE_URL ||
    !/_(test|demo)$/.test(new URL(process.env.DATABASE_URL).pathname)
  )
    throw new Error('Preview browser tests require an isolated _test or _demo API database');
  db = database();
  for (const [name, platformAdmin] of [
    [username, true],
    [ordinary, false],
  ] as const)
    await db.user.create({
      data: {
        username: name,
        name: 'Synthetic preview tester',
        passwordHash: await hashPassword(password),
        platformAdmin,
      },
    });
});
test.afterAll(async () => {
  if (db) {
    await db.session.deleteMany({ where: { user: { username: { in: [username, ordinary] } } } });
    await db.user.deleteMany({ where: { username: { in: [username, ordinary] } } });
    await db.$disconnect();
  }
});
test('preview rejects anonymous and ordinary accounts on the server', async ({
  request,
  baseURL,
}) => {
  const anonymous = await request.get('/doctor-preview', { maxRedirects: 0 });
  expect(anonymous.status()).toBe(307);
  const user = await db.user.findUniqueOrThrow({ where: { username: ordinary } });
  const raw = token();
  await db.session.create({
    data: { userId: user.id, tokenHash: digest(raw), expiresAt: new Date(Date.now() + 600000) },
  });
  const denied = await request.get('/doctor-preview', {
    maxRedirects: 0,
    headers: { Cookie: `clinicos_session=${raw}` },
  });
  expect(denied.status()).toBe(307);
});
test('admin explores clearly labeled synthetic doctor workspace without medical writes', async ({
  page,
  baseURL,
}) => {
  const user = await db.user.findUniqueOrThrow({ where: { username } });
  const raw = token();
  await db.session.create({
    data: { userId: user.id, tokenHash: digest(raw), expiresAt: new Date(Date.now() + 600000) },
  });
  await page
    .context()
    .addCookies([
      { name: 'clinicos_session', value: raw, url: baseURL!, httpOnly: true, sameSite: 'Lax' },
    ]);
  await page.goto('/login');
  await page.getByRole('link', { name: 'معاينة واجهة الطبيب', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'يوم منظّم، ورعاية أفضل.' })).toBeVisible();
  await expect(page.getByText(/بيانات وهمية فقط/)).toBeVisible();
  const mutations: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/') && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(r.method()))
      mutations.push(r.url());
  });
  await page.getByRole('button', { name: /مراجع تجريبي 02/ }).click();
  await expect(page.getByRole('heading', { name: 'مراجع تجريبي 02', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'المؤشرات الحيوية', exact: true }).click();
  await expect(page.getByText('قيم وهمية لتوضيح طريقة العرض فقط.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'كتابة وصفة', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { name: 'An organized day. Better care.' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  expect(mutations).toEqual([]);
});
