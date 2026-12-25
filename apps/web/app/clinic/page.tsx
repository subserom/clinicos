import { WorkspaceIntro } from '../login/system-intro';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Identity } from '../../../../packages/contracts/src';
import {
  clinicWorkspacePermissions,
  type SiteDirectory,
} from '../../../../packages/contracts/src/clinic-sites';
import ClinicWorkspace from './workspace';
import ClinicSelector from './sites';
import ClinicPortfolio from './portfolio';
import { daySchema } from '../../../../packages/contracts/src/clinic';
import { z } from 'zod';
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
      clinicWorkspacePermissions.some((p) => w.permissions.includes(p)),
  );
  if (!allowed.length)
    return (
      <main className="ui-card">
        <h1>العيادة غير متاحة لحسابك</h1>
        <a href="/">العودة لاختيار النظام</a>
      </main>
    );
  if (system === 'ClinicOS+') redirect('/complex');
  const raw = (await cookies()).get('clinicos_session')!.value;
  const result = await fetch(
    (process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000') + '/api/clinic-sites',
    {
      headers: { Cookie: 'clinicos_session=' + raw },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    },
  ).catch(() => null);
  if (!result?.ok)
    return (
      <main className="ui-card">
        <h1>تعذّر تحميل العيادات</h1>
        <p>حاول مجدداً أو تواصل مع مالك العيادة.</p>
      </main>
    );
  const directory: SiteDirectory = await result.json();
  const accessibleOrganizations = directory.organizations.filter((org) => org.sites.length > 0);
  const [onlyOrganization] = accessibleOrganizations;
  const singleReceptionClinic =
    accessibleOrganizations.length === 1 &&
    onlyOrganization.sites.length === 1 &&
    allowed.some((w) => w.id === onlyOrganization.id && w.roleKey === 'receptionist');
  let selected = directory.organizations.find((o) => o.id === query.org),
    site = selected?.sites.find((b) => b.id === query.branch);
  if (
    !query.branch &&
    (singleReceptionClinic ||
      (!query.choose &&
        directory.organizations.length === 1 &&
        onlyOrganization?.mode === 'comprehensive' &&
        onlyOrganization.sites.length === 1))
  ) {
    selected = onlyOrganization;
    site = selected.sites[0];
  }
  if (query.branch && !site)
    return (
      <main className="ui-card">
        <h1>ما عندك صلاحية لهذا الموقع</h1>
        <a className="ui-button" href={singleReceptionClinic ? '/clinic' : '/clinic?choose=1'}>
          {singleReceptionClinic ? 'العودة إلى عيادتك' : 'العودة لاختيار العيادة'}
        </a>
      </main>
    );
  if (!selected || !site)
    return (
      <>
        <WorkspaceIntro system="ClinicOS" />
        {accessibleOrganizations.length ? (
          <ClinicPortfolio directory={directory} user={me.user} />
        ) : (
          <ClinicSelector directory={directory} />
        )}
      </>
    );
  const entry = z.uuid().safeParse(query.entry);
  const day = daySchema.safeParse(query.day);
  const kind =
    query.kind === 'receipt' || query.kind === 'expense_payment' ? query.kind : undefined;
  return (
    <>
      <WorkspaceIntro system="ClinicOS" />
      <ClinicWorkspace
        key={site.id}
        identity={{ ...me, workspaces: allowed.filter((w) => w.id === selected!.id) }}
        initialScreen={query.view}
        initialDay={day.data}
        initialEntry={entry.data}
        initialKind={kind}
        portfolioAvailable={
          !singleReceptionClinic &&
          (directory.organizations.length > 1 ||
            selected.sites.length > 1 ||
            selected.mode === 'separate')
        }
        selectedSite={{
          organizationId: selected.id,
          branchId: site.id,
          name: site.name,
          address: site.address,
          surgicalOperations: site.surgicalOperations,
        }}
      />
    </>
  );
}
