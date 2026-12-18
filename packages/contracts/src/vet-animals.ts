import { z } from 'zod';
import { baghdadDay } from '../../config/src/clinic-time';
import { daySchema } from './platform';

export const species = [
  'dog',
  'cat',
  'bird',
  'horse',
  'cattle',
  'sheep',
  'goat',
  'camel',
  'buffalo',
  'poultry',
  'rabbit',
  'reptile',
  'rodent',
  'fish',
  'donkey',
  'exotic',
  'other',
] as const;
const catalog: Partial<Record<(typeof species)[number], string[]>> = {
  dog: [
    'german_shepherd',
    'belgian_malinois',
    'husky',
    'golden_retriever',
    'labrador_retriever',
    'rottweiler',
    'doberman',
    'pomeranian',
    'poodle',
    'chihuahua',
    'bulldog',
    'local',
  ],
  cat: [
    'persian',
    'scottish_fold',
    'british_shorthair',
    'siamese',
    'maine_coon',
    'himalayan',
    'bengal',
    'ragdoll',
    'domestic_shorthair',
    'local',
  ],
  bird: [
    'african_grey',
    'budgerigar',
    'canary',
    'cockatiel',
    'lovebird',
    'pigeon',
    'parrot',
    'falcon',
  ],
  horse: ['arabian', 'thoroughbred', 'arabian_cross', 'quarter_horse'],
  cattle: ['holstein', 'friesian', 'jersey', 'simmental', 'local'],
  sheep: ['awassi', 'arabi', 'karadi', 'local'],
};
export const breedsFor = (kind: (typeof species)[number]) => [
  'unknown',
  ...(catalog[kind] || []),
  'mixed',
  'custom',
];
export const digits = (s: string) => s.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15));
const strippedPhone = (s: string) => digits(s).replace(/[\s()-]/g, '');
export function normalizeVetPhone(s: string) {
  return strippedPhone(s).replace(/^(?:\+964|00964)(?=7)/, '0');
}
const str = (max = 200) => z.string().trim().max(max).default('');
const phone = z
  .string()
  .trim()
  .max(45)
  .transform(normalizeVetPhone)
  .pipe(z.string().regex(/^07\d{9}$/));
const optionalPhone = z.union([z.literal(''), phone]).default('');
const past = daySchema.refine((day) => day <= baghdadDay());
const version = z.number().int().nonnegative();
export const vetOwnerInput = z.strictObject({
  fullName: z.string().trim().min(2).max(160),
  phone,
  alternatePhone: optionalPhone,
  whatsappNumber: optionalPhone,
  governorate: str(),
  city: str(),
  address: str(300),
  notes: str(4000),
  preferredContactMethod: z.enum(['phone', 'whatsapp', 'sms']).default('phone'),
  confirmDuplicate: z.boolean().default(false),
});
export const vetAnimalInput = z
  .strictObject({
    animalName: str(160),
    species: z.enum(species),
    customSpecies: str(120),
    breed: str(100),
    customBreed: str(120),
    sex: z.enum(['male', 'female', 'unknown']).default('unknown'),
    dateOfBirth: past.nullable().default(null),
    estimatedAge: z.number().int().min(0).max(50000).nullable().default(null),
    estimatedAgeUnit: z.enum(['days', 'weeks', 'months', 'years']).nullable().default(null),
    ageReferenceDate: past.nullable().default(null),
    color: str(120),
    distinguishingMarks: str(1000),
    microchipNumber: str(80).transform((v) => digits(v).replace(/\s/g, '').toUpperCase() || null),
    tagNumber: str(80).transform(digits),
    passportNumber: str(80).transform(digits),
  })
  .superRefine((v, c) => {
    for (const [invalid, key] of [
      [v.species === 'other' && !v.customSpecies, 'customSpecies'],
      [v.breed && !breedsFor(v.species).includes(v.breed), 'breed'],
      [v.breed === 'custom' && !v.customBreed, 'customBreed'],
      [
        v.estimatedAge !== null &&
          (!v.estimatedAgeUnit || !v.ageReferenceDate || Boolean(v.dateOfBirth)),
        'estimatedAge',
      ],
      [
        v.estimatedAge === null && Boolean(v.estimatedAgeUnit || v.ageReferenceDate),
        'estimatedAge',
      ],
    ] as const)
      if (invalid) c.addIssue({ code: 'custom', path: [key], message: 'Invalid value' });
  })
  .transform((v) => ({
    ...v,
    breed: v.breed || 'unknown',
    customBreed: v.breed === 'custom' ? v.customBreed : '',
    customSpecies: v.species === 'other' ? v.customSpecies : '',
  }));
export const vetCreate = z.strictObject({
  requestKey: z.uuid(),
  owner: z.union([z.uuid(), vetOwnerInput]),
  animal: vetAnimalInput,
});
export const vetTransfer = z.strictObject({
  version,
  owner: z.union([z.uuid(), vetOwnerInput]),
  transferDate: past,
  reason: str(500),
  notes: str(3000),
});
export const vetAnimalStatus = z.enum(['active', 'missing', 'deceased', 'archived']);
export const vetStatusInput = z
  .strictObject({
    version,
    status: vetAnimalStatus,
    deathDate: past.nullable().default(null),
    deathCause: str(500),
    deathNotes: str(3000),
  })
  .refine((v) => v.status !== 'deceased' || v.deathDate);
export const vetMedical = z.strictObject({
  sterilization: z.enum(['yes', 'no', 'unknown']).default('unknown'),
  reproductiveStatus: z
    .enum(['pregnant', 'lactating', 'estrus', 'notPregnant', 'unknown'])
    .default('unknown'),
  allergies: str(4000),
  chronicConditions: str(4000),
  medications: str(4000),
  previousSurgeries: str(4000),
  medicalNotes: str(4000),
  alerts: str(4000),
});
export const reproductiveSpecies = [
  'dog',
  'cat',
  'horse',
  'cattle',
  'sheep',
  'goat',
  'camel',
  'buffalo',
  'rabbit',
  'rodent',
  'donkey',
];
export const vetWeight = z.strictObject({
  weight: z
    .string()
    .regex(/^\d{1,8}(\.\d{1,6})?$/)
    .refine((v) => Number(v) > 0),
  unit: z.enum(['g', 'kg']),
  measurementDate: past,
  notes: str(2000),
  correctionOfId: z.uuid().optional(),
});
export const vetAttachmentKinds = [
  'photo',
  'passport',
  'vaccination',
  'medical',
  'test',
  'ownership',
  'other',
] as const;
export function animalAge(
  animal: {
    dateOfBirth?: string | null;
    estimatedAge?: number | null;
    estimatedAgeUnit?: string | null;
    ageReferenceDate?: string | null;
  },
  today = baghdadDay(),
) {
  const start = animal.dateOfBirth || animal.ageReferenceDate;
  if (!start) return [];
  const date = (v: string) => new Date(v + 'T12:00:00Z');
  const from = date(start),
    to = date(today);
  const days = Math.max(0, Math.floor((+to - +from) / 86400000));
  let months = Math.max(
    0,
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
      to.getUTCMonth() -
      from.getUTCMonth() -
      (to.getUTCDate() < from.getUTCDate() ? 1 : 0),
  );
  if (animal.estimatedAge != null) {
    if (animal.estimatedAgeUnit === 'days')
      return [{ value: animal.estimatedAge + days, unit: 'days' }];
    if (animal.estimatedAgeUnit === 'weeks')
      return [{ value: animal.estimatedAge + Math.floor(days / 7), unit: 'weeks' }];
    months += animal.estimatedAge * (animal.estimatedAgeUnit === 'years' ? 12 : 1);
  } else if (days < 90) {
    return days >= 28
      ? [{ value: Math.floor(days / 7), unit: 'weeks' }]
      : [{ value: days, unit: 'days' }];
  }
  if (months >= 12)
    return [
      { value: Math.floor(months / 12), unit: 'years' },
      ...(months % 12 ? [{ value: months % 12, unit: 'months' }] : []),
    ];
  if (months) return [{ value: months, unit: 'months' }];
  return [{ value: days, unit: 'days' }];
}
export function weightDelta(grams: number, previous: number) {
  return {
    grams: grams - previous,
    percent: previous > 0 ? ((grams - previous) / previous) * 100 : null,
  };
}
