import { redirect } from 'next/navigation';
import { identity } from '../components/ui/server-identity';
import Application from '../components/application';
export default async function WorkspacePage() {
  const me = await identity();
  if (!me || me.user.mustChangePassword) redirect('/login');
  if (me.user.platformAdmin) redirect('/owner');
  return <Application />;
}
