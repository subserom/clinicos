import { z } from 'zod';
import { daySchema } from './platform';
import { species, vetAnimalInput, vetOwnerInput } from './vet-animals';

export const vetVisitTypes = [
  'initial',
  'review',
  'vaccination',
  'routine',
  'emergency',
  'surgery',
  'postoperative',
  'pregnancy',
  'laboratory',
  'imaging',
  'procedure',
  'other',
] as const;
export const vetAppointmentStatuses = [
  'booked',
  'arrived',
  'called',
  'in_progress',
  'completed',
  'cancelled',
  'no_show',
] as const;
export const vetActiveAppointmentStatuses = ['booked', 'arrived', 'called', 'in_progress'] as const;
export const vetPaymentMethods = ['cash', 'card', 'transfer', 'unpaid'] as const;

const appointmentStatus = z.enum(vetAppointmentStatuses);
export const vetBookingDetails = z.strictObject({
  day: daySchema,
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable(),
  doctorId: z.uuid().nullable(),
  visitType: z.enum(vetVisitTypes),
  priority: z.enum(['normal', 'urgent', 'emergency']).default('normal'),
  notes: z.string().trim().max(1000).default(''),
  fee: z.number().int().min(0).max(1_000_000_000).default(0),
  paymentMethod: z.enum(vetPaymentMethods).default('unpaid'),
});
export const vetBookingRequest = z.strictObject({
  requestKey: z.uuid(),
  owner: z.uuid().or(vetOwnerInput),
  items: z
    .array(
      z.discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('existing'),
          animalId: z.uuid(),
          details: vetBookingDetails,
        }),
        z.strictObject({
          kind: z.literal('new'),
          animal: vetAnimalInput,
          details: vetBookingDetails,
        }),
      ]),
    )
    .min(1)
    .max(12),
});
export const vetScheduleQuery = z.strictObject({
  day: daySchema.optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  status: appointmentStatus.optional(),
  q: z.string().trim().max(120).default(''),
  entry: z.uuid().optional(),
  animalId: z.uuid().optional(),
  ownerId: z.uuid().optional(),
});
export const vetBookingChange = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.enum(['arrive', 'call', 'cancel', 'no_show']),
    version: z.number().int().nonnegative(),
  }),
  z.strictObject({
    action: z.literal('edit'),
    version: z.number().int().nonnegative(),
    details: vetBookingDetails,
  }),
]);
export const vetReceptionTransitions = {
  arrive: { from: ['booked'], to: 'arrived' },
  call: { from: ['arrived', 'called'], to: 'called' },
  cancel: { from: ['booked', 'arrived', 'called'], to: 'cancelled' },
  no_show: { from: ['booked'], to: 'no_show' },
} satisfies Record<string, { from: string[]; to: string }>;
export type VetBookingDetails = z.input<typeof vetBookingDetails>;
export type VetAppointmentStatus = (typeof vetAppointmentStatuses)[number];
export type VetAppointmentRow = z.output<typeof vetBookingDetails> & {
  followUpDay?: string | null;
  id: string;
  number: number;
  status: VetAppointmentStatus;
  version: number;
  animalId: string;
  ownerId: string;
  animal: {
    animalName: string;
    animalNumber: string;
    species: (typeof species)[number];
    customSpecies: string;
  };
  owner: { fullName: string };
  doctor: { name: string } | null;
};
export type VetSchedule = {
  rows: VetAppointmentRow[];
  pages: number;
  totals: { booked: number; waiting: number; inProgress: number; completed: number };
};
