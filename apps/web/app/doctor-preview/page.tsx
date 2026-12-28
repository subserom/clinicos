import { identity } from '../components/ui/server-identity';
import { redirect } from 'next/navigation';
import DoctorPreview from './preview';

export default async function DoctorPreviewPage() {
  const me = await identity();
  if (me?.user.platformAdmin !== true || me.user.mustChangePassword) redirect('/login');
  return <DoctorPreview />;
}
