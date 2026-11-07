import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Identity } from '../../../../packages/contracts/src';
import type { SiteDirectory } from '../../../../packages/contracts/src/clinic-sites';
import ClinicWorkspace from './workspace';
import ClinicSelector from './sites';
import { identity as getIdentity } from '../components/ui/server-identity';
export default async function ClinicPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams,
    me: Identity | null = await getIdentity();
  if (!me || me.user.mustChangePassword) redirect('/login');
  if (me.user.platformAdmin) redirect('/owner');
  const system =
    query.system === 'ClinicOS+'
      ? 'ClinicOS+'
      : me.workspaces.some((w) => w.system === 'ClinicOS')
        ? 'ClinicOS'
        : 'ClinicOS+';
  const allowed = me.workspaces.filter(
    (w) =>
      (w.system || 'ClinicOS') === system &&
      w.permissions.some((p) =>
        ['clinical.manage', 'patients.manage', 'queue.manage', 'finance.manage'].includes(p),
      ),
  );
  if (!allowed.length)
    return (
      <main className="ui-card">
        <h1>العيادة غير متاحة لحسابك</h1>
        <a href="/">العودة لاختيار النظام</a>
      </main>
    );
  if (system === 'ClinicOS+') return <ClinicWorkspace identity={{ ...me, workspaces: allowed }} />;
  const raw = (await cookies()).get('clinicos_session')!.value;
  const result = await fetch(
    (process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000') + '/api/clinic-sites',
    {
      headers: { Cookie: 'clinicos_session=' + raw },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!result.ok)
    return (
      <main className="ui-card">
        <h1>تعذّر تحميل العيادات</h1>
        <p>حاول مجدداً أو تواصل مع مالك العيادة.</p>
      </main>
    );
  const directory: SiteDirectory = await result.json();
  let selected = directory.organizations.find((o) => o.id === query.org),
    site = selected?.sites.find((b) => b.id === query.branch);
  if (
    !query.branch &&
    directory.organizations.length === 1 &&
    directory.organizations[0].mode === 'comprehensive' &&
    directory.organizations[0].sites.length === 1
  ) {
    selected = directory.organizations[0];
    site = selected.sites[0];
  }
  if (query.branch && !site)
    return (
      <main className="ui-card">
        <h1>ما عندك صلاحية لهذا الموقع</h1>
        <a className="ui-button" href="/clinic?choose=1">
          العودة لاختيار العيادة
        </a>
      </main>
    );
  if (!selected || !site) return <ClinicSelector directory={directory} />;
  return (
    <ClinicWorkspace
      key={site.id}
      identity={{ ...me, workspaces: allowed.filter((w) => w.id === selected!.id) }}
      selectedSite={{
        organizationId: selected.id,
        branchId: site.id,
        mode: selected.mode,
        name: site.name,
        address: site.address,
      }}
    />
  );
}
