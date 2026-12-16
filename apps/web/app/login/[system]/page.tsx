import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { systems, labSpecialties } from '../../../../../packages/contracts/src/platform';
import { loginCatalog } from '../../components/systems/login-catalog';
import LoginContent from '../content';
function selected(slug: string) {
  return systems.find((system) => loginCatalog[system].slug === slug) ?? notFound();
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ system: string }>;
}): Promise<Metadata> {
  const system = selected((await params).system);
  return { title: `تسجيل الدخول | ${system}`, description: loginCatalog[system].ar.headline };
}
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ system: string }>;
  searchParams: Promise<{ specialty?: string; invite?: string }>;
}) {
  const system = selected((await params).system),
    query = await searchParams;
  const specialty = labSpecialties.find((v) => v === query.specialty);
  if (system === 'LabOS' && query.specialty !== undefined && !specialty) notFound();
  return (
    <LoginContent
      system={system}
      specialty={specialty}
      canonical
      invitation={(system === 'VetOS' || system === 'PharmaOS') && query.invite === '1'}
    />
  );
}
