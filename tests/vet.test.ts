import { expect, it } from 'vitest';
import {
  vetBranchSchema,
  vetClinicTypes,
  vetRoles,
  vetSettingsSchema,
} from '../packages/contracts/src/vet';
import { entitySchema, systems } from '../packages/contracts/src/platform';
import { ar, en } from '../packages/localization/src';
import { vetText } from '../packages/localization/src/vet';
import { vetFixture } from './vet-fixture';

it('validates VetOS clinic data and supplies bilingual names for every type and role', () => {
  expect(systems).toEqual(['ClinicOS', 'ClinicOS+', 'PharmaOS', 'LabOS', 'VetOS']);
  expect(vetText.ar.label).toBe('النظام البيطري');
  expect(vetText.en.label).toBe('VetOS');
  for (const type of vetClinicTypes) {
    expect(vetText.ar.types[type]).toMatch(/\p{Script=Arabic}/u);
    expect(vetText.en.types[type]).toMatch(/[A-Za-z]/);
  }
  for (const { name, permissions } of vetRoles) {
    expect(ar[name as keyof typeof ar]).toMatch(/\p{Script=Arabic}/u);
    expect(en[name as keyof typeof en]).toMatch(/[A-Za-z]/);
    expect(permissions).toContain('vet.access');
  }
  const branch = {
    ...vetFixture,
    name: 'عيادة بيطرية تجريبية',
    doctorName: 'طبيب تجريبي',
    governorate: 'بغداد',
    phone: '07000000000',
  };
  expect(vetBranchSchema.safeParse(branch).success).toBe(true);
  expect(vetBranchSchema.safeParse({ ...branch, clinicType: 'unknown' }).success).toBe(false);
  expect(
    vetSettingsSchema.safeParse({
      ...branch,
      version: 0,
      timezone: 'Etc/UTC',
      locale: 'ar',
      theme: 'glass',
    }).success,
  ).toBe(true);
  const provision = {
    system: 'VetOS',
    name: branch.name,
    governorate: branch.governorate,
    phone: branch.phone,
    accountName: branch.doctorName,
    username: 'vet-demo',
    vet: vetFixture,
    period: {
      planName: 'Demo',
      kind: 'free',
      startsOn: '2026-12-14',
      price: 0,
      requestKey: '00000000-0000-4000-8000-000000000001',
    },
  };
  expect(entitySchema.safeParse(provision).success).toBe(true);
  expect(entitySchema.safeParse({ ...provision, vet: undefined }).success).toBe(false);
  expect(entitySchema.safeParse({ ...provision, system: 'ClinicOS' }).success).toBe(false);
});
