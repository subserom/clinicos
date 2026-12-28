import { cookies } from 'next/headers';
import type { Identity } from '../../../../../packages/contracts/src';
import { demoDatabase } from '../../../../../scripts/vercel-database.mjs';

async function sessionToken() {
  const raw = (await cookies()).get('clinicos_session')?.value;
  return raw && /^[a-f0-9]{64}$/.test(raw) ? raw : null;
}

// An HTML challenge or redirect is not an authenticated API response, even at 200.
export async function sessionGet<T>(
  path: string,
  timeout = 10000,
): Promise<{ ok: true; data: T } | { ok: false; status: number }> {
  const raw = await sessionToken();
  if (!raw) return { ok: false, status: 401 };
  const unavailable = { ok: false, status: 502 } as const;
  if (!path.startsWith('/api/')) return unavailable;
  try {
    const res = await fetch((process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000') + path, {
      headers: { Cookie: 'clinicos_session=' + raw, Accept: 'application/json' },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeout),
    });
    if (!res.ok) return { ok: false, status: res.status };
    if (!/^application\/json(?:;|$)/i.test(res.headers.get('content-type') || ''))
      return unavailable;
    const data = await res.json();
    return data && typeof data === 'object' ? { ok: true, data } : unavailable;
  } catch {
    return unavailable;
  }
}

export async function identity(): Promise<Identity | null> {
  if (process.env.OS_HOSTED_SESSION === '1') {
    const raw = await sessionToken();
    if (!raw) return null;
    try {
      // Reuse the API's session validation without a round trip to the public domain.
      const { hostedIdentity } = require('@clinicos/api/dist/vercel.cjs');
      process.env.DATABASE_URL = demoDatabase(process.env.DATABASE_URL).runtime;
      return await hostedIdentity(raw);
    } catch {
      return null;
    }
  }
  const result = await sessionGet<Identity>('/api/auth/me', 5000);
  if (
    !result.ok ||
    typeof result.data.user?.platformAdmin !== 'boolean' ||
    !Array.isArray(result.data.workspaces)
  )
    return null;
  return result.data;
}
