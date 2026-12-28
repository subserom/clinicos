import { WorkspaceIntro } from '../login/system-intro';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Identity } from '../../../../packages/contracts/src';
import type { VetClinic, VetClinicOption } from '../../../../packages/contracts/src/vet';
import { sessionGet, identity } from '../components/ui/server-identity';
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

  const directory = await sessionGet<VetClinicOption[]>('/api/vet/clinics', 8000);
  if (!directory.ok) return unavailable(directory.status >= 500);
  const options: VetClinicOption[] = directory.data;
  const selected = options.find(
    (site) => (!org || site.organizationId === org) && (!branch || site.branchId === branch),
  );
  if (!selected) return unavailable(false);
  const response = await sessionGet<VetClinic>(
    '/api/vet/' + selected.organizationId + '/branches/' + selected.branchId,
    8000,
  );
  if (!response.ok) return unavailable(response.status >= 500);
  const clinic: VetClinic = response.data;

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
