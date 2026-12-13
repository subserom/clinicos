import { bodyMassIndex, cigarettePackYears } from '../packages/contracts/src/specialty-tracking';
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  specialtyTemplates,
  specialtyGroups,
  specialtyPreviewValues,
} from '../packages/contracts/src/specialty-templates';
import {
  medicalFormSchema,
  valuesSchema,
  updateAssignmentSchema,
} from '../packages/contracts/src/medical-forms';
import {
  dentalValue,
  bodyValue,
  growthValue,
  pregnancyEstimate,
  pregnancyValue,
  imagePairValue,
} from '../packages/contracts/src/specialty-fields';
import SpecialtyWidget, { bodyRegionX } from '../apps/web/app/clinic/forms/specialty-widgets';
describe('27 versioned specialty definitions in ten shared groups', () => {
  it.each(specialtyTemplates)(
    '$code has unique stable IDs, safe schema and synthetic values',
    (t) => {
      expect(medicalFormSchema.safeParse(t.definition).success).toBe(true);
      expect(
        valuesSchema(t.definition).safeParse(
          specialtyPreviewValues[t.code] || { reason: 'بيانات صناعية' },
        ).success,
      ).toBe(true);
      expect(t.definition.fields.map((f) => f.id)).toContain('reason');
      expect(new Set(t.definition.fields.map((f) => f.id)).size).toBe(t.definition.fields.length);
    },
  );
  it.each(Object.keys(specialtyGroups))('%s contains templates', (group) =>
    expect(specialtyTemplates.some((t) => t.group === group)).toBe(true),
  );
  it('rejects unsafe specialized payloads', () => {
    expect(dentalValue.safeParse([{ tooth: '99', status: 'caries' }]).success).toBe(false);
    expect(
      bodyValue.safeParse([{ id: crypto.randomUUID(), region: 'script', view: 'front' }]).success,
    ).toBe(false);
    expect(
      growthValue.safeParse([
        { day: '2026-02-30', ageMonths: 1, weightKg: -1, heightCm: 50, headCm: 30 },
      ]).success,
    ).toBe(false);
    expect(pregnancyValue.safeParse({ lmp: '2026-11-02', asOf: '2026-11-01' }).success).toBe(false);
    expect(
      imagePairValue.safeParse({
        beforeId: 'https://example.com/private.jpg',
        afterId: null,
        note: '',
      }).success,
    ).toBe(false);
  });
  it('calculates calendar-only LMP estimates with UTC days and leap dates', () => {
    expect(pregnancyEstimate('2026-06-01', '2026-11-01')).toEqual({
      days: 153,
      weeks: 21,
      extraDays: 6,
      estimatedDueDay: '2027-03-08',
    });
    expect(pregnancyEstimate('2024-02-29', '2024-03-07')?.weeks).toBe(1);
    expect(pregnancyEstimate('2026-02-30', '2026-03-01')).toBe(null);
  });
  it.each(['dentistry', 'dermatologyCosmetics', 'pediatrics', 'obstetricsGynecology'])(
    '%s uses a real shared specialized component',
    (code) => {
      const t = specialtyTemplates.find((t) => t.code === code)!,
        f = t.definition.fields.find((f) =>
          ['dental_chart', 'body_map', 'growth_chart', 'pregnancy_dates'].includes(f.type),
        )!;
      const html = renderToStaticMarkup(
        createElement(SpecialtyWidget, {
          id: f.id,
          label: f.label,
          type: f.type,
          value: specialtyPreviewValues[code][f.id],
          disabled: false,
          onChange: () => {},
          attachments: [],
        }),
      );
      expect(html).toContain(f.label);
      if (['body_map', 'growth_chart'].includes(f.type)) expect(html).toContain('<svg');
      if (f.type === 'dental_chart') expect(html).toContain('السن 16');
    },
  );
  it('all published identities are stable, and psychiatry prohibits shared-file fields', () => {
    expect(specialtyTemplates).toHaveLength(27);
    expect(new Set(specialtyTemplates.map((t) => t.templateId)).size).toBe(27);
    expect(new Set(specialtyTemplates.map((t) => t.versionId)).size).toBe(27);
    expect(Object.keys(specialtyGroups)).toHaveLength(10);
    expect(specialtyTemplates.filter((t) => t.group === 'clinical')).toHaveLength(11);
    expect(specialtyTemplates.filter((t) => t.group === 'surgical')).toHaveLength(7);
    expect(specialtyTemplates.map((t) => t.code)).toEqual([
      'internalMedicine', 'cardiology', 'diabetesEndocrinology', 'nephrology', 'gastroenterology',
      'generalSurgery', 'orthopedics', 'neurosurgery', 'urology', 'obstetricsGynecology',
      'pediatrics', 'ophthalmology', 'ent', 'dermatologyCosmetics', 'dentistry', 'radiologyUltrasound',
      'psychiatry', 'otherSpecialties', 'neurology', 'hematology', 'medicalOncology', 'familyMedicine',
      'clinicalNutritionObesity', 'pulmonology', 'cardiothoracicVascularSurgery',
      'plasticReconstructiveSurgery', 'gastrointestinalBariatricSurgery',
    ]);
    specialtyTemplates.forEach((t, i) => {
      expect(t.templateId).toBe('00000000-0000-4000-8000-000000000' + (201 + i));
      expect(t.versionId).toBe('00000000-0000-4000-8000-00000000' + (1201 + i));
    });
    const p = specialtyTemplates.find((t) => t.code === 'psychiatry')!;
    expect(p.definition.confidentiality).toBe('mental_health');
    expect(p.definition.fields.some((f) => f.legacyKey)).toBe(false);
    expect(
      medicalFormSchema.safeParse({
        ...p.definition,
        fields: [...p.definition.fields, { id: 'file', label: 'File', type: 'attachment' }],
      }).success,
    ).toBe(false);
  });
});

it('assignment upgrades preserve omitted doctor and specialty restrictions', () => {
  const versionId = crypto.randomUUID();
  expect(updateAssignmentSchema.parse({ revision: 0, versionId })).toEqual({
    revision: 0,
    versionId,
  });
});

it('keeps anatomical right/left consistent when the body turns to posterior view', () => {
  expect(bodyRegionX(12, 20, 'front')).toBeLessThan(bodyRegionX(78, 20, 'front'));
  expect(bodyRegionX(12, 20, 'back')).toBeGreaterThan(bodyRegionX(78, 20, 'back'));
  expect(bodyRegionX(36, 38, 'back')).toBe(bodyRegionX(36, 38, 'front'));
});

it('keeps read-only chart navigation available without assuming undocumented teeth are healthy', () => {
  const props = {
    id: 'teeth',
    label: 'مخطط قديم',
    type: 'dental_chart',
    value: specialtyPreviewValues.dentistry.teeth,
    disabled: true,
    onChange: () => {},
    attachments: [],
  };
  const html = renderToStaticMarkup(createElement(SpecialtyWidget, props));
  const navigation = html.match(/<button[^>]*aria-label="السن 16"[^>]*>/)?.[0] || '';
  expect(navigation).not.toBe('');
  expect(navigation).not.toContain('disabled');
  expect(html).toContain('<fieldset disabled=""');
  expect(html).toContain('غير موثق');
  expect(html).not.toContain('title="سليم"');
  const body = renderToStaticMarkup(
    createElement(SpecialtyWidget, {
      ...props,
      type: 'body_map',
      value: specialtyPreviewValues.dermatologyCosmetics.bodyMap,
    }),
  );
  expect(body).toContain('<textarea');
  expect(body).toContain('disabled=""');
});

it('computes BMI and cigarette pack-years without replacing missing or zero inputs', () => {
  expect(bodyMassIndex(81, 180)).toBe(25);
  expect(bodyMassIndex(81, 0)).toBeUndefined();
  expect(bodyMassIndex(undefined, 180)).toBeUndefined();
  expect(cigarettePackYears(10, 8)).toBe(4);
  expect(cigarettePackYears(0, 8)).toBe(0);
  expect(cigarettePackYears(null, 8)).toBeUndefined();
});
