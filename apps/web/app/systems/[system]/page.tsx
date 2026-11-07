import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect, notFound } from 'next/navigation';
import { systems, labLabels } from '../../../../../packages/contracts/src/platform';
import { identity } from '../../components/ui/server-identity';
import { SystemIcon } from '../../components/ui/system-icon';
export default async function SystemPage({
  params,
  searchParams,
}: {
  params: Promise<{ system: string }>;
  searchParams: Promise<{ specialty?: string }>;
}) {
  const { system: encodedSystem } = await params,
    { specialty } = await searchParams;
  let system: string;
  try {
    system = decodeURIComponent(encodedSystem);
  } catch {
    notFound();
  }
  if (!systems.includes(system as (typeof systems)[number])) notFound();
  const me = await identity();
  if (!me || me.user.mustChangePassword) redirect('/login?system=' + encodeURIComponent(system));
  if (me.user.platformAdmin) redirect('/owner');
  const raw = (await cookies()).get('clinicos_session')!.value;
  const res = await fetch(
    (process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000') +
      '/api/auth/access?system=' +
      encodeURIComponent(system) +
      (specialty ? '&specialty=' + encodeURIComponent(specialty) : ''),
    { headers: { Cookie: 'clinicos_session=' + raw }, cache: 'no-store' },
  );
  if (res.ok && ['ClinicOS', 'ClinicOS+'].includes(system))
    redirect('/clinic?system=' + encodeURIComponent(system));
  return (
    <main className="ui-card" style={{ maxWidth: 650, margin: '70px auto', padding: 32 }}>
      <SystemIcon system={system} />
      <h1>{system}</h1>
      <h2>{res.ok ? 'مساحة العمل قيد التجهيز' : 'الاختيار غير متاح لحسابك'}</h2>
      <p>
        {res.ok
          ? 'تم التحقق من حسابك وصلاحيات الجهة. العمليات التخصصية لهذا النظام لم تُنفّذ بعد.'
          : 'الجهة أو الاختصاص غير مفعّل لحسابك، أو الوصول موقوف، أو الاشتراك غير سارٍ. يمكنك تغيير اختيارك أو التواصل مع المسؤول.'}
      </p>
      {specialty && <p>{labLabels[specialty as keyof typeof labLabels]}</p>}
      <div className="actions">
        <Link className="ui-button" href="/">
          العودة لاختيار النظام
        </Link>
        {system === 'LabOS' &&
          Object.entries(labLabels).map(([key, name]) => (
            <Link
              className="ui-button secondary"
              key={key}
              href={'/systems/LabOS?specialty=' + key}
            >
              {name}
            </Link>
          ))}
        <Link className="ui-button secondary" href="/workspace">
          إدارة الجهة
        </Link>
      </div>
    </main>
  );
}
