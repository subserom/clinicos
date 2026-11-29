import type { Browser, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import { database } from '../../apps/api/src/database';
import { hashPassword, token, digest } from '../../apps/api/src/security';
export async function reportStaff(
  browser: Browser,
  baseURL: string,
  org: string,
  branch: string,
  key = 'receptionist',
) {
  const u = new URL(process.env.DATABASE_URL || '');
  if (!['localhost', '127.0.0.1'].includes(u.hostname) || !u.pathname.match(/_(demo|test)$/))
    throw Error('Synthetic local database required');
  const db = database(),
    context = await browser.newContext({ baseURL });
  try {
    const role = await db.role.findUniqueOrThrow({
        where: { organizationId_systemKey: { organizationId: org, systemKey: key } },
      }),
      user = await db.user.create({
        data: {
          name: 'موظف تقرير صناعي',
          username: 'report-browser-staff-' + randomUUID(),
          passwordHash: await hashPassword(randomBytes(6).toString('hex')),
        },
      }),
      member = await db.membership.create({
        data: { organizationId: org, userId: user.id, roleId: role.id, organizationWide: false },
      });
    await db.membershipBranch.create({
      data: { organizationId: org, membershipId: member.id, branchId: branch },
    });
    const raw = token();
    await db.session.create({
      data: { userId: user.id, tokenHash: digest(raw), expiresAt: new Date(Date.now() + 3600000) },
    });
    await context.addCookies([
      { name: 'clinicos_session', value: raw, url: baseURL, httpOnly: true, sameSite: 'Lax' },
    ]);
    return context;
  } catch (e) {
    await context.close();
    throw e;
  } finally {
    await db.$disconnect();
  }
}
export async function reportGo(page: Page, label: string) {
  const menu = page.getByRole('button', { name: 'فتح القائمة', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.locator('.clinic-sidebar').getByRole('button', { name: label, exact: true }).click();
}
export async function openNotifications(page: Page) {
  await page.getByRole('button', { name: /^الإشعارات/ }).click();
  await expect(page.getByRole('heading', { name: 'إشعاراتي', exact: true })).toBeVisible();
}
