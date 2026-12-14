import { expect, it } from 'vitest';
import { supportsSurgicalOperations } from '../apps/api/src/surgical-specialties';
import { specialtyTemplates } from '../packages/contracts/src/specialty-templates';

it('enables surgeries for all surgical templates, gynecology and ENT', () => {
  const surgical = specialtyTemplates.filter((template) => template.group === 'surgical');
  expect(surgical).toHaveLength(7);
  for (const template of surgical) {
    expect(supportsSurgicalOperations(template.code)).toBe(true);
    expect(supportsSurgicalOperations(template.name)).toBe(true);
  }
  for (const specialty of [
    'gynecology',
    'obstetricsGynecology',
    'ENT',
    'نسائية وتوليد',
    'الأذن والأنف والحنجرة',
    'أذن، أنف، حنجرة',
    'ophthalmology',
    'جراحة العيون',
  ])
    expect(supportsSurgicalOperations(specialty)).toBe(true);
  expect(supportsSurgicalOperations('باطنية', 'generalSurgery')).toBe(false);
  expect(supportsSurgicalOperations(' ', 'generalSurgery')).toBe(true);
  expect(supportsSurgicalOperations('cardiology')).toBe(false);
  expect(supportsSurgicalOperations()).toBe(false);
});

it('recognizes older clinics named after their specialty when the profile is blank', () => {
  for (const name of ['جراحة', 'عيادة النسائية', 'عيادة الأنف والأذن والحنجرة']) {
    expect(supportsSurgicalOperations(' ', 'internalMedicine', name)).toBe(true);
  }
  expect(supportsSurgicalOperations('internalMedicine', 'generalSurgery', 'عيادة الجراحة')).toBe(
    false,
  );
  expect(supportsSurgicalOperations(null, 'internalMedicine', 'عيادة الدكتور التجريبية')).toBe(
    false,
  );
});
