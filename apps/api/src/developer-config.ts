import { z } from 'zod';

export const DEVELOPER_DEMO_KEY = 'temporary-developer-demo';

export function developerDemoEmail(): string | undefined {
  if (process.env.NODE_ENV !== 'development' || process.env.DEV_DEMO_ACCESS !== 'true') return;
  const email = process.env.DEV_DEMO_EMAIL?.trim().toLowerCase();
  if (!email || !z.email().max(254).safeParse(email).success || !email.endsWith('.test')) return;
  return email;
}

export function assertDeveloperConfiguration(): void {
  if (process.env.DEV_DEMO_ACCESS !== 'true') return;
  if (process.env.NODE_ENV !== 'development') {
    throw new Error('DEV_DEMO_ACCESS is forbidden outside NODE_ENV=development');
  }
  if (!developerDemoEmail()) {
    throw new Error('DEV_DEMO_EMAIL must explicitly identify a synthetic .test account');
  }
}
