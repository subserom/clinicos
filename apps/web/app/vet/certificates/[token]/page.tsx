import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { vetPreventionLabel } from '../../../../../../packages/localization/src/vet-prevention';

export const metadata: Metadata = {
  title: 'VetOS | التحقق من شهادة العيادة',
  robots: { index: false, follow: false },
};

export default async function VerifyVetCertificate({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!/^[a-f0-9-]{36}$/i.test(token)) notFound();
  const response = await fetch(
    (process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000') + '/api/vet/certificates/' + token,
    { cache: 'no-store', signal: AbortSignal.timeout(8000) },
  ).catch(() => null);
  const t = (id: Parameters<typeof vetPreventionLabel>[1]) => vetPreventionLabel('ar', id);
  const result: {
    clinic: string;
    serial: string;
    revision: number;
    valid: boolean;
    issuedAt: string;
  } | null = response?.ok ? await response.json() : null;
  return (
    <main className="ui-card vet-waiting-screen" dir="rtl" lang="ar">
      <h1>{t('verify')}</h1>
      {result ? (
        <>
          <p>{t(result.valid ? 'valid' : 'invalid')}</p>
          <p>{result.clinic}</p>
          <p>
            {t('serial')} · <bdi>{result.serial}</bdi>
          </p>
          <p>
            {t('revision')} · {result.revision}
          </p>
          <p>
            {new Intl.DateTimeFormat('ar-IQ', {
              dateStyle: 'medium',
              timeZone: 'Asia/Baghdad',
            }).format(new Date(result.issuedAt))}
          </p>
        </>
      ) : (
        <p>{t('verificationUnavailable')}</p>
      )}
    </main>
  );
}
