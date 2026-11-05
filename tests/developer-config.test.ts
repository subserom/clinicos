import { afterEach, describe, it, expect, vi } from 'vitest';
import { assertDeveloperConfiguration, developerDemoEmail } from '../apps/api/src/developer-config';
import { createApp } from '../apps/api/src/app';
afterEach(() => vi.unstubAllEnvs());
describe('developer demo runtime gate', () => {
  it.each(['production', 'test', '', undefined])(
    'never enables outside development (%s)',
    async (mode) => {
      vi.stubEnv('NODE_ENV', mode);
      vi.stubEnv('DEV_DEMO_ACCESS', 'true');
      vi.stubEnv('DEV_DEMO_EMAIL', 'developer@demo.clinicos.test');
      expect(developerDemoEmail()).toBeUndefined();
      expect(() => assertDeveloperConfiguration()).toThrow();
      await expect(createApp()).rejects.toThrow('forbidden outside');
    },
  );
  it.each(['false', 'TRUE', '1', '', undefined])('requires literal true (%s)', (value) => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('DEV_DEMO_ACCESS', value);
    vi.stubEnv('DEV_DEMO_EMAIL', 'developer@demo.clinicos.test');
    expect(developerDemoEmail()).toBeUndefined();
    expect(() => assertDeveloperConfiguration()).not.toThrow();
  });
  it('requires an explicit reserved synthetic identity', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('DEV_DEMO_ACCESS', 'true');
    for (const email of ['', 'developer@gmail.com', 'not-an-email']) {
      vi.stubEnv('DEV_DEMO_EMAIL', email);
      expect(() => assertDeveloperConfiguration()).toThrow();
    }
    vi.stubEnv('DEV_DEMO_EMAIL', 'Developer@Demo.Clinicos.Test');
    expect(developerDemoEmail()).toBe('developer@demo.clinicos.test');
  });
});
