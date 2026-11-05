type Environment = Record<string, string | undefined>;

function origin(value: string): string {
  const url = new URL(value);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    url.hostname.includes('*')
  )
    throw new Error('APP_ORIGIN must be one exact HTTP(S) origin');
  return url.origin;
}

/** Configuration only: never derive CSRF trust from Host/Forwarded request headers. */
export function resolveAppOrigin(env: Environment = process.env): string {
  const configured = env.APP_ORIGIN ? origin(env.APP_ORIGIN) : undefined;
  const configuredHost = configured ? new URL(configured).hostname : undefined;
  const local = configuredHost && ['localhost', '127.0.0.1', '[::1]'].includes(configuredHost);
  const forwardingDomain = env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN || 'app.github.dev';
  // Trust Codespaces runtime metadata, not a stale APP_ORIGIN from another Codespace.
  // Keep exact-Origin CSRF enforcement; custom domain configuration still takes precedence.
  const forwarded = configuredHost?.endsWith(`.${forwardingDomain}`);
  if (
    env.NODE_ENV === 'development' &&
    env.CODESPACES === 'true' &&
    (!configured || local || forwarded)
  ) {
    const name = env.CODESPACE_NAME;
    const domain = forwardingDomain;
    const port = env.WEB_PORT || '3000';
    if (
      !name ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) ||
      !/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/.test(domain) ||
      !/^\d{1,5}$/.test(port) ||
      Number(port) < 1 ||
      Number(port) > 65535
    ) {
      throw new Error('Invalid Codespaces origin metadata; configure APP_ORIGIN explicitly');
    }
    return origin(`https://${name}-${port}.${domain}`);
  }
  if (!configured) throw new Error('APP_ORIGIN required');
  return configured;
}

export function secureCookies(env: Environment = process.env): boolean {
  return env.COOKIE_SECURE === 'true' || resolveAppOrigin(env).startsWith('https://');
}
