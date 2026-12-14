import { specialtyTemplates } from '../../../packages/contracts/src/specialty-templates';
import { ar, en, type TranslationKey } from '../../../packages/localization/src';

const normalize = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/gu, 'ا')
    .replace(/[\u064B-\u065F\u0640]/gu, '')
    .replace(/\s+/gu, ' ');

const surgicalSpecialties = new Set(
  [
    ...specialtyTemplates
      .filter(
        ({ group, code }) =>
          group === 'surgical' || code === 'ent' || code === 'obstetricsGynecology',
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
    'النساء والتوليد',
    'gynecology',
    'obstetrics',
    'Obstetrics and gynecology',
    'أذن وأنف وحنجرة',
    'الأنف والأذن والحنجرة',
    'الأذن والأنف والحنجرة',
    'Ear, nose and throat',
    'Otolaryngology',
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
) {
  return surgicalSpecialties.has(normalize(branchSpecialty?.trim() || organizationSpecialty || ''));
}
