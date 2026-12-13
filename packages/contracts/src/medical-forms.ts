import { z } from 'zod';
import {
  dentalValue,
  bodyValue,
  growthValue,
  pregnancyValue,
  imagePairValue,
} from './specialty-fields';
import { daySchema } from './clinic';
const key = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/)
  .refine((v) => !['constructor', 'prototype', 'toString', 'hasOwnProperty'].includes(v));
const label = z.string().trim().min(1).max(160);
const option = z.strictObject({ value: key, label });
const options = z
  .array(option)
  .min(1)
  .max(50)
  .refine((v) => new Set(v.map((o) => o.value)).size === v.length);
export const legacyKeys = [
  'reason',
  'examination',
  'diagnosis',
  'plan',
  'prescription',
  'followUpPeriod',
  'followUpDay',
] as const;
const base = {
  id: key,
  label,
  required: z.boolean().default(false),
  hidden: z.boolean().optional(),
  description: z.string().max(500).optional(),
  legacyKey: z.enum(legacyKeys).optional(),
};
const text = z.strictObject({
  ...base,
  type: z.enum(['short_text', 'long_text']),
  maxLength: z.number().int().min(1).max(4000).default(4000),
});
const number = z.strictObject({
  ...base,
  type: z.literal('number'),
  min: z.number().finite().min(-1e9).max(1e9).optional(),
  max: z.number().finite().min(-1e9).max(1e9).optional(),
});
const date = z.strictObject({ ...base, type: z.literal('date') });
const time = z.strictObject({ ...base, type: z.literal('time') });
const choice = z.strictObject({
  ...base,
  type: z.enum(['select', 'multi_select', 'radio']),
  options,
});
const checkbox = z.strictObject({ ...base, type: z.literal('checkbox') });
const measurement = z.strictObject({
  ...base,
  type: z.literal('measurement'),
  units: z
    .array(label)
    .min(1)
    .max(10)
    .refine((v) => new Set(v).size === v.length),
  min: z.number().finite().min(-1e9).max(1e9).optional(),
  max: z.number().finite().min(-1e9).max(1e9).optional(),
});
const cell = z.union([text, number, date, time, choice, checkbox, measurement]);
export const vitalMetrics = {
  systolic: { label: 'الضغط الانقباضي', unit: 'mmHg', min: 0, max: 400 },
  diastolic: { label: 'الضغط الانبساطي', unit: 'mmHg', min: 0, max: 300 },
  pulse: { label: 'النبض', unit: 'bpm', min: 0, max: 350 },
  temperature: { label: 'الحرارة', unit: '°C', min: 20, max: 50 },
  oxygen: { label: 'تشبع الأوكسجين', unit: '%', min: 0, max: 100 },
  respiration: { label: 'التنفس', unit: '/min', min: 0, max: 150 },
  weight: { label: 'الوزن', unit: 'kg', min: 0, max: 1000 },
  height: { label: 'الطول', unit: 'cm', min: 0, max: 300 },
} as const;
export const fieldSchema = z.union([
  cell,
  z.strictObject({
    ...base,
    type: z.enum(['dental_chart', 'body_map', 'growth_chart', 'pregnancy_dates', 'image_pair']),
  }),
  z.strictObject({
    ...base,
    type: z.literal('vitals'),
    metrics: z
      .array(
        z.enum([
          'systolic',
          'diastolic',
          'pulse',
          'temperature',
          'oxygen',
          'respiration',
          'weight',
          'height',
        ]),
      )
      .min(1)
      .max(8)
      .refine((v) => new Set(v).size === v.length),
  }),
  z.strictObject({
    ...base,
    type: z.literal('repeating_table'),
    columns: z.array(cell).min(1).max(8),
    maxRows: z.number().int().min(1).max(50).default(20),
  }),
  z.strictObject({ ...base, type: z.literal('note'), text: z.string().max(4000).default(''), collapsible: z.boolean().optional() }),
  z.strictObject({ ...base, type: z.literal('attachment') }),
  z.strictObject({
    ...base,
    type: z.literal('custom'),
    widget: z.enum(['text', 'rating', 'segmented']),
    options: options.optional(),
  }),
]);
export const medicalFormSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    title: label,
    confidentiality: z.literal('mental_health').optional(),
    fields: z.array(fieldSchema).min(1).max(80),
  })
  .superRefine((v, ctx) => {
    const ids = new Set<string>(),
      bindings = new Set<string>();
    const bad = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (
      v.confidentiality === 'mental_health' &&
      v.fields.some((f) => f.type === 'attachment' || f.type === 'image_pair')
    )
      bad('Mental health attachments are not supported');
    for (const f of v.fields) {
      if (ids.has(f.id)) bad('Duplicate field ID');
      ids.add(f.id);
      if (f.hidden && f.required) bad('Required fields cannot be hidden');
      if (f.legacyKey) {
        if (bindings.has(f.legacyKey)) bad('Duplicate legacy binding');
        bindings.add(f.legacyKey);
        if (
          f.legacyKey === 'followUpDay'
            ? f.type !== 'date'
            : !['short_text', 'long_text'].includes(f.type)
        )
          bad('Invalid legacy binding type');
      }
      if ('min' in f && f.min !== undefined && f.max !== undefined && f.min > f.max)
        bad('Invalid numeric range');
      if (f.type === 'custom' && (f.widget === 'segmented') !== !!f.options)
        bad('Segmented widgets require options only');
      if (f.type === 'note' && (f.required || f.legacyKey))
        bad('Notes cannot be required or bound');
      if (f.type === 'repeating_table') {
        if (new Set(f.columns.map((c) => c.id)).size !== f.columns.length)
          bad('Duplicate column ID');
        for (const c of f.columns) {
          if (c.legacyKey) bad('Table columns cannot bind Visit fields');
          if ('min' in c && c.min !== undefined && c.max !== undefined && c.min > c.max)
            bad('Invalid column numeric range');
        }
      }
    }
    if (new TextEncoder().encode(JSON.stringify(v)).length > 48000) bad('Schema too large');
  });
export type MedicalFormDefinition = z.infer<typeof medicalFormSchema>;
export type MedicalField = MedicalFormDefinition['fields'][number];
export type MedicalValues = Record<string, unknown>;
function valueSchema(f: MedicalField, complete = false): z.ZodType {
  switch (f.type) {
    case 'dental_chart':
      return dentalValue;
    case 'body_map':
      return bodyValue;
    case 'growth_chart':
      return growthValue;
    case 'pregnancy_dates':
      return pregnancyValue;
    case 'image_pair':
      return imagePairValue;
    case 'short_text':
    case 'long_text':
      return z.string().max(Math.min(f.maxLength, f.legacyKey === 'followUpPeriod' ? 120 : 4000));
    case 'number':
      return z
        .number()
        .finite()
        .min(f.min ?? -1e9)
        .max(f.max ?? 1e9);
    case 'date':
      return daySchema.or(z.literal(''));
    case 'time':
      return z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
        .or(z.literal(''));
    case 'select':
    case 'radio':
      return z.enum(f.options.map((o) => o.value) as [string, ...string[]]).or(z.literal(''));
    case 'multi_select':
      return z
        .array(z.enum(f.options.map((o) => o.value) as [string, ...string[]]))
        .max(f.options.length)
        .refine((v) => new Set(v).size === v.length);
    case 'checkbox':
      return z.boolean();
    case 'measurement':
      return z.strictObject({
        value: z
          .number()
          .finite()
          .min(f.min ?? -1e9)
          .max(f.max ?? 1e9),
        unit: z.enum(f.units as [string, ...string[]]),
      });
    case 'vitals':
      return z.strictObject(
        Object.fromEntries(
          f.metrics.map((k) => [
            k,
            z.number().finite().min(vitalMetrics[k].min).max(vitalMetrics[k].max).optional(),
          ]),
        ),
      );
    case 'repeating_table':
      return z
        .array(valuesSchema({ schemaVersion: 1, title: f.label, fields: f.columns }, complete))
        .max(f.maxRows);
    case 'attachment':
      return z.uuid();
    case 'custom':
      return f.widget === 'rating'
        ? z.number().int().min(0).max(10)
        : f.widget === 'segmented'
          ? z.enum(f.options!.map((o) => o.value) as [string, ...string[]]).or(z.literal(''))
          : z.string().max(4000);
    case 'note':
      return z.never();
  }
}
export function valuesSchema(
  definition: MedicalFormDefinition,
  complete = false,
): z.ZodType<MedicalValues> {
  return z
    .strictObject(
      Object.fromEntries(
        definition.fields
          .filter((f) => f.type !== 'note')
          .map((f) => [f.id, valueSchema(f, complete).nullable().optional()]),
      ),
    )
    .superRefine((values, ctx) => {
      if (new TextEncoder().encode(JSON.stringify(values)).length > 64000)
        ctx.addIssue({ code: 'custom', message: 'Answers too large' });
      if (complete)
        for (const f of definition.fields) {
          const v = values[f.id];
          if (
            f.required &&
            (v == null ||
              (typeof v === 'string' && !v.trim()) ||
              (Array.isArray(v) && !v.length) ||
              (f.type === 'vitals' &&
                f.metrics.some((k) => (v as Record<string, unknown>)?.[k] == null)))
          )
            ctx.addIssue({ code: 'custom', path: [f.id], message: 'Required field' });
        }
    });
}
export const generalMedicalForm = medicalFormSchema.parse({
  schemaVersion: 1,
  title: 'النموذج الطبي العام',
  fields: [
    ...(
      [
        ['reason', 'سبب الزيارة'],
        ['examination', 'الفحص'],
        ['diagnosis', 'التشخيص'],
        ['plan', 'الخطة العلاجية'],
        ['prescription', 'الوصفة'],
        ['followUpPeriod', 'المتابعة'],
      ] as const
    ).map(([id, label]) => ({ id, label, type: 'long_text', legacyKey: id })),
    { id: 'followUpDay', label: 'تاريخ المتابعة', type: 'date', legacyKey: 'followUpDay' },
  ],
});
export const templateCreateSchema = z.strictObject({ name: label, definition: medicalFormSchema });
export const cloneTemplateSchema = z.strictObject({ name: label, versionId: z.uuid() });
export const newVersionSchema = z.strictObject({ sourceVersionId: z.uuid() });
export const editVersionSchema = z.strictObject({
  revision: z.number().int().min(0),
  definition: medicalFormSchema,
});
export const publishVersionSchema = z.strictObject({ revision: z.number().int().min(0) });
export const assignmentSchema = z.strictObject({
  versionId: z.uuid(),
  specialty: z.string().trim().min(1).max(120).nullable().default(null),
  doctorId: z.uuid().nullable().default(null),
  active: z.boolean().default(true),
});
export const updateAssignmentSchema = z.strictObject({
  revision: z.number().int().min(0),
  versionId: z.uuid().optional(),
  specialty: z.string().trim().min(1).max(120).nullable().optional(),
  doctorId: z.uuid().nullable().optional(),
  active: z.boolean().optional(),
});
export const answerSchema = z.strictObject({
  revision: z.number().int().min(0),
  visitVersion: z.number().int().min(0),
  values: z.unknown(),
});
export const generalTemplateId = '00000000-0000-4000-8000-000000000101';
export const generalVersionId = '00000000-0000-4000-8000-000000000102';
