import { redirect } from 'next/navigation';
import { identity } from '../components/ui/server-identity';
import Owner from './owner';
export default async function OwnerPage() {
  const me = await identity();
  if (!me) redirect('/login');
  if (me.user.mustChangePassword) redirect('/login');
  if (!me.user.platformAdmin) redirect('/workspace');
  return <Owner name={me.user.name} />;
}
