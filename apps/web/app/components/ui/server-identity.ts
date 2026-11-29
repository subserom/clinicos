import { cookies } from 'next/headers';
export async function identity() {
  const raw = (await cookies()).get('clinicos_session')?.value;
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return null;
  try {
    const res = await fetch(
      (process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000') + '/api/auth/me',
      {
        headers: { Cookie: 'clinicos_session=' + raw },
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      },
    );
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
}
