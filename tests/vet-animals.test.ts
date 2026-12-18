import { expect, it } from 'vitest';
import {
  animalAge,
  breedsFor,
  normalizeVetPhone,
  vetAnimalInput,
  vetWeight,
  weightDelta,
} from '../packages/contracts/src/vet-animals';

it('normalizes Iraqi phones and supports precise weight conversions', () => {
  for (const phone of ['٠٧٧١٢٣٤٥٦٧٨', '+964 7712345678', '009647712345678', '۰۷۷۱۲۳۴۵۶۷۸'])
    expect(normalizeVetPhone(phone)).toBe('07712345678');
  expect(
    vetWeight.safeParse({ weight: '0.125', unit: 'g', measurementDate: '2026-01-01' }).success,
  ).toBe(true);
  expect(
    vetWeight.safeParse({ weight: '-1', unit: 'kg', measurementDate: '2026-01-01' }).success,
  ).toBe(false);
  expect(weightDelta(1500, 1000)).toEqual({ grams: 500, percent: 50 });
});

it('computes exact and approximate ages and rejects mismatched breeds', () => {
  expect(animalAge({ dateOfBirth: '2023-01-12' }, '2025-04-13')).toEqual([
    { value: 2, unit: 'years' },
    { value: 3, unit: 'months' },
  ]);
  expect(
    animalAge(
      { estimatedAge: 6, estimatedAgeUnit: 'months', ageReferenceDate: '2025-01-01' },
      '2025-03-01',
    ),
  ).toEqual([{ value: 8, unit: 'months' }]);
  expect(animalAge({})).toEqual([]);
  expect(breedsFor('bird')).toContain('african_grey');
  expect(vetAnimalInput.safeParse({ species: 'horse', breed: 'persian' }).success).toBe(false);
  expect(
    vetAnimalInput.safeParse({
      species: 'other',
      customSpecies: 'قنفذ',
      breed: 'custom',
      customBreed: 'محلي',
    }).success,
  ).toBe(true);
  expect(vetAnimalInput.safeParse({ species: 'dog', dateOfBirth: '2999-01-01' }).success).toBe(
    false,
  );
});
