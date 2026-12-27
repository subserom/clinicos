import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertDemoBundle, assertDemoTarget } from '../scripts/build-vercel-demo.mjs';

describe('hosted OS demo', () => {
  const env = {
    VERCEL: '1',
    VERCEL_ENV: 'production',
    DATABASE_URL: 'postgresql://db.example.test/os_demo?sslmode=require&channel_binding=require',
  };
  const entry = '../../../../../api/dist/vercel.cjs';

  it('accepts a dedicated TLS database and the compiled API', () => {
    expect(assertDemoTarget(env)).toEqual({
      bootstrap: undefined,
      migration: env.DATABASE_URL,
      runtime: env.DATABASE_URL,
    });
    expect(() =>
      assertDemoBundle([entry, '../../node_modules/.prisma/client/index.js']),
    ).not.toThrow();
  });

  it('uses a direct connection to provision once and the chosen pool for the API', () => {
    const DATABASE_URL = 'postgresql://ep-test-pooler.eu.aws.neon.tech/neondb?sslmode=require';
    const direct = DATABASE_URL.replace('-pooler', '');
    expect(assertDemoTarget({ ...env, DATABASE_URL })).toEqual({
      bootstrap: direct,
      migration: direct.replace('neondb', 'os_demo'),
      runtime: DATABASE_URL.replace('neondb', 'os_demo'),
    });
  });

  it.each(['preview', 'development', ''])('blocks %s deployments', (VERCEL_ENV) => {
    expect(() => assertDemoTarget({ ...env, VERCEL_ENV })).toThrow(/production/);
  });

  it.each([
    'postgresql://db.example.test/production?sslmode=require',
    'postgresql://ep-test.eu.aws.neon.tech.example.test/neondb?sslmode=require',
    'postgresql://db.example.test/os_demo?sslmode=disable',
    'postgresql://db.example.test/os_demo?sslmode=require&sslmode=disable',
    'postgresql://db.example.test/os_demo?sslmode=require&database=production',
    'postgresql://db.example.test/os_demo',
    'not-a-database',
  ])('rejects an unsafe target %s before migration', (DATABASE_URL) => {
    expect(() => assertDemoTarget({ ...env, DATABASE_URL })).toThrow(/os_demo/);
  });

  it('requires the bundled API even when the unbundled tsc output is present', () => {
    expect(() => assertDemoBundle([])).toThrow(/API/);
    expect(() => assertDemoBundle(['../../../../../api/dist/apps/api/src/app.js'])).toThrow(/API/);
  });

  it.each(['../api/dist/.data/attachments/file', '../../.env', '.env.production'])(
    'excludes %s from the API deployment',
    (file) => {
      expect(() => assertDemoBundle([entry, file])).toThrow(/Private/);
    },
  );
});

describe('hosted sign-in URLs', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function rules(deployment: string, branch: string, hosted = true) {
    vi.stubEnv('APP_ORIGIN', undefined);
    vi.stubEnv('VERCEL', hosted ? '1' : undefined);
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'example.vercel.app');
    vi.stubEnv('VERCEL_URL', deployment);
    vi.stubEnv('VERCEL_BRANCH_URL', branch);
    const { default: config } = await import('../apps/web/next.config');
    return config.redirects!();
  }

  it('redirects entry pages on both generated aliases to the configured origin', async () => {
    const hosts = ['example-123.vercel.app', 'example-git-main.vercel.app'] as const;
    const redirects = await rules(...hosts);
    for (const host of hosts) {
      expect(redirects).toContainEqual({
        source: '/login/:path*',
        has: [{ type: 'host', value: host }],
        destination: 'https://example.vercel.app/login/:path*',
        permanent: false,
      });
    }
    expect(
      redirects.every(({ source }) => ['/', '/login/:path*', '/join', '/welcome'].includes(source)),
    ).toBe(true);
  });

  it('never redirects production to itself or trusts an arbitrary host', async () => {
    expect(await rules('example.vercel.app', 'example.vercel.app.invalid')).toEqual([]);
  });

  it('leaves other hosting and development unchanged', async () => {
    expect(await rules('example-123.vercel.app', 'example-git-main.vercel.app', false)).toEqual([]);
  });
});
