import { z } from 'zod';
import { daySchema } from './platform';
import { species } from './vet-animals';

const required = z.string().trim().min(1).max(500);
const text = (max = 250) => z.string().trim().max(max).default('');
const requestKey = z.uuid();
const farmId = z.uuid();
const herdId = z.uuid();
const count = z.number().int().min(0).max(1_000_000);
const positive = count.refine((value) => value > 0);
const quantity = z
  .string()
  .regex(/^\d{1,8}(\.\d{1,6})?$/)
  .refine((value) => Number(value) > 0);
const iqd = z.number().int().min(0).max(1_000_000_000);
export const farmClinicTypes = ['livestock', 'equine', 'avian', 'general'] as const;
export const vetFarmInput = z.strictObject({
  requestKey,
  ownerId: z.uuid(),
  number: required,
  name: required,
  manager: required,
  phone: text(40),
  address: required,
  coordinates: text(100),
  specialization: text(),
  active: z.boolean().default(true),
});
export const vetHerdInput = z.strictObject({
  requestKey,
  farmId,
  code: required,
  name: required,
  species: z.enum(species),
  breed: text(),
  ageGroup: text(),
  purpose: text(),
  pen: required,
  mode: z.enum(['individual', 'counted']),
});
export const vetFarmMotion = z
  .strictObject({
    requestKey,
    farmId,
    herdId,
    day: daySchema,
    version: z.number().int().nonnegative(),
    action: z.enum(['add', 'purchase', 'sale', 'birth', 'death', 'transfer', 'isolate', 'return']),
    count: positive,
    animals: z.array(z.uuid()).max(100).default([]),
    targetHerdId: z.uuid().optional(),
    party: text(),
    reason: required,
  })
  .refine((value) => (value.action === 'transfer') === !!value.targetHerdId);
const common = {
  requestKey,
  farmId,
  herdId: z.uuid().optional(),
  day: daySchema,
  notes: text(2000),
};
export const vetFarmEventInput = z.discriminatedUnion('action', [
  z.strictObject({
    ...common,
    action: z.literal('visit'),
    location: required,
    reason: required,
    examined: count,
    procedures: required,
    feeIqd: iqd,
    transportIqd: iqd,
    followUp: daySchema.optional(),
  }),
  z.strictObject({
    ...common,
    action: z.literal('production'),
    metric: z.enum(['milk', 'eggs', 'weight', 'feed', 'births', 'mortality']),
    value: quantity,
    unit: required,
  }),
  z
    .strictObject({
      ...common,
      action: z.literal('group_care'),
      herdId,
      targeted: positive,
      treated: positive,
      excluded: count,
      product: required,
      lot: text(),
      quantity,
      unit: required,
      stockItemId: z.uuid().optional(),
      withdrawalUntil: daySchema.optional(),
      enrolled: z.array(z.uuid()).max(100).default([]),
    })
    .refine((data) => data.treated + data.excluded <= data.targeted),
  z.strictObject({
    ...common,
    action: z.literal('isolation_review'),
    herdId,
    result: required,
    closed: z.boolean(),
    reviewOn: daySchema.optional(),
  }),
]);
export const vetReproductionCreate = z
  .strictObject({
    requestKey,
    animalId: z.uuid(),
    sireId: z.uuid().optional(),
    day: daySchema,
    reference: required,
    event: z.enum(['estrus', 'mating', 'insemination', 'pregnancy']),
    method: text(),
    notes: text(2000),
    expectedFrom: daySchema.optional(),
    expectedTo: daySchema.optional(),
  })
  .refine(
    (data) =>
      !data.expectedFrom ||
      (!!data.expectedTo && data.expectedTo >= data.expectedFrom && data.expectedFrom >= data.day),
  )
  .refine((data) => !!data.expectedFrom === !!data.expectedTo);
const reproductionBase = {
  requestKey,
  version: z.number().int().nonnegative(),
  day: daySchema,
  notes: text(2000),
};
export const vetReproductionUpdate = z.discriminatedUnion('action', [
  z.strictObject({
    ...reproductionBase,
    action: z.literal('pregnancy_exam'),
    result: z.enum(['positive', 'negative', 'uncertain']),
    estimatedAge: text(),
    fetuses: count.optional(),
    ultrasound: text(1000),
    measurements: text(1000),
    followUp: daySchema.optional(),
  }),
  z
    .strictObject({
      ...reproductionBase,
      action: z.literal('estimate'),
      expectedFrom: daySchema,
      expectedTo: daySchema,
      reference: required,
      reason: required,
    })
    .refine((data) => data.expectedTo >= data.expectedFrom && data.expectedFrom >= data.day),
  z
    .strictObject({
      ...reproductionBase,
      action: z.literal('birth'),
      method: required,
      live: count,
      dead: count,
      sexes: text(),
      weights: text(),
      complications: text(1000),
      motherStatus: required,
      herdId: z.uuid().optional(),
      offspringIds: z.array(z.uuid()).max(100).default([]),
      createOffspring: z.boolean().default(false),
    })
    .refine((data) => data.live + data.dead > 0 && data.offspringIds.length <= data.live),
]);
