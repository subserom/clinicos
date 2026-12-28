import type { ComplexData } from '../../../../../../packages/contracts/src/complex';
import { WorkspaceIntro } from '../../../login/system-intro';
import { redirect } from 'next/navigation';
import { sessionGet, identity } from '../../../components/ui/server-identity';
import ClinicWorkspace from '../../../clinic/workspace';
import type { Identity } from '../../../../../../packages/contracts/src';
export default async function Doctor({ params }: { params: Promise<{ id: string }> }) {
  const me: Identity | null = await identity();
  if (!me || me.user.mustChangePassword) redirect('/login?system=ClinicOS%2B');
  if (me.user.platformAdmin) redirect('/owner');
  const { id } = await params;
  for (const w of me.workspaces.filter(
    (w) => w.system === 'ClinicOS+' && w.permissions.includes('clinical.manage'),
  )) {
    const r = await sessionGet<ComplexData>('/api/complex/' + w.id);
    if (!r.ok) continue;
    const data = r.data,
      d = data.destinations.find((d) => d.id === id && d.kind === 'doctor' && d.active);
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
