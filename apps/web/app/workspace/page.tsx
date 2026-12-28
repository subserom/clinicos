import { redirect } from 'next/navigation';
import { identity } from '../components/ui/server-identity';
import { workspaceDestination } from '../components/systems/workspace-path';
import Application from '../components/application';

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ manage?: string; org?: string }>;
}) {
  const me = await identity();
  if (!me) redirect('/login');
  const query = await searchParams;
  const manage = query.manage === '1';
  const destination = workspaceDestination(me, manage);
  if (destination) redirect(destination);
  return (
    <Application manage={manage} initialOrg={me.workspaces.find((w) => w.id === query.org)?.id} />
  );
}
