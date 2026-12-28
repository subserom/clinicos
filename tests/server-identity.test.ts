import { afterEach, expect, it, vi } from 'vitest';
import { identity, sessionGet } from '../apps/web/app/components/ui/server-identity';

const session = vi.hoisted(() => ({ value: 'a'.repeat(64) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => session }) }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  ['text/html', '<!DOCTYPE html><title>Login</title>'],
  ['application/json', '<!DOCTYPE html>'],
  ['application/json', '{'],
])('rejects invalid %s identity responses without a render error', async (type, body) => {
  vi.stubEnv('OS_HOSTED_SESSION', '0');
  const fetch = vi.fn(async () => new Response(body, { headers: { 'content-type': type } }));
  vi.stubGlobal('fetch', fetch);
  await expect(identity()).resolves.toBeNull();
  expect(fetch).toHaveBeenCalledWith(
    expect.stringMatching(/auth\/me$/),
    expect.objectContaining({
      redirect: 'error',
      cache: 'no-store',
    }),
  );
});

it('reads a valid JSON identity on a standalone server', async () => {
  vi.stubEnv('OS_HOSTED_SESSION', '0');
  const me = { user: { name: 'test', platformAdmin: false }, workspaces: [] };
  vi.stubGlobal('fetch', async () => Response.json(me));
  await expect(identity()).resolves.toEqual(me);
});

it('keeps a rejected access check distinct from a non-JSON response', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response('Forbidden', { status: 403 }))
    .mockResolvedValueOnce(new Response('<!DOCTYPE html>', { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  const path = '/api/auth/access?system=ClinicOS';
  await expect(sessionGet(path)).resolves.toEqual({ ok: false, status: 403 });
  await expect(sessionGet(path)).resolves.toEqual({ ok: false, status: 502 });
});

it('never forwards a session to an absolute URL', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await expect(sessionGet('https://untrusted.invalid/')).resolves.toMatchObject({ ok: false });
  expect(fetch).not.toHaveBeenCalled();
});

it('rejects a JSON object without account information', async () => {
  vi.stubEnv('OS_HOSTED_SESSION', '0');
  vi.stubGlobal('fetch', async () => Response.json({ status: 'ok' }));
  await expect(identity()).resolves.toBeNull();
});
