import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Identity } from '../../../../packages/contracts/src';
import ClinicWorkspace from './workspace';
export default async function ClinicPage() {
  const token = (await cookies()).get('clinicos_session')?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) redirect('/login');
  let identity: Identity | null = null;
  try {
    const res = await fetch(
      `${process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000'}/api/auth/me`,
      {
        headers: { Cookie: `clinicos_session=${token}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      },
    );
    if (res.ok) identity = await res.json();
  } catch {}
  if (
    identity?.user.mustChangePassword ||
    !identity?.workspaces.some((w) =>
      w.permissions.some((p) =>
        ['patients.manage', 'queue.manage', 'clinical.manage', 'finance.manage'].includes(p),
      ),
    )
  )
    redirect('/login');
  return <ClinicWorkspace identity={identity} />;
}
