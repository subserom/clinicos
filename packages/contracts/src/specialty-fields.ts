import { z } from 'zod';
import { daySchema } from './clinic';
export const toothCodes = [
  ...Array.from({ length: 4 }, (_, q) =>
    Array.from({ length: 8 }, (_, n) => `${q + 1}${n + 1}`),
  ).flat(),
  ...Array.from({ length: 4 }, (_, q) =>
    Array.from({ length: 5 }, (_, n) => `${q + 5}${n + 1}`),
  ).flat(),
];
export const toothStatuses = {
  healthy: 'سليم',
  caries: 'تسوّس',
  restored: 'مرمم',
  missing: 'مفقود',
  crown: 'تاج',
  implant: 'زرعة',
  other: 'أخرى',
} as const;
export const bodyRegions = {
  head: 'الرأس',
  neck: 'العنق',
  chest: 'الصدر',
  abdomen: 'البطن',
  back: 'الظهر',
  right_arm: 'الذراع الأيمن',
  left_arm: 'الذراع الأيسر',
  right_leg: 'الساق اليمنى',
  left_leg: 'الساق اليسرى',
} as const;
export const dentalValue = z
  .array(
    z.strictObject({
      tooth: z.enum(toothCodes as [string, ...string[]]),
      status: z.enum(
        Object.keys(toothStatuses) as [
          keyof typeof toothStatuses,
          ...(keyof typeof toothStatuses)[],
        ],
      ),
      note: z.string().max(1000).default(''),
      procedure: z.string().max(1000).default(''),
      costIqd: z.number().int().min(0).max(1e9).default(0),
    }),
  )
  .max(52)
  .refine((v) => new Set(v.map((t) => t.tooth)).size === v.length);
export const bodyValue = z
  .array(
    z.strictObject({
      id: z.uuid(),
      region: z.enum(
        Object.keys(bodyRegions) as [keyof typeof bodyRegions, ...(keyof typeof bodyRegions)[]],
      ),
      view: z.enum(['front', 'back']),
      note: z.string().max(1000).default(''),
    }),
  )
  .max(50)
  .refine((v) => new Set(v.map((t) => t.id)).size === v.length);
export const growthValue = z
  .array(
    z.strictObject({
      day: daySchema,
      ageMonths: z.number().min(0).max(216),
      weightKg: z.number().positive().max(250).nullable(),
      heightCm: z.number().min(10).max(220).nullable(),
      headCm: z.number().min(10).max(80).nullable(),
    }),
  )
  .max(100)
  .refine((v) => new Set(v.map((t) => t.day)).size === v.length);
export const pregnancyValue = z
  .strictObject({ lmp: daySchema, asOf: daySchema })
  .refine((v) => v.lmp <= v.asOf, 'LMP must not be after reference day');
export const imagePairValue = z.strictObject({
  beforeId: z.uuid().nullable(),
  afterId: z.uuid().nullable(),
  note: z.string().max(1000).default(''),
});
export type DentalValue = z.infer<typeof dentalValue>;
export type BodyValue = z.infer<typeof bodyValue>;
export type GrowthValue = z.infer<typeof growthValue>;
export function pregnancyEstimate(lmp: string, asOf: string) {
  if (!pregnancyValue.safeParse({ lmp, asOf }).success) return null;
  const days = Math.floor(
    (Date.parse(asOf + 'T00:00:00Z') - Date.parse(lmp + 'T00:00:00Z')) / 86400000,
  );
  return {
    days,
    weeks: Math.floor(days / 7),
    extraDays: days % 7,
    estimatedDueDay: new Date(Date.parse(lmp + 'T00:00:00Z') + 280 * 86400000)
      .toISOString()
      .slice(0, 10),
  };
}
/** Future PACS adapters must authorize organization/branch/patient and return opaque studies; no URLs or execution in schemas. No adapter is installed. */
export interface PacsExtension {
  lookupStudy(
    context: { organizationId: string; branchId: string; patientId: string; visitId: string },
    studyUid: string,
  ): Promise<{ studyUid: string; description: string }>;
}

export const specialtyGroups = {
  clinical: 'الاختصاصات السريرية',
  surgical: 'الاختصاصات الجراحية',
  obstetrics: 'النسائية والتوليد',
  pediatrics: 'طب الأطفال',
  eye_ent: 'العيون والأنف والأذن والحنجرة',
  dermatology: 'الجلدية والتجميل',
  dentistry: 'الأسنان',
  imaging: 'الأشعة والسونار',
  psychiatry: 'الطب النفسي',
  other: 'الاختصاصات الأخرى',
} as const;
