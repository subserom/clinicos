import { maxAttachmentBase64, validAttachmentBase64 } from './attachments';
import { z } from 'zod';
export const daySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
  });
const text = z.string().trim().max(4000);
const label = z.string().trim().min(2).max(120);
export const moneySchema = z.number().int().min(0).max(1_000_000_000);
const communicationDocumentType = z.enum(['prescription', 'exams', 'treatment_plan', 'receipt']);
export type CommunicationDocumentType = z.infer<typeof communicationDocumentType>;
export const clinicCommunicationDefaults = {
  whatsappEnabled: false,
  followUpReminderEnabled: false,
  followUpReminderDaysBefore: 2,
  followUpReminderLocalTime: '10:00',
};
const communicationPreferences = {
  whatsappEnabled: z.boolean(),
  followUpReminderEnabled: z.boolean(),
  followUpReminderDaysBefore: z.number().int().min(1).max(30),
  followUpReminderLocalTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
};
const clinicCommunicationResponseSchema = z.strictObject({
  ...communicationPreferences,
  documentTypes: z
    .array(communicationDocumentType)
    .max(4)
    .refine((types) => new Set(types).size === types.length),
});
// Keep older callers that update document types only from overwriting WhatsApp preferences.
export const clinicCommunicationSettingsSchema = clinicCommunicationResponseSchema.partial({
  whatsappEnabled: true,
  followUpReminderEnabled: true,
  followUpReminderDaysBefore: true,
  followUpReminderLocalTime: true,
});
export type ClinicCommunicationSettings = z.infer<typeof clinicCommunicationResponseSchema>;
export const patientSchema = z.strictObject({
  name: label,
  phone: z.string().trim().max(40).default(''),
  birthDate: daySchema.nullable().optional(),
  ageValue: z.number().int().min(0).max(1500).nullable().optional(),
  ageUnit: z.enum(['years', 'months']).nullable().optional(),
  maritalStatus: z.enum(['single', 'married']).nullable().optional(),
  occupation: z.enum(['student', 'employee', 'self_employed', 'unemployed']).nullable().optional(),
  registrationNotes: text.optional(),
  sex: z.enum(['male', 'female', 'unspecified']).default('unspecified'),
  address: z.string().trim().max(300).default(''),
});
export const healthSchema = z
  .strictObject({
    allergyStatus: z.enum(['unknown', 'none', 'known']),
    allergies: text,
    chronicConditions: text,
    currentMedications: text,
  })
  .refine((v) => v.allergyStatus !== 'known' || !!v.allergies);
export const clinicSettingsSchema = z
  .strictObject({
    doctorName: z.string().trim().max(120),
    specialty: z.string().trim().max(120),
    address: z.string().trim().max(300),
    phone: z.string().trim().max(40),
    logo: z
      .string()
      .max(18000)
      .refine((v) => !v || /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v)),
    workdays: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .refine((v) => new Set(v).size === v.length),
    opensAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    closesAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    holidays: z.array(daySchema).max(366),
    capacity: z.number().int().min(1).max(500),
    waitingAlertMinutes: z.number().int().min(0).max(1440).optional(),
    debtAlertDays: z.number().int().min(0).max(365).optional(),
    latePriority: z.enum(['number', 'arrival']),
    defaultFee: moneySchema,
    services: z
      .array(z.strictObject({ name: label, price: moneySchema }))
      .max(30)
      .refine((v) => new Set(v.map((s) => s.name)).size === v.length),
    printFooter: z.string().trim().max(300),
    version: z.number().int().min(0),
  })
  .refine((v) => v.closesAt > v.opensAt, { message: 'Reception closing must follow opening' });
export const bookingSchema = z.strictObject({
  patientId: z.uuid(),
  day: daySchema,
  walkIn: z.boolean().default(false),
  followUpId: z.uuid().optional(),
  appointmentTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .default(null),
  visitType: z.enum(['initial', 'follow_up']).default('initial'),
  bookingNote: z.string().trim().max(1000).default(''),
});
const bookingConsultationSchema = z.strictObject({
  fee: moneySchema,
  method: z.enum(['cash', 'card']),
});
export const receptionBookingSchema = z
  .strictObject({
    requestKey: z.uuid(),
    patientId: z.uuid().optional(),
    patient: patientSchema
      .omit({ birthDate: true })
      .extend({ phone: z.string().trim().min(1).max(40) })
      .optional(),
    booking: bookingSchema.omit({ patientId: true }),
    consultation: bookingConsultationSchema.optional(),
  })
  .refine((v) => !!v.patientId !== !!v.patient, {
    message: 'Choose an existing patient or register one',
  });
export const scheduleQuerySchema = z.object({
  entry: z.uuid().optional(),
  day: daySchema.optional(),
  q: z.string().trim().max(120).default(''),
  status: z
    .enum([
      'booked',
      'arrived',
      'called',
      'present',
      'in_progress',
      'completed',
      'cancelled',
      'no_show',
    ])
    .optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  throughPage: z.literal('1').optional(),
});
export const queueCallSchema = z.strictObject({
  previousCalledAt: z.iso.datetime().optional(),
});
export const queueStatusSchema = z.strictObject({
  status: z.enum(['arrived', 'cancelled', 'no_show']),
});
export const startSchema = z.strictObject({
  serviceName: z.string().max(120).optional(),
  formAssignmentId: z.uuid().optional(),
  useDefaultForm: z.literal(true).optional(),
});
export const draftSchema = z.strictObject({
  formAnswers: z.record(z.string(), z.unknown()).optional(),
  version: z.number().int().min(0),
  reason: text,
  examination: text,
  diagnosis: text,
  plan: text,
  prescription: text,
  followUpPeriod: z.string().trim().max(120),
  followUpDay: daySchema.nullable(),
  materials: z
    .array(z.strictObject({ itemId: z.uuid(), quantity: z.number().int().min(1).max(1000000) }))
    .max(30)
    .refine((v) => new Set(v.map((m) => m.itemId)).size === v.length),
});
export const completeSchema = z.strictObject({ version: z.number().int().min(0) });
export const correctionSchema = z.strictObject({ text: z.string().trim().min(2).max(4000) });
export const paymentSchema = z.strictObject({
  requestKey: z.uuid(),
  amount: moneySchema.refine((v) => v > 0),
  receivedOn: daySchema,
  method: z.enum(['cash', 'card', 'transfer']),
});
export const expensePaymentSchema = z.strictObject({
  method: z.enum(['cash', 'card', 'transfer']).nullable().optional(),
  requestKey: z.uuid(),
  amount: moneySchema.refine((v) => v > 0),
  paidOn: daySchema,
});
export const discountSchema = z.strictObject({ amount: moneySchema });
export const expenseSchema = z
  .strictObject({
    requestKey: z.uuid(),
    description: label,
    category: z.enum([
      'rent',
      'electricity',
      'generator',
      'internet',
      'maintenance',
      'supplies',
      'medicine',
      'salary',
      'other',
    ]),
    amount: moneySchema.refine((v) => v > 0),
    dueOn: daySchema,
    employeeId: z.uuid().optional(),
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional(),
  })
  .refine((v) => v.category !== 'salary' || (!!v.employeeId && !!v.month));
export const stockSchema = z
  .strictObject({
    requestKey: z.uuid(),
    name: label,
    quantity: z.number().int().min(1).max(1000000),
    unitCost: moneySchema,
    lowThreshold: z.number().int().min(0).max(1000000),
    expiresOn: daySchema.nullable(),
    paid: moneySchema,
  })
  .refine((v) => v.paid <= v.quantity * v.unitCost && v.quantity * v.unitCost <= 1000000000);
export const attachmentSchema = z.strictObject({
  requestKey: z.uuid().optional(),
  filename: label,
  mime: z.enum(['application/pdf', 'image/png', 'image/jpeg']),
  contentBase64: z.string().min(4).max(maxAttachmentBase64).refine(validAttachmentBase64),
});
export const searchSchema = z.object({
  q: z.string().trim().max(120).default(''),
  day: daySchema.optional(),
  status: z.enum(['draft', 'completed']).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export const bookingPatientSearchSchema = searchSchema.extend({
  phone: z
    .string()
    .regex(/^\d{7,15}$/)
    .optional(),
});

export function bookingPhoneDigits(value: string) {
  return value
    .replace(/[٠-٩۰-۹]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(digit) % 10))
    .replace(/[\s()+.\-]/g, '');
}
