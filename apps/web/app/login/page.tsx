import { redirect } from 'next/navigation';
import { identity } from '../components/ui/server-identity';
import { systems, labSpecialties } from '../../../../packages/contracts/src/platform';
import Gateway from './gateway';
import PasswordChange from '../components/ui/password-change';
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams,
    system = systems.includes(query.system as (typeof systems)[number])
      ? (query.system as (typeof systems)[number])
      : 'ClinicOS';
  const specialty = labSpecialties.includes(query.specialty as (typeof labSpecialties)[number])
    ? (query.specialty as (typeof labSpecialties)[number])
    : undefined;
  const me = await identity();
  if (me?.user.mustChangePassword)
    return (
      <main style={{ maxWidth: 600, margin: '60px auto', padding: 20 }}>
        <PasswordChange required />
      </main>
    );
  if (me?.user.platformAdmin) redirect('/owner');
  if (me && system === 'LabOS' && !specialty) return <Gateway system={system} />;
  if (me)
    redirect(
      '/systems/' + encodeURIComponent(system) + (specialty ? '?specialty=' + specialty : ''),
    );
  return <Gateway system={system} specialty={specialty} />;
}
