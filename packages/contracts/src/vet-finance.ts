import { z } from 'zod';
import { daySchema } from './platform';

const requestKey = z.uuid();
const iqd = z.number().int().min(0).max(1_000_000_000);
const positive = iqd.refine((amount) => amount > 0);
const version = z.number().int().nonnegative();
const text = (max = 500) => z.string().trim().max(max).default('');
const name = z.string().trim().min(1).max(160);
const reason = z.string().trim().min(3).max(500);
export const vetFinancialMethods = ['cash', 'card', 'transfer'] as const;
export const vetInvoiceCategories = [
  'consultation',
  'review',
  'prevention',
  'exams',
  'imaging',
  'drugs',
  'products',
  'surgery',
  'anesthesia',
  'admission',
  'supplies',
  'field',
  'transport',
  'other',
] as const;
export const vetExpenseCategories = [
  'salary',
  'rent',
  'electricity',
  'generator',
  'telecom',
  'water',
  'food',
  'cages',
  'cleaning',
  'disinfection',
  'maintenance',
  'transport',
  'marketing',
  'other',
] as const;
export const vetInvoiceStatuses = ['draft', 'issued', 'cancelled'] as const;
export const vetInvoiceSources = [
  'appointment',
  'surgery',
  'admission',
  'farm_visit',
  'farm_transport',
  'vaccine',
  'exam',
  'stock',
] as const;
const invoiceLine = z.strictObject({
  animalId: z.uuid().optional(),
  label: name,
  category: z.enum(vetInvoiceCategories),
  quantity: z
    .string()
    .regex(/^\d{1,6}(\.\d{1,4})?$/)
    .refine((amount) => Number(amount) > 0),
  unitPriceIqd: iqd,
  discountIqd: iqd.default(0),
  notes: text(),
  source: z.strictObject({ kind: z.enum(vetInvoiceSources), id: z.uuid() }).optional(),
});
export const vetInvoiceInput = z.strictObject({
  requestKey,
  ownerId: z.uuid(),
  farmId: z.uuid().optional(),
  day: daySchema,
  notes: text(1000),
  discountIqd: iqd.default(0),
  lines: z.array(invoiceLine).min(1).max(60),
});
export const vetInvoiceChange = z.discriminatedUnion('action', [
  z.strictObject({ requestKey, version, action: z.literal('issue') }),
  z.strictObject({ requestKey, version, action: z.literal('cancel'), reason }),
  z.strictObject({
    requestKey,
    version,
    action: z.literal('pay'),
    method: z.enum(vetFinancialMethods),
    amountIqd: positive,
    notes: text(),
  }),
  z.strictObject({
    requestKey,
    version,
    action: z.literal('refund'),
    method: z.enum(vetFinancialMethods),
    amountIqd: positive,
    notes: reason,
  }),
]);
export const vetExpenseInput = z.strictObject({
  requestKey,
  title: name,
  category: z.enum(vetExpenseCategories),
  method: z.enum(vetFinancialMethods),
  amountIqd: positive,
  notes: text(),
});
export const vetShiftOpen = z.strictObject({ requestKey, openingIqd: iqd });
export const vetShiftClose = z.strictObject({ requestKey, version, actualCashIqd: iqd });
export const vetShiftCorrection = vetShiftClose.extend({ reason });
export type VetInvoiceInput = z.input<typeof vetInvoiceInput>;
