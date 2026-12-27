import { describe, expect, it } from 'vitest';
import { assertDemoBundle, assertDemoTarget } from '../scripts/build-vercel-demo.mjs';

describe('hosted OS demo', () => {
  const env = {
    VERCEL: '1',
    VERCEL_ENV: 'production',
    DATABASE_URL: 'postgresql://db.example.test/os_demo?sslmode=require&channel_binding=require',
  };
  const entry = '../../../../../api/dist/apps/api/src/app.js';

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

  it('requires the API in the deployment trace', () => {
    expect(() => assertDemoBundle([])).toThrow(/API/);
  });

  it.each(['../api/dist/.data/attachments/file', '../../.env', '.env.production'])(
    'excludes %s from the API deployment',
    (file) => {
      expect(() => assertDemoBundle([entry, file])).toThrow(/Private/);
    },
  );
});
