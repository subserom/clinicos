import { z } from 'zod';
import { usernameSchema, passwordSchema, permissions } from './index';
import { addDays, baghdadDay } from '../../config/src/clinic-time';
import { vetProvisionSchema, vetSystem } from './vet';
export const systems = ['ClinicOS', 'ClinicOS+', 'PharmaOS', 'LabOS', vetSystem] as const;
export type System = (typeof systems)[number];
export const labSpecialties = ['pathology', 'radiology', 'dental', 'optics'] as const;
export const labLabels = {
  pathology: 'التحاليل المرضية',
  radiology: 'الأشعة والسونار',
  dental: 'صناعة الأسنان',
  optics: 'البصريات',
};
export const systemSchema = z.enum(systems);
export const daySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      !Number.isNaN(Date.parse(v)) && new Date(v + 'T12:00:00Z').toISOString().slice(0, 10) === v,
  );
const text = z.string().trim().min(2).max(120);
const money = z.number().int().min(0).max(2000000000);
export const periodSchema = z
  .strictObject({
    planName: text,
    kind: z.enum(['free', 'weekly', 'monthly', 'yearly', 'custom']),
    trial: z.boolean().default(false),
    startsOn: daySchema,
    endsOn: daySchema.nullable().optional(),
    days: z.number().int().min(1).max(3660).optional(),
    price: money,
    paid: money.default(0),
    receivedOn: daySchema.optional(),
    method: text.default('نقداً'),
    requestKey: z.uuid(),
  })
  .superRefine((v, c) => {
    if (v.kind === 'free' && (v.price !== 0 || v.paid !== 0))
      c.addIssue({ code: 'custom', message: 'Free periods must have zero price', path: ['price'] });
    if (v.paid > v.price)
      c.addIssue({ code: 'custom', message: 'Payment exceeds price', path: ['paid'] });
    if (v.kind === 'custom' && !v.days)
      c.addIssue({ code: 'custom', message: 'Days required', path: ['days'] });
    if (v.endsOn && v.endsOn < v.startsOn)
      c.addIssue({ code: 'custom', message: 'End before start', path: ['endsOn'] });
  });
export function periodEnd(v: z.infer<typeof periodSchema>) {
  if (v.kind === 'free') return v.endsOn || null;
  if (v.kind === 'weekly') return addDays(v.startsOn, 6);
  if (v.kind === 'custom') return addDays(v.startsOn, v.days! - 1);
  const d = new Date(v.startsOn + 'T12:00:00Z');
  const day = d.getUTCDate();
  d.setUTCDate(1);
  if (v.kind === 'monthly') d.setUTCMonth(d.getUTCMonth() + 1);
  else d.setUTCFullYear(d.getUTCFullYear() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return addDays(d.toISOString().slice(0, 10), -1);
}
export function suggestedStart(
  periods: { endsOn: string | null; startsOn: string }[],
  today = baghdadDay(),
) {
  const open = periods.find((p) => !p.endsOn);
  if (open) return open.startsOn >= today ? addDays(open.startsOn, 1) : today;
  const future = periods
    .filter((p) => p.endsOn && p.endsOn >= today)
    .map((p) => p.endsOn!)
    .sort();
  return future.length ? addDays(future.at(-1)!, 1) : today;
}
export function subscriptionState(
  periods: { startsOn: string; endsOn: string | null; trial: boolean }[],
  today = baghdadDay(),
) {
  const current = periods.find((p) => p.startsOn <= today && (!p.endsOn || p.endsOn >= today));
  return current
    ? current.trial
      ? 'trial'
      : 'active'
    : periods.some((p) => p.startsOn > today)
      ? 'scheduled'
      : periods.length
        ? 'expired'
        : 'none';
}
export const entitySchema = z
  .strictObject({
    system: systemSchema,
    name: text,
    governorate: z.string().trim().max(100),
    phone: z.string().trim().max(40),
    accountName: text,
    specialty: z.string().trim().max(120).optional(),
    username: usernameSchema,
    password: passwordSchema.optional(),
    labSpecialties: z.array(z.enum(labSpecialties)).max(4).default([]),
    vet: vetProvisionSchema.optional(),
    period: periodSchema,
  })
  .superRefine((v, c) => {
    if (v.system === 'LabOS' && !v.labSpecialties.length)
      c.addIssue({ code: 'custom', message: 'Lab specialties required', path: ['labSpecialties'] });
    if (v.specialty && v.system !== 'ClinicOS')
      c.addIssue({ code: 'custom', message: 'Clinic specialty only', path: ['specialty'] });
    if (v.system !== 'LabOS' && v.labSpecialties.length)
      c.addIssue({ code: 'custom', message: 'Lab only', path: ['labSpecialties'] });
    if ((v.system === vetSystem) !== Boolean(v.vet))
      c.addIssue({
        code: 'custom',
        message: 'Veterinary clinic details are required for VetOS only',
        path: ['vet'],
      });
    if (v.system === vetSystem && (v.governorate.length < 2 || v.phone.length < 3))
      c.addIssue({
        code: 'custom',
        message: 'Governorate and phone are required for VetOS',
        path: ['vet'],
      });
  });
export const accountSchema = z.strictObject({
  organizationId: z.uuid(),
  name: text,
  username: usernameSchema,
  password: passwordSchema.optional(),
  permissions: z.array(z.enum(permissions)).min(1),
  labScopes: z.array(z.enum(labSpecialties)).default([]),
});
export const accountUpdateSchema = z.strictObject({
  name: text.optional(),
  active: z.boolean().optional(),
  permissions: z.array(z.enum(permissions)).min(1).optional(),
  labScopes: z.array(z.enum(labSpecialties)).optional(),
});
export const entityUpdateSchema = z.strictObject({
  name: text.optional(),
  phone: z.string().trim().max(40).optional(),
  governorate: z.string().trim().max(100).optional(),
  accessEnabled: z.boolean().optional(),
  labSpecialties: z.array(z.enum(labSpecialties)).min(1).max(4).optional(),
  specialty: z.string().trim().max(120).optional(),
});
export const receiptSchema = z
  .strictObject({
    periodId: z.uuid(),
    amount: money.refine((v) => v > 0),
    receivedOn: daySchema,
    method: text,
    requestKey: z.uuid(),
  })
  .refine((v) => v.receivedOn <= baghdadDay(), {
    message: 'Future receipt date',
    path: ['receivedOn'],
  });
export const platformConfigSchema = z.strictObject({
  name: text,
  phone: z.string().max(40),
  trialDays: z.number().int().min(1).max(365),
  expiryWarningDays: z.number().int().min(1).max(90),
  methods: z.array(text).min(1).max(20),
  plans: z
    .array(
      z.strictObject({
        name: text,
        system: systemSchema,
        weekly: money,
        monthly: money,
        yearly: money,
        custom: money,
      }),
    )
    .min(1)
    .max(40),
  version: z.number().int().min(0),
});
export const defaultConfig = {
  name: 'ClinicOS',
  phone: '',
  trialDays: 7,
  expiryWarningDays: 7,
  methods: ['نقداً', 'تحويل مصرفي'],
  plans: systems.map((system) => ({
    name: 'الأساسية',
    system,
    weekly: 0,
    monthly: 0,
    yearly: 0,
    custom: 0,
  })),
  version: 0,
};
