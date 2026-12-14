import { specialtyTemplates } from '../../../packages/contracts/src/specialty-templates';
import { ar, en, type TranslationKey } from '../../../packages/localization/src';

const normalize = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/gu, 'ا')
    .replace(/[\u064B-\u065F\u0640]/gu, '')
    .replace(/[\s،,–—-]+/gu, ' ')
    .trim();

const surgicalSpecialties = new Set(
  [
    ...specialtyTemplates
      .filter(
        ({ group, code }) =>
          group === 'surgical' || ['ent', 'obstetricsGynecology', 'ophthalmology'].includes(code),
      )
      .flatMap(({ code, name }) => [
        code,
        name,
        ar[code as TranslationKey],
        en[code as TranslationKey],
      ]),
    'جراحة',
    'الجراحة',
    'نسائية',
    'النسائية',
    'نسائية وتوليد',
    'النسائية والتوليد والعقم',
    'النساء والتوليد',
    'gynecology',
    'obstetrics',
    'Obstetrics and gynecology',
    'أذن وأنف وحنجرة',
    'أنف أذن حنجرة',
    'أذن أنف حنجرة',
    'الأنف والأذن والحنجرة',
    'الأذن والأنف والحنجرة',
    'Ear, nose and throat',
    'Otolaryngology',
    'جراحة العيون',
    'Orthopedic surgery',
    'جراحة العظام والكسور',
    'جراحة الجملة العصبية',
    'جراحة المسالك البولية',
  ]
    .filter((value): value is string => Boolean(value))
    .map(normalize),
);

export function supportsSurgicalOperations(
  branchSpecialty?: string | null,
  organizationSpecialty?: string | null,
  branchName?: string,
) {
  const specialty = normalize(branchSpecialty || '');
  if (specialty) return surgicalSpecialties.has(specialty);

  const siteSpecialty = normalize(branchName || '').replace(/^(?:عيادة|قسم) /u, '');
  return (
    surgicalSpecialties.has(siteSpecialty) ||
    surgicalSpecialties.has(normalize(organizationSpecialty || ''))
  );
}
