import { systems, labSpecialties } from '../../../../packages/contracts/src/platform';
import LoginContent from './content';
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
  return <LoginContent system={system} specialty={specialty} />;
}
