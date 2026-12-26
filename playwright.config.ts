import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
    ...(process.env.CHROMIUM_PATH
      ? { launchOptions: { executablePath: process.env.CHROMIUM_PATH } }
      : {}),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
    {
      name: 'tablet',
      testMatch: [
        '**/v1-hardening.spec.ts',
        '**/system-operations.spec.ts',
        '**/pharma-workspace.spec.ts',
        '**/system-connections.spec.ts',
        '**/clinic-secretary.spec.ts',
      ],
      use: { ...devices['iPad Mini'], defaultBrowserType: 'chromium' },
    },
  ],
});
