import { describe, it, expect } from 'vitest';
import { parse } from 'dotenv';
import { prepareDemoConfiguration, assertSafeVolume } from '../scripts/setup-demo.mjs';

describe('safe setup for a fresh local demo Codespace', () => {
  it('creates private local demo configuration when DATABASE_URL is completely absent', () => {
    const plan = prepareDemoConfiguration('', {}, () => 'synthetic_generated_credential');
    const file = parse(plan.text),
      url = new URL(file.DATABASE_URL);
    expect(url.hostname).toBe('127.0.0.1');
    expect(url.pathname).toBe('/clinicos_demo');
    expect(url.username).toBe('clinicos');
    expect(file.POSTGRES_PASSWORD).toBe(decodeURIComponent(url.password));
    expect(file.NODE_ENV).toBe('development');
    expect(file.DEV_DEMO_ACCESS).toBe('false');
    expect(file.APP_ORIGIN).toBe('http://localhost:3000');
    expect(Object.keys(file).some((k) => k.startsWith('NEXT_PUBLIC_'))).toBe(false);
    expect(plan.generatedCredentials).toBe(true);
  });
  it('generates fresh credentials for new environments and is stable once configured', () => {
    const first = prepareDemoConfiguration(''),
      second = prepareDemoConfiguration('');
    expect(first.environment.POSTGRES_PASSWORD).not.toBe(second.environment.POSTGRES_PASSWORD);
    const repeat = prepareDemoConfiguration(first.text);
    expect(repeat.text).toBe(first.text);
    expect(repeat.environment.DATABASE_URL).toBe(first.environment.DATABASE_URL);
    expect(repeat.generatedCredentials).toBe(false);
  });
  it('fills empty dotenv placeholders without creating duplicate keys', () => {
    const plan = prepareDemoConfiguration(
      'DATABASE_URL=\nPOSTGRES_PASSWORD=\nAPP_ORIGIN=\n',
      {},
      () => 'synthetic_password',
    );
    expect(plan.text.match(/^DATABASE_URL=/gm)).toHaveLength(1);
    expect(plan.text.match(/^POSTGRES_PASSWORD=/gm)).toHaveLength(1);
    expect(plan.text.match(/^APP_ORIGIN=/gm)).toHaveLength(1);
    expect(parse(plan.text).DATABASE_URL).toContain('/clinicos_demo');
  });
  it('preserves existing demo credentials, unrelated settings and custom browser origin', () => {
    const source =
      'DATABASE_URL=postgresql://clinicos:synthetic%24secret@localhost:5432/existing_demo\nAPP_ORIGIN=https://example.test\nUNRELATED=preserved\n';
    const plan = prepareDemoConfiguration(source);
    expect(plan.environment.POSTGRES_PASSWORD).toBe('synthetic$secret');
    expect(plan.text).toContain(source.trim());
    expect(parse(plan.text).UNRELATED).toBe('preserved');
    expect(parse(plan.text).APP_ORIGIN).toBe('https://example.test');
    expect(plan.generatedCredentials).toBe(false);
  });
  it('reuses a known database password when only the URL is missing', () => {
    const plan = prepareDemoConfiguration('POSTGRES_PASSWORD="synthetic_private_password"\n');
    expect(plan.generatedCredentials).toBe(false);
    expect(new URL(plan.environment.DATABASE_URL).password).toBe('synthetic_private_password');
  });
  it('never replaces unknown credentials for an existing database volume', () => {
    const fresh = prepareDemoConfiguration('');
    expect(() => assertSafeVolume(fresh, true)).toThrow(/\.env/);
    expect(() => assertSafeVolume(fresh, false)).not.toThrow();
    const existing = prepareDemoConfiguration(
      'DATABASE_URL=postgresql://clinicos:synthetic@127.0.0.1/existing_demo\n',
    );
    expect(() => assertSafeVolume(existing, true)).not.toThrow();
  });
  it('refuses production, nonlocal servers, ordinary databases and invalid URLs without echoing credentials', () => {
    expect(() =>
      prepareDemoConfiguration('NODE_ENV=production\n', { NODE_ENV: 'development' }),
    ).toThrow();
    expect(() => prepareDemoConfiguration('', { NODE_ENV: 'production' })).toThrow();
    for (const DATABASE_URL of [
      'undefined',
      'postgresql://clinicos:synthetic@remote.example/clinic_demo',
      'postgresql://clinicos:synthetic@127.0.0.1/clinicos',
      'postgresql://other:synthetic@127.0.0.1/clinic_demo',
      'postgresql://clinicos@127.0.0.1/clinic_demo',
    ]) {
      try {
        prepareDemoConfiguration('', { DATABASE_URL });
        expect.unreachable();
      } catch (error) {
        expect(String(error)).not.toContain(DATABASE_URL);
        expect(String(error)).not.toContain('synthetic');
      }
    }
  });
  it('removes inherited remote Docker connection selectors', () => {
    const plan = prepareDemoConfiguration('', {
      DOCKER_HOST: 'tcp://example.test:2375',
      DOCKER_CONTEXT: 'remote',
      DOCKER_TLS_VERIFY: '1',
    });
    expect(plan.environment).not.toHaveProperty('DOCKER_HOST');
    expect(plan.environment).not.toHaveProperty('DOCKER_CONTEXT');
    expect(plan.environment).not.toHaveProperty('DOCKER_TLS_VERIFY');
  });
});
