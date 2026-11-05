import { describe, it, expect } from 'vitest';
import { resolveAppOrigin, secureCookies } from '../packages/config/src/origin';

describe('canonical browser origin configuration', () => {
  const codespace = {
    NODE_ENV: 'development',
    CODESPACES: 'true',
    CODESPACE_NAME: 'clinic-demo-ab123',
    GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: 'app.github.dev',
    APP_ORIGIN: 'http://localhost:3000',
  };
  it('resolves localhost defaults to one exact Codespaces HTTPS origin', () => {
    expect(resolveAppOrigin(codespace)).toBe('https://clinic-demo-ab123-3000.app.github.dev');
    expect(secureCookies({ ...codespace, COOKIE_SECURE: 'false' })).toBe(true);
  });
  it('corrects stale forwarded Codespaces URLs from trusted runtime metadata', () => {
    expect(
      resolveAppOrigin({
        ...codespace,
        APP_ORIGIN: 'https://old-codespace-3000.app.github.dev/',
      }),
    ).toBe('https://clinic-demo-ab123-3000.app.github.dev');
    expect(
      resolveAppOrigin({
        ...codespace,
        APP_ORIGIN: 'https://clinic-demo-ab123-3000.app.github.dev/',
      }),
    ).toBe('https://clinic-demo-ab123-3000.app.github.dev');
  });
  it('preserves explicit custom-domain origins and normalizes a trailing slash', () => {
    expect(resolveAppOrigin({ ...codespace, APP_ORIGIN: 'https://explicit.example.test/' })).toBe(
      'https://explicit.example.test',
    );
    expect(resolveAppOrigin({ APP_ORIGIN: 'http://localhost:3000' })).toBe('http://localhost:3000');
  });
  it('never derives production trust from Codespaces metadata', () => {
    expect(
      resolveAppOrigin({
        ...codespace,
        NODE_ENV: 'production',
        APP_ORIGIN: 'https://clinic.example.test',
      }),
    ).toBe('https://clinic.example.test');
    expect(() =>
      resolveAppOrigin({ ...codespace, NODE_ENV: 'production', APP_ORIGIN: undefined }),
    ).toThrow();
  });
  it('rejects wildcard, path, credentials and malformed metadata configuration', () => {
    for (const value of [
      'https://*.app.github.dev',
      'https://a.example/path',
      'https://user:pass@a.example',
      'https://a.example?x=1',
      'null',
    ])
      expect(() => resolveAppOrigin({ APP_ORIGIN: value })).toThrow();
    expect(() => resolveAppOrigin({ ...codespace, CODESPACE_NAME: '*' })).toThrow();
    expect(() =>
      resolveAppOrigin({
        ...codespace,
        GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: 'evil.test/path',
      }),
    ).toThrow();
  });
});
