import { redirect } from 'next/navigation';
import { identity } from '../components/ui/server-identity';
import type { systems, labSpecialties } from '../../../../packages/contracts/src/platform';
import Gateway from './gateway';
import PasswordChange from '../components/ui/password-change';
export default async function LoginContent({
  system,
  specialty,
  canonical = false,
  invitation = false,
  resume = false,
}: {
  system: (typeof systems)[number];
  specialty?: (typeof labSpecialties)[number];
  canonical?: boolean;
  invitation?: boolean;
  resume?: boolean;
}) {
  const me = await identity();
  if (me?.user.mustChangePassword)
    return (
      <main style={{ maxWidth: 600, margin: '60px auto', padding: 20 }}>
        <PasswordChange selection={{ system, specialty, canonical }} />
      </main>
    );
  if (me?.user.platformAdmin) redirect('/owner');
  if (invitation) return <Gateway key={system} system={system} canonical={canonical} invitation />;
  if (me && resume) redirect('/workspace');
  // An existing session for a different product must not skip this product's login.
  if (me?.workspaces.some((w) => w.system === system))
    redirect(
      system === 'VetOS'
        ? '/vet'
        : '/systems/' + encodeURIComponent(system) + (specialty ? '?specialty=' + specialty : ''),
    );
  return <Gateway key={system} system={system} specialty={specialty} canonical={canonical} />;
}
