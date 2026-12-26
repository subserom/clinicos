import { WorkspaceIntro } from '../../../login/system-intro';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { identity } from '../../../components/ui/server-identity';
import ClinicWorkspace from '../../../clinic/workspace';
import type { Identity } from '../../../../../../packages/contracts/src';
export default async function Doctor({ params }: { params: Promise<{ id: string }> }) {
  const me: Identity | null = await identity();
  if (!me || me.user.mustChangePassword) redirect('/login?system=ClinicOS%2B');
  if (me.user.platformAdmin) redirect('/owner');
  const { id } = await params,
    raw = (await cookies()).get('clinicos_session')!.value;
  for (const w of me.workspaces.filter(
    (w) => w.system === 'ClinicOS+' && w.permissions.includes('clinical.manage'),
  )) {
    const r = await fetch(
      (process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000') + '/api/complex/' + w.id,
      { headers: { Cookie: 'clinicos_session=' + raw }, cache: 'no-store' },
    );
    if (!r.ok) continue;
    const data = await r.json(),
      d = data.destinations.find((d: any) => d.id === id && d.kind === 'doctor' && d.active);
    if (!d) continue;
    return (
      <>
        <WorkspaceIntro system="ClinicOS+" />
        <ClinicWorkspace
          identity={{
            ...me,
            workspaces: [{ ...w, branches: w.branches.filter((b) => b.id === d.branchId) }],
          }}
          selectedSite={{
            organizationId: w.id,
            branchId: d.branchId,
            name: d.name,
            address: d.room,
          }}
          complexReturn={'/complex?org=' + w.id}
        />
      </>
    );
  }
  return (
    <main className="ui-card">
      <h1>ما عندك صلاحية لمساحة الطبيب</h1>
      <a href="/complex">العودة للمجمع</a>
    </main>
  );
}
