import { z } from 'zod';
import type { MedicalFormDefinition, MedicalValues } from './medical-forms';

const daySchema = z.iso.date();
const measurement = z.object({ value: z.number().finite(), unit: z.string() });
const bloodTables = new Set(['cbcCounts', 'cbcIndices', 'bloodMeasures', 'coagMeasures']);
const bodyFields = new Set(['anthropometry', 'bariatric']);

export type WeightPoint = {
  day: string;
  weight?: number;
  bmi?: number;
  waist?: number;
  fat?: number;
  visitId: string;
};
export type BloodPoint = {
  day: string;
  metric: string;
  value: number;
  unit: string;
  visitId: string;
};
export type SpecialtyTracking = {
  day: string;
  visitId: string;
  weights?: WeightPoint[];
  blood?: BloodPoint[];
};

export function bodyMassIndex(kg: unknown, cm: unknown) {
  if (
    typeof kg !== 'number' ||
    typeof cm !== 'number' ||
    !Number.isFinite(kg) ||
    !Number.isFinite(cm) ||
    kg <= 0 ||
    cm <= 0
  )
    return undefined;
  const value = kg / (cm / 100) ** 2;
  return Number.isFinite(value) ? value : undefined;
}

export function cigarettePackYears(cigarettesPerDay: unknown, years: unknown) {
  if (
    typeof cigarettesPerDay !== 'number' ||
    typeof years !== 'number' ||
    !Number.isFinite(cigarettesPerDay) ||
    !Number.isFinite(years) ||
    cigarettesPerDay < 0 ||
    years < 0
  )
    return undefined;
  const value = (cigarettesPerDay / 20) * years;
  return Number.isFinite(value) ? value : undefined;
}

export function tracksWeight(definition: MedicalFormDefinition) {
  return definition.fields.some((field) => field.type === 'note' && bodyFields.has(field.id));
}

export function tracksBlood(definition: MedicalFormDefinition) {
  return definition.fields.some(
    (field) => field.type === 'repeating_table' && bloodTables.has(field.id),
  );
}

function inUnit(raw: unknown, unit: string) {
  const parsed = measurement.safeParse(raw);
  return parsed.success && parsed.data.unit === unit ? parsed.data.value : undefined;
}

export function weightPoints(
  definition: MedicalFormDefinition,
  values: MedicalValues,
  day: string,
  visitId: string,
) {
  const vitals = Object.assign(
    {},
    ...definition.fields
      .filter((field) => field.type === 'vitals')
      .map((field) => values[field.id]),
  ) as { weight?: number; height?: number };
  const body: WeightPoint = {
    day,
    visitId,
    weight: vitals.weight,
    bmi: bodyMassIndex(vitals.weight, vitals.height),
    waist: inUnit(values.waist, 'cm'),
    fat: inUnit(values.bodyFat, '%'),
  };
  const result: WeightPoint[] = [];
  if ([body.weight, body.bmi, body.waist, body.fat].some((value) => value !== undefined))
    result.push(body);
  const followUp = z
    .array(
      z.object({
        day: daySchema,
        weight: measurement.nullish(),
        bmi: measurement.nullish(),
      }),
    )
    .safeParse(values.bariatricFollowUp);
  if (followUp.success)
    for (const row of followUp.data) {
      const weight = inUnit(row.weight, 'kg');
      const bmi = inUnit(row.bmi, 'kg/m²');
      if (weight !== undefined || bmi !== undefined)
        result.push({ day: row.day, visitId, weight, bmi });
    }
  return result;
}

export function bloodPoints(
  definition: MedicalFormDefinition,
  values: MedicalValues,
  visitId: string,
) {
  const result: BloodPoint[] = [];
  for (const field of definition.fields) {
    if (field.type !== 'repeating_table' || !bloodTables.has(field.id)) continue;
    const rows = values[field.id];
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || !daySchema.safeParse(row.day).success) continue;
      for (const column of field.columns) {
        if (column.type !== 'measurement') continue;
        const parsed = measurement.safeParse(row[column.id]);
        if (parsed.success && column.units.includes(parsed.data.unit)) {
          result.push({ day: row.day, metric: column.label, visitId, ...parsed.data });
        }
      }
    }
  }
  return result;
}
