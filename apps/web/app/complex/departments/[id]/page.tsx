import { WorkspaceIntro } from '../../../login/system-intro';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { identity } from '../../../components/ui/server-identity';
import SpecialistWorkspace from '../../../systems/workspace';
import type { Identity } from '../../../../../../packages/contracts/src';
import type { labSpecialties } from '../../../../../../packages/contracts/src/platform';
export default async function Department({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const me: Identity | null = await identity();
  if (!me || me.user.mustChangePassword) redirect('/login?system=ClinicOS%2B');
  if (me.user.platformAdmin) redirect('/owner');
  const { id } = await params,
    q = await searchParams,
    raw = (await cookies()).get('clinicos_session')!.value,
    base = process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000';
  for (const w of me.workspaces.filter((w) => w.system === 'ClinicOS+')) {
    const response = await fetch(base + '/api/complex/' + w.id, {
      headers: { Cookie: 'clinicos_session=' + raw },
      cache: 'no-store',
    });
    if (!response.ok) continue;
    const info = await response.json(),
      d = info.destinations.find((d: any) => d.id === id && d.kind !== 'doctor' && d.active);
    if (!d) continue;
    const system = d.kind === 'pharmacy' ? 'PharmaOS' : 'LabOS',
      specialty = system === 'LabOS' ? d.kind : undefined;
    const r = await fetch(
      base +
        '/api/specialist/' +
        system +
        '/' +
        d.branchId +
        (specialty ? '?specialty=' + specialty : ''),
      { headers: { Cookie: 'clinicos_session=' + raw }, cache: 'no-store' },
    );
    if (!r.ok) continue;
    const initial = await r.json();
    return (
      <>
        <WorkspaceIntro system={system} />
        <SpecialistWorkspace
          identity={{
            ...me,
            workspaces: [{ ...w, system, branches: w.branches.filter((b) => b.id === d.branchId) }],
          }}
          system={system}
          specialty={specialty as (typeof labSpecialties)[number]}
          initial={initial}
          initialView={q.view || 'overview'}
          routeBase={'/complex/departments/' + id}
          complexReturn={'/complex?org=' + w.id}
        />
      </>
    );
  }
  return (
    <main className="ui-card">
      <h1>القسم غير مخوّل لحسابك</h1>
      <a href="/complex">العودة للمجمع</a>
    </main>
  );
}
