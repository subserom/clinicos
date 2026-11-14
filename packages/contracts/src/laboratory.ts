import { z } from 'zod';
import { medicalFormSchema, type MedicalFormDefinition } from './medical-forms';
import { daySchema } from './clinic';
import { scheduleSchema, clockSchema } from './schedules';
export const labDefinition = medicalFormSchema.refine(
  (d) =>
    !d.confidentiality &&
    d.fields.every(
      (f) =>
        !f.legacyKey &&
        !f.hidden &&
        ['short_text', 'long_text', 'number', 'measurement', 'select', 'date', 'note'].includes(
          f.type,
        ),
    ),
  'Unsupported laboratory report field',
);
export const catalogSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().trim().min(2).max(160),
  price: z.number().int().min(0).max(1000000000),
  definition: labDefinition,
  expectedVersion: z.number().int().min(0).optional(),
});
export const catalogActive = z.strictObject({
  active: z.boolean(),
  version: z.number().int().min(0),
});
export const labScheduleSchema = z.strictObject({
  version: z.number().int().min(0),
  schedule: scheduleSchema.nullable(),
});
export const bookingSchema = z.strictObject({
  requestKey: z.uuid(),
  reference: z.string().trim().min(2).max(160),
  phone: z.string().trim().max(40).default(''),
  serviceVersionId: z.uuid(),
  day: daySchema,
  time: clockSchema,
});
export const bookingState = z.strictObject({
  version: z.number().int().min(0),
  status: z.enum(['arrived', 'cancelled']),
});
export type LabCatalogEntry = {
  id: string;
  code: string;
  name: string;
  price: number;
  active: boolean;
  version: number;
  versions: {
    id: string;
    number: number;
    name: string;
    price: number;
    definition: MedicalFormDefinition;
  }[];
};
export type LabOperationsData = {
  catalog: LabCatalogEntry[];
  profile: { version: number; schedule: z.infer<typeof scheduleSchema> | null };
  appointments: {
    id: string;
    reference: string;
    phone: string;
    serviceVersionId: string;
    day: string;
    time: string;
    status: string;
    version: number;
    requestId: string | null;
  }[];
};
export type LabSnapshot = {
  versionId: string;
  serviceId: string;
  code: string;
  name: string;
  number: number;
  price: number;
  definition: MedicalFormDefinition;
};
