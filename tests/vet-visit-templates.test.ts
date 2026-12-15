import { expect, it } from 'vitest';
import { valuesSchema } from '../packages/contracts/src/medical-forms';
import { species } from '../packages/contracts/src/vet-animals';
import {
  composeVetVisitTemplate,
  defaultVetTemplateSettings,
  vetTemplateSettingsSchema,
  vetVisitAddons,
  vetMaxCustomFields,
} from '../packages/contracts/src/vet-visit-templates';

const customFields = Array.from({ length: vetMaxCustomFields }, (_, index) => ({
  id: 'vetCustom_' + index.toString(16).padStart(32, '0'),
  ar: 'حقل العيادة ' + index,
  en: 'Clinic field ' + index,
}));

it.each(species)('composes unique veterinary fields for %s in both languages', (kind) => {
  const settings = { version: 1, defaultAddons: [...vetVisitAddons], customFields };
  const ar = composeVetVisitTemplate({ species: kind, settings, language: 'ar' });
  const en = composeVetVisitTemplate({ species: kind, settings, language: 'en' });
  const ids = ar.definition.fields.map(({ id }) => id);
  expect(en.definition.fields.map(({ id }) => id)).toEqual(ids);
  expect(ar.addons).toEqual(vetVisitAddons);
  expect(ids.filter((id) => id === 'vet_weight')).toHaveLength(1);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ar.definition.fields.every(({ label }) => /\p{Script=Arabic}/u.test(label))).toBe(true);
  expect(en.definition.fields.every(({ label }) => !/\p{Script=Arabic}/u.test(label))).toBe(true);
  expect(
    ar.definition.fields.every(
      ({ type }) =>
        !['vitals', 'growth_chart', 'pregnancy_dates', 'dental_chart', 'body_map'].includes(type),
    ),
  ).toBe(true);
});

it('combines feline dermatology and bovine pregnancy with the general form', () => {
  const settings = { ...defaultVetTemplateSettings, defaultAddons: ['dermatology'] as const };
  const cat = composeVetVisitTemplate({
    species: 'cat',
    language: 'ar',
    settings: { ...settings, defaultAddons: [...settings.defaultAddons] },
    addons: ['dermatology'],
  });
  const cattle = composeVetVisitTemplate({
    species: 'cattle',
    language: 'en',
    settings: defaultVetTemplateSettings,
    addons: ['reproduction'],
  });
  expect(cat.addons).toEqual(['dermatology']);
  expect(cat.definition.fields.map(({ id }) => id)).toEqual(
    expect.arrayContaining(['vet_complaint', 'vet_retroviruses', 'vet_dermatologyPhotos']),
  );
  expect(cattle.definition.fields.map(({ id }) => id)).toEqual(
    expect.arrayContaining(['vet_complaint', 'vet_rumen', 'vet_pregnancy']),
  );
});

it('validates answers against their original snapshot and distinguishes unknown from absent', () => {
  const initial = composeVetVisitTemplate({
    species: 'bird',
    language: 'en',
    settings: { version: 1, customFields: customFields.slice(0, 1), defaultAddons: [] },
  });
  const saved = JSON.parse(JSON.stringify(initial)) as typeof initial;
  const revised = composeVetVisitTemplate({
    species: 'bird',
    language: 'ar',
    settings: { ...defaultVetTemplateSettings, version: 2 },
  });
  const schema = valuesSchema(saved.definition);
  const answers = {
    [customFields[0].id]: 'Clinical observation',
    vet_vomiting: 'unknown',
    vet_diarrhea: 'absent',
    vet_weight: { value: 182.25, unit: 'g' },
  };
  expect(initial.definition.fields.find(({ id }) => id === 'vet_weight')).toMatchObject({
    units: ['g', 'kg'],
  });
  expect(schema.parse(answers)).toEqual(answers);
  expect(schema.safeParse({ vet_weight: { value: 2, unit: 'lb' } }).success).toBe(false);
  expect(valuesSchema(revised.definition).safeParse(answers).success).toBe(false);
  expect(revised.settingsVersion).toBe(2);
  expect(saved.settingsVersion).toBe(1);
});

it('rejects duplicate additions, duplicate field IDs, and an invalid custom field namespace', () => {
  for (const bad of [
    { ...defaultVetTemplateSettings, defaultAddons: ['dermatology', 'dermatology'] },
    { ...defaultVetTemplateSettings, customFields: [customFields[0], customFields[0]] },
    { ...defaultVetTemplateSettings, customFields: [{ ...customFields[0], id: 'vet_weight' }] },
  ])
    expect(vetTemplateSettingsSchema.safeParse(bad).success).toBe(false);
});
