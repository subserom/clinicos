import { z } from 'zod';
import { daySchema } from './clinic';

export const surgeryStatuses = ['scheduled', 'completed', 'cancelled'] as const;
const status = z.enum(surgeryStatuses);
const details = z.strictObject({
  title: z.string().trim().min(2).max(160),
  day: daySchema,
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable(),
  notes: z.string().trim().max(4000),
});
export const surgeryCreate = details.extend({ patientId: z.uuid(), requestKey: z.uuid() });
export const surgeryUpdate = z.discriminatedUnion('action', [
  details.extend({ action: z.literal('edit'), version: z.number().int().nonnegative() }),
  z.strictObject({
    action: z.enum(['complete', 'cancel']),
    version: z.number().int().nonnegative(),
  }),
]);
export const surgeryQuery = z.object({
  day: daySchema.optional(),
  status: status.optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export const surgeryPatientQuery = z.object({ q: z.string().trim().min(1).max(120) });

export type SurgeryPatient = { id: string; fileNumber: number; name: string };
export type SurgeryRecord = z.infer<typeof details> & {
  id: string;
  patient: SurgeryPatient;
  status: z.infer<typeof status>;
  version: number;
};
