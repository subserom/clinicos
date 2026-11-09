import Link from 'next/link';
import SpecialistWorkspace from '../workspace';
import type { Identity } from '../../../../../packages/contracts/src';
import type { SpecialistData } from '../../../../../packages/contracts/src/specialist';
import { labSpecialties } from '../../../../../packages/contracts/src/platform';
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
  searchParams: Promise<{ specialty?: string; branch?: string; view?: string }>;
}) {
  const { system: encodedSystem } = await params,
    query = await searchParams,
    { specialty } = query;
  let system: string;
  try {
    system = decodeURIComponent(encodedSystem);
  } catch {
    notFound();
  }
  if (!systems.includes(system as (typeof systems)[number])) notFound();
  const me: Identity | null = await identity();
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
  if (res.ok && system === 'ClinicOS+') redirect('/complex');
  if (res.ok && system === 'ClinicOS') redirect('/clinic?system=' + encodeURIComponent(system));
  if (res.ok && (system === 'PharmaOS' || system === 'LabOS')) {
    const workspaces = me.workspaces.filter((w) => w.system === system);
    const branch =
      workspaces.flatMap((w) => w.branches).find((b) => b.id === query.branch) ||
      (!query.branch ? workspaces.flatMap((w) => w.branches)[0] : undefined);
    if (branch) {
      const response = await fetch(
        (process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000') +
          '/api/specialist/' +
          system +
          '/' +
          branch.id +
          (specialty ? '?specialty=' + encodeURIComponent(specialty) : ''),
        {
          headers: { Cookie: 'clinicos_session=' + raw },
          cache: 'no-store',
          signal: AbortSignal.timeout(10000),
        },
      ).catch(() => null);
      if (response?.ok) {
        const initial: SpecialistData = await response.json();
        return (
          <SpecialistWorkspace
            key={system + branch.id + specialty}
            identity={me}
            system={system}
            specialty={
              labSpecialties.includes(specialty as (typeof labSpecialties)[number])
                ? (specialty as (typeof labSpecialties)[number])
                : undefined
            }
            initial={initial}
            initialView={query.view || 'overview'}
          />
        );
      }
      if (!response || response.status >= 500)
        return (
          <main className="ui-card">
            <h1>تعذّر تحميل مساحة العمل</h1>
            <p>تحقق من تشغيل قاعدة البيانات وتطبيق الترحيلات، ثم أعد المحاولة.</p>
            <Link href="/">العودة لاختيار النظام</Link>
          </main>
        );
    }
  }
  return (
    <main className="ui-card" style={{ maxWidth: 650, margin: '70px auto', padding: 32 }}>
      <SystemIcon system={system} />
      <h1>{system}</h1>
      <h2>{'الاختيار غير متاح لحسابك'}</h2>
      <p>
        {res.ok
          ? 'الموقع المختار غير مصرح به لحسابك أو لا توجد مواقع متاحة. راجع مسؤول الحساب.'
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
