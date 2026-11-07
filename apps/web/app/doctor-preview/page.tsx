import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import DoctorPreview from './preview';

export default async function DoctorPreviewPage() {
  const token = (await cookies()).get('clinicos_session')?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) redirect('/login');
  let allowed = false;
  try {
    const response = await fetch(
      `${process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000'}/api/auth/me`,
      {
        headers: { Cookie: `clinicos_session=${token}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      },
    );
    if (response.ok) {
      const identity = await response.json();
      allowed = identity?.user?.platformAdmin === true;
    }
  } catch {
    /* No synthetic preview access when the session cannot be verified. */
  }
  if (!allowed) redirect('/login');
  return <DoctorPreview />;
}
