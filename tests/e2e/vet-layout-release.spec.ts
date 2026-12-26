import { expect, test } from '@playwright/test';
import { database } from '../../apps/api/src/database';
import { digest, token } from '../../apps/api/src/security';
import { addDays, baghdadDay } from '../../packages/config/src/clinic-time';
import { provisionSystemEntity } from './specialist-fixture';
import { setTheme } from './theme-helper';

test('VetOS release views fit the clinic display and share the four themes', async ({
  page,
  context,
  baseURL,
}, info) => {
  test.skip(info.project.name !== 'desktop');
  test.setTimeout(150000);
  await provisionSystemEntity(context, baseURL!, 'VetOS');
  const {
    workspaces: [
      {
        id: org,
        branches: [{ id: branch }],
      },
    ],
  } = await (await page.request.get('/api/auth/me')).json();
  const base = '/api/vet/' + org + '/branches/' + branch;
  const { settings } = await (await page.request.get(base)).json();
  expect(
    (
      await page.request.patch(base + '/settings', {
        headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
        data: { ...settings, farmsEnabled: true },
      })
    ).ok(),
  ).toBeTruthy();
  const sizes = [
    { width: 1366, height: 768 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
  ];
  const controlRows: Record<string, string[]> = {
    animals: ['.vet-record-filters :is(input, button)'],
    queue: [
      '.vet-reception .reception-filters :is(input, select)',
      '.vet-queue-toolbar :is(.intercom-talk, a.ui-button)',
    ],
    stock: ['.ui-card > .actions:has(> .field) :is(input[type="search"], button.primary)'],
    work: ['.vet-work-toolbar :is(.intercom-talk, button.ui-button)'],
  };
  for (const view of [
    'animals',
    'queue',
    'work',
    'vaccines',
    'stock',
    'surgeries',
    'farms',
    'accounts',
    'reports',
  ]) {
    await page.goto('/vet?view=' + view);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    for (const size of sizes) {
      await page.setViewportSize(size);
      for (const selector of controlRows[view] ?? []) {
        const controls = page.locator(selector);
        await expect(controls.nth(1)).toBeVisible();
        const boxes = await controls.evaluateAll((nodes) =>
          nodes.map((node) => {
            const { top, height } = node.getBoundingClientRect();
            return { top, height };
          }),
        );
        for (const box of boxes) {
          const message = selector + ' @ ' + size.width;
          expect(Math.abs(box.height - boxes[0].height), message).toBeLessThanOrEqual(1);
          if (size.width >= 768)
            expect(Math.abs(box.top - boxes[0].top), message).toBeLessThanOrEqual(1);
        }
      }
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
          message: view + '@' + size.width,
        })
        .toBeLessThanOrEqual(size.width);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const theme of ['light', 'dark', 'glass', 'glass-dark']) {
    await setTheme(page, theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      1440,
    );
  }
  const latest = (await (await page.request.get(base)).json()).settings;
  expect(
    (
      await page.request.patch(base + '/settings', {
        headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
        data: { ...latest, locale: 'en' },
      })
    ).ok(),
  ).toBeTruthy();
  await page.goto('/vet?view=accounts');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible();
});

test('VetOS separates clinical, reception and finance access and blocks expired subscriptions', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(95000);
  const provisioning = await browser.newContext({ baseURL });
  const db = database();
  try {
    await provisionSystemEntity(provisioning, baseURL!, 'VetOS');
    const {
      workspaces: [
        {
          id: org,
          branches: [{ id: branch }],
        },
      ],
    } = await (await provisioning.request.get('/api/auth/me')).json();
    const base = '/api/vet/' + org + '/branches/' + branch;
    const sibling = await db.branch.create({
      data: { organizationId: org, name: 'فرع غير مخوّل' },
    });
    const passwordHash = await db.user.findFirstOrThrow({
      where: { memberships: { some: { organizationId: org } } },
      select: { passwordHash: true },
    });
    const endpointAccess = [
      { key: 'owner', work: true, queue: true, accounts: true },
      { key: 'admin', work: true, queue: true, accounts: true },
      { key: 'doctor', work: true, queue: true, accounts: false },
      { key: 'vet_assistant', work: false, queue: false, accounts: false },
      { key: 'receptionist', work: false, queue: true, accounts: false },
      { key: 'accountant', work: false, queue: false, accounts: true },
    ];
    const day = baghdadDay();
    for (const role of endpointAccess) {
      const actor = await browser.newContext({ baseURL });
      try {
        const account = await db.user.create({
          data: { name: role.key, username: 'vet-role-' + crypto.randomUUID(), ...passwordHash },
        });
        const grant = await db.role.findUniqueOrThrow({
          where: { organizationId_systemKey: { organizationId: org, systemKey: role.key } },
        });
        await db.membership.create({
          data: {
            organizationId: org,
            userId: account.id,
            roleId: grant.id,
            branches: { create: { branchId: branch } },
          },
        });
        const session = token();
        await db.session.create({
          data: {
            userId: account.id,
            tokenHash: digest(session),
            expiresAt: new Date(Date.now() + 300000),
          },
        });
        await actor.addCookies([{ name: 'clinicos_session', value: session, url: baseURL! }]);
        for (const [path, permitted] of [
          ['/records/animals', true],
          ['/visits', role.work],
          ['/appointments?day=' + day, role.queue],
          ['/invoices', role.accounts],
        ] as const) {
          const res = await actor.request.get(base + path);
          expect(res.status(), role.key + ' ' + path).toBe(permitted ? 200 : 403);
        }
        const other = await actor.request.get(
          '/api/vet/' + org + '/branches/' + sibling.id + '/records/animals',
        );
        expect(other.status(), role.key).toBe(403);
      } finally {
        await actor.close();
      }
    }
    const period = await db.platformPeriod.findFirstOrThrow({ where: { organizationId: org } });
    await db.platformPeriodEnd.create({ data: { periodId: period.id, endsOn: addDays(day, -1) } });
    const inactive = await provisioning.request.get(base + '/records/animals');
    expect(inactive.status()).toBe(403);
    expect(await inactive.json()).toMatchObject({ code: 'SUBSCRIPTION_INACTIVE' });
  } finally {
    await provisioning.close();
    await db.$disconnect();
  }
});
