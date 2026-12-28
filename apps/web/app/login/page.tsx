import { systems, labSpecialties } from '../../../../packages/contracts/src/platform';
import { notFound } from 'next/navigation';
import LoginContent from './content';
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  const system = systems.find((value) => value === (query.system ?? 'ClinicOS'));
  const specialty = labSpecialties.find((value) => value === query.specialty);
  if (!system || (system === 'LabOS' && query.specialty !== undefined && !specialty)) notFound();
  return <LoginContent system={system} specialty={specialty} resume={query.system === undefined} />;
}
