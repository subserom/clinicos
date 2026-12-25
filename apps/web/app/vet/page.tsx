import { WorkspaceIntro } from '../login/system-intro';
import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Identity } from '../../../../packages/contracts/src';
import type { VetClinic, VetClinicOption } from '../../../../packages/contracts/src/vet';
import { identity } from '../components/ui/server-identity';
import VetWorkspace from './workspace';

export const metadata: Metadata = { title: 'VetOS | النظام البيطري' };

export default async function VetPage({
  searchParams,
}: {
  searchParams: Promise<{
    org?: string;
    branch?: string;
    view?: string;
    day?: string;
    entry?: string;
    animalId?: string;
    ownerId?: string;
    visitId?: string;
  }>;
}) {
  const me: Identity | null = await identity();
  if (!me || me.user.mustChangePassword) redirect('/login/vetos');
  if (me.user.platformAdmin) redirect('/owner');

  const { org, branch, view, day, entry, animalId, ownerId, visitId } = await searchParams;
  const raw = (await cookies()).get('clinicos_session')!.value;
  const load = (path: string) =>
    fetch((process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000') + '/api/vet/' + path, {
      headers: { Cookie: 'clinicos_session=' + raw },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
  const unavailable = (failed: boolean) => (
    <main className="ui-card" dir="rtl">
      <h1>{failed ? 'تعذّر تحميل العيادات البيطرية' : 'العيادة البيطرية غير متاحة لحسابك.'}</h1>
      <Link className="ui-button" href="/">
        اختيار نظام آخر
      </Link>
      {(org || branch) && (
        <Link className="ui-button secondary" href="/vet">
          اختيار عيادة بيطرية
        </Link>
      )}
    </main>
  );

  const directory = await load('clinics');
  if (!directory?.ok) return unavailable(!directory || directory.status >= 500);
  const options: VetClinicOption[] = await directory.json();
  const selected = options.find(
    (site) => (!org || site.organizationId === org) && (!branch || site.branchId === branch),
  );
  if (!selected) return unavailable(false);
  const response = await load(selected.organizationId + '/branches/' + selected.branchId);
  if (!response?.ok) return unavailable(!response || response.status >= 500);
  const clinic: VetClinic = await response.json();

  return (
    <>
      <WorkspaceIntro system="VetOS" />
      <VetWorkspace
        key={selected.branchId}
        user={me.user}
        clinic={clinic}
        selected={selected}
        options={options}
        requestedView={view}
        navigationParams={{ day, entry, animalId, ownerId, visitId }}
      />
    </>
  );
}
