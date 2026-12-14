import { type Locator, type Page } from '@playwright/test';

export async function submitAuth(page: Page, button: Locator, action: 'login' | 'change-password') {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = page.waitForResponse(
      (reply) => reply.url().endsWith('/api/auth/' + action) && reply.request().method() === 'POST',
    );
    await button.click();
    const result = await response;
    if (result.status() !== 429) return result;
    // Browser workers share one IP on the test server. Respect its normal cooldown.
    const seconds = Number((await result.headerValue('retry-after')) || 60);
    await new Promise((resolve) =>
      setTimeout(resolve, Math.min(60, Math.max(1, seconds)) * 1000 + 250),
    );
  }
  throw new Error('Authentication rate limit did not recover');
}
