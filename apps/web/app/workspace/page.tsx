import { redirect } from 'next/navigation';
import { identity } from '../components/ui/server-identity';
import Application from '../components/application';
export default async function WorkspacePage() {
  const me = await identity();
  if (!me || me.user.mustChangePassword) redirect('/login');
  if (me.user.platformAdmin) redirect('/owner');
  if (
    me.workspaces.some((w: { system?: string }) => w.system === 'ClinicOS') &&
    !me.workspaces.some((w: { system?: string }) => w.system === 'ClinicOS+')
  )
    redirect('/clinic');
  if (
    me.workspaces.length &&
    me.workspaces.every((w: { system?: string }) => w.system === 'ClinicOS+')
  )
    redirect('/complex');
  return <Application />;
}
