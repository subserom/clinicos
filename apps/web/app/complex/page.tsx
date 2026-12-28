import { WorkspaceIntro } from '../login/system-intro';
import { redirect } from 'next/navigation';
import { sessionGet, identity as getIdentity } from '../components/ui/server-identity';
import type { Identity } from '../../../../packages/contracts/src';
import type { ComplexData } from '../../../../packages/contracts/src/complex';
import ComplexWorkspace from './workspace';
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ org?: string; view?: string; destination?: string }>;
}) {
  const me: Identity | null = await getIdentity();
  if (!me || me.user.mustChangePassword) redirect('/login?system=ClinicOS%2B');
  if (me.user.platformAdmin) redirect('/owner');
  const q = await searchParams,
    allowed = me.workspaces.filter((w) => w.system === 'ClinicOS+'),
    workspace = allowed.find((w) => w.id === q.org) || (!q.org ? allowed[0] : undefined);
  if (!workspace)
    return (
      <main className="ui-card">
        <h1>المجمع غير متاح لحسابك</h1>
        <a href="/">العودة لاختيار النظام</a>
      </main>
    );
  const response = await sessionGet<ComplexData>('/api/complex/' + workspace.id);
  if (!response.ok)
    return (
      <main className="ui-card">
        <h1>تعذّر تحميل المجمع</h1>
        <p>تحقق من حالة الوصول وقاعدة البيانات وحاول مجدداً.</p>
        <a href="/">العودة لاختيار النظام</a>
      </main>
    );
  const initial: ComplexData = response.data;
  const rules: Record<string, string> = {
    reception: 'queue.manage',
    team: 'staff.manage',
    accounts: 'finance.manage',
    activity: 'audit.view',
    waiting: 'queue.manage',
  };
  const denied =
    !!q.view && !!rules[q.view] && !initial.owner && !initial.permissions.includes(rules[q.view]);
  const inventoryDenied =
    q.view === 'inventory' &&
    !initial.owner &&
    !initial.permissions.some((p) => ['finance.manage', 'pharmacy.manage'].includes(p));
  return (
    <>
      <WorkspaceIntro system="ClinicOS+" />
      <ComplexWorkspace
        key={workspace.id}
        identity={me}
        initial={initial}
        organizationId={workspace.id}
        initialView={denied || inventoryDenied ? 'overview' : q.view}
        denied={denied || inventoryDenied}
      />
    </>
  );
}
