import { z } from 'zod';
import { addDays } from '../../config/src/clinic-time';
import { daySchema } from './platform';
import { species } from './vet-animals';

export const vetPreventiveKinds = ['vaccine', 'deworming', 'fleas', 'ticks', 'other'] as const;
export const vetPreventionStates = [
  'scheduled',
  'due',
  'overdue',
  'administered',
  'external',
  'postponed',
  'cancelled',
] as const;
const text = (max: number) => z.string().trim().max(max).default('');
const itemName = z.string().trim().min(1).max(160);
const amount = z
  .string()
  .trim()
  .regex(/^\d{1,7}(\.\d{1,6})?$/)
  .refine((value) => Number(value) > 0);
export const vetPreventionRecord = z
  .strictObject({
    requestKey: z.uuid(),
    animalId: z.uuid(),
    visitId: z.uuid().optional(),
    stockItemId: z.uuid().optional(),
    supersedesId: z.uuid().optional(),
    kind: z.enum(vetPreventiveKinds),
    source: z.enum(['scheduled', 'administered', 'external']),
    day: daySchema,
    nextDay: daySchema.optional(),
    product: itemName,
    targets: text(350),
    manufacturer: text(160),
    lot: text(100),
    expiresOn: daySchema.optional(),
    amount: amount.optional(),
    unit: text(30),
    route: text(100),
    site: text(120),
    doseNumber: z.number().int().min(1).max(100).optional(),
    adverseEffects: text(1000),
    notes: text(2000),
  })
  .superRefine((value, ctx) => {
    if (value.nextDay && value.nextDay <= value.day)
      ctx.addIssue({
        code: 'custom',
        path: ['nextDay'],
        message: 'Next dose must be after this event',
      });
    if (!!value.amount !== !!value.unit)
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'Amount and unit must be entered together',
      });
    if (
      value.source === 'administered' &&
      (!value.amount || !value.route || (value.expiresOn && value.expiresOn < value.day))
    )
      ctx.addIssue({
        code: 'custom',
        path: ['source'],
        message: 'Administration requires quantity, route and valid expiry',
      });
    if (value.stockItemId && (value.source !== 'administered' || !value.lot))
      ctx.addIssue({
        code: 'custom',
        path: ['stockItemId'],
        message: 'Clinic stock requires confirmed administration and a lot',
      });
    if (value.supersedesId && value.source === 'external')
      ctx.addIssue({
        code: 'custom',
        path: ['supersedesId'],
        message: 'External records cannot complete an appointment',
      });
  });
export const vetPreventionChange = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('cancel'),
    version: z.number().int().nonnegative(),
    reason: z.string().trim().min(3).max(300),
    requestKey: z.uuid(),
  }),
  z.strictObject({
    action: z.literal('postpone'),
    version: z.number().int().nonnegative(),
    reason: z.string().trim().min(3).max(300),
    day: daySchema,
    requestKey: z.uuid(),
  }),
]);
export const vetPreventionQuery = z.strictObject({
  animalId: z.uuid().optional(),
  upcoming: z.literal('1').optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  kind: z.enum(vetPreventiveKinds).optional(),
  state: z.enum(vetPreventionStates).optional(),
});
export const vetPreventionProgram = z.strictObject({
  requestKey: z.uuid(),
  name: itemName,
  species: z.enum(species),
  kind: z.enum(vetPreventiveKinds),
  product: text(160),
  ageAndHistory: text(500),
  risksAndRegion: text(500),
  source: z.string().trim().min(4).max(500),
  productInstructions: text(500),
  iraqiAuthority: text(500),
  reviewedOn: daySchema,
  approved: z.boolean(),
});
export const vetReminderOffsets = [-7, -2, -1, 0, 1] as const;

export function vetPreventionState(
  source: 'scheduled' | 'administered' | 'external',
  day: string,
  today: string,
  voided?: 'cancelled' | 'postponed' | 'fulfilled' | null,
) {
  if (voided === 'fulfilled') return 'administered';
  if (voided) return voided;
  if (source !== 'scheduled') return source;
  return day < today ? 'overdue' : day === today ? 'due' : 'scheduled';
}

export function vetReminderDays(day: string, today: string) {
  return vetReminderOffsets
    .map((offset) => ({ offset, day: addDays(day, offset) }))
    .filter((reminder) => reminder.day >= today);
}

export type VetPreventionEvent = Omit<z.output<typeof vetPreventionRecord>, 'requestKey'> & {
  id: string;
  state: (typeof vetPreventionStates)[number];
  version: number;
  ownerId: string;
  animal: { animalName: string; animalNumber: string };
  owner: { fullName: string };
  doctor: { name: string };
};
