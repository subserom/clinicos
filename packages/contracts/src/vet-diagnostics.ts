import { z } from 'zod';
import { daySchema } from './platform';

export const vetExamGroups = {
  blood: ['CBC', 'PCV', 'blood_smear', 'reticulocytes'],
  chemistry: [
    'ALT',
    'AST',
    'ALP',
    'GGT',
    'urea',
    'creatinine',
    'glucose',
    'albumin',
    'total_protein',
    'bilirubin',
    'calcium',
    'phosphorus',
    'electrolytes',
  ],
  urine: ['urinalysis', 'urine_specific_gravity', 'urine_sediment'],
  parasites: ['fecal_exam'],
  hormones: ['T4', 'TSH', 'cortisol'],
  rapidTests: ['Parvovirus', 'Distemper', 'FIV', 'FeLV'],
  imaging: ['radiography', 'ultrasound', 'doppler', 'echocardiography', 'CT', 'MRI', 'ECG'],
  pathology: ['cytology', 'histopathology', 'microbiology'],
} as const;
export const vetExamStates = [
  'requested',
  'processing',
  'received',
  'reviewed',
  'cancelled',
] as const;
const line = (max = 160) => z.string().trim().max(max).default('');
const name = z.string().trim().min(1).max(160);
const positive = z
  .string()
  .regex(/^\d{1,8}(\.\d{1,6})?$/)
  .refine((v) => Number(v) > 0);
const requestKey = z.uuid();
const version = z.number().int().nonnegative();

export const vetExamRequest = z.strictObject({
  requestKey,
  visitId: z.uuid(),
  tests: z
    .array(name)
    .min(1)
    .max(20)
    .refine(
      (items) => new Set(items.map((item) => item.toLocaleLowerCase('en'))).size === items.length,
    ),
  sample: line(),
  site: line(),
  laboratory: line(),
  reason: line(1000),
  priority: z.enum(['routine', 'urgent']).default('routine'),
  notes: line(1000),
});

const measurement = z.strictObject({
  name,
  value: z
    .string()
    .trim()
    .regex(/^-?\d{1,12}(\.\d{1,8})?$/),
  unit: name,
  reference: line(),
});
export const vetExamResult = z
  .strictObject({
    reportDay: daySchema,
    report: line(4000),
    measurements: z
      .array(measurement)
      .max(40)
      .refine(
        (items) =>
          new Set(items.map((item) => item.name.toLocaleLowerCase('en'))).size === items.length,
      ),
    attachments: z
      .array(z.uuid())
      .max(12)
      .refine((items) => new Set(items).size === items.length),
  })
  .refine((value) => value.report || value.measurements.length || value.attachments.length);

export const vetExamChange = z.discriminatedUnion('action', [
  z.strictObject({ version, requestKey, action: z.enum(['process', 'review', 'cancel']) }),
  z.strictObject({ version, requestKey, action: z.literal('receive'), result: vetExamResult }),
]);

const withdrawalInterval = z.strictObject({
  duration: z.number().int().min(0).max(3650),
  unit: z.enum(['hours', 'days']),
  source: name,
});
export const vetWithdrawal = z
  .strictObject({
    lastGivenAt: z.iso.datetime({ offset: true }),
    milk: withdrawalInterval.nullable(),
    meat: withdrawalInterval.nullable(),
    eggs: withdrawalInterval.nullable(),
  })
  .refine((value) => value.milk || value.meat || value.eggs);

const prescriptionLine = z.strictObject({
  drug: name,
  ingredient: line(),
  form: line(),
  strength: line(),
  dose: positive,
  doseUnit: name,
  route: name,
  frequency: name,
  duration: name,
  quantity: positive,
  quantityUnit: name,
  instructions: line(500),
  withdrawal: vetWithdrawal.optional(),
});
export const vetPrescriptionSave = z.strictObject({
  version,
  requestKey,
  lines: z.array(prescriptionLine).min(1).max(40),
  instructions: line(1000),
});
export const vetPrescriptionApprove = z.strictObject({ version, requestKey });
export const vetPrescriptionReopen = vetPrescriptionApprove.extend({
  reason: z.string().trim().min(3).max(500),
});
export const vetDoseInput = z.strictObject({
  weight: positive,
  weightUnit: z.enum(['g', 'kg']),
  perKg: positive,
  doseUnit: z.enum(['mg', 'µg', 'mL', 'IU']),
  dosesPerDay: z.number().int().min(1).max(24),
  inputBasis: z.enum(['perDose', 'perDay']),
});

export type VetExamDocument = {
  id: string;
  visitId: string;
  animalId: string;
  test: string;
  status: (typeof vetExamStates)[number];
  version: number;
  createdAt: string;
  details: Pick<
    z.output<typeof vetExamRequest>,
    'sample' | 'site' | 'laboratory' | 'reason' | 'priority' | 'notes'
  >;
  result: z.output<typeof vetExamResult> | null;
  receivedAt: string | null;
  reviewedAt: string | null;
};
export type VetPrescriptionDraft = z.output<typeof vetPrescriptionSave>;
