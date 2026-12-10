import { z } from 'zod';
export const medicationSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().trim().min(1).max(160),
  form: z.string().max(80),
  strength: z.string().max(80),
  dose: z.string().trim().min(1).max(200),
  frequency: z.string().max(120),
  duration: z.string().max(120),
  instructions: z.string().max(500),
});
export const prescriptionItems = z
  .array(medicationSchema)
  .max(30)
  .refine((v) => new Set(v.map((i) => i.id)).size === v.length)
  .refine((v) => new TextEncoder().encode(JSON.stringify(v)).length <= 64000);
export const prescriptionWrite = z.strictObject({
  requestKey: z.uuid(),
  revision: z.number().int().min(0),
  items: prescriptionItems,
});
export const prescriptionCorrection = prescriptionWrite.extend({
  reason: z.string().trim().min(2).max(1000),
});
export const orderKinds = {
  lab: 'تحاليل مختبرية',
  xray: 'أشعة',
  ultrasound: 'سونار',
  ct: 'CT',
  mri: 'MRI',
  other: 'فحوصات أخرى',
} as const;
export const orderStates = {
  draft: 'مسودة',
  requested: 'مطلوب',
  sent: 'مرسل',
  result_received: 'النتيجة وصلت',
  reviewed: 'تمت المراجعة',
  cancelled: 'ملغي',
} as const;
export type OrderState = keyof typeof orderStates;
export const transitions: Record<OrderState, OrderState[]> = {
  draft: ['requested', 'cancelled'],
  requested: ['sent', 'cancelled'],
  sent: ['cancelled'],
  result_received: ['reviewed', 'cancelled'],
  reviewed: [],
  cancelled: [],
};
export const orderCreate = z.strictObject({
  requestKey: z.uuid(),
  kind: z.enum(['lab', 'xray', 'ultrasound', 'ct', 'mri', 'other']),
  title: z.string().trim().min(1).max(200),
  details: z.string().max(4000),
});
export const orderEdit = orderCreate.extend({ revision: z.number().int().min(0) });
export const orderStatus = z
  .strictObject({
    requestKey: z.uuid(),
    revision: z.number().int().min(0),
    status: z.enum(['requested', 'sent', 'reviewed', 'cancelled']),
    comment: z.string().max(4000).default(''),
  })
  .refine((v) => v.status !== 'reviewed' || v.comment.trim().length > 0, 'Review comment required');
export const orderResult = z
  .strictObject({
    requestKey: z.uuid(),
    revision: z.number().int().min(0),
    text: z.string().max(4000),
    measurement: z
      .strictObject({
        value: z.number(),
        unit: z.string().trim().min(1).max(40),
      })
      .optional(),
    attachmentId: z.uuid().nullable(),
    comment: z.string().max(4000),
  })
  .refine(
    (v) => v.text.trim().length > 0 || !!v.attachmentId || !!v.measurement,
    'Result text, measurement or attachment required',
  );
export const manualDispatch = z.strictObject({
  requestKey: z.uuid(),
  revision: z.number().int().min(0),
});
export type Medication = z.infer<typeof medicationSchema>;
export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(stableJson).join(',') + ']';
  if (v && typeof v === 'object')
    return (
      '{' +
      Object.keys(v)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + stableJson((v as Record<string, unknown>)[k]))
        .join(',') +
      '}'
    );
  return JSON.stringify(v);
}
/** Optional third-party transport port; native in-project handoffs use system-connections with scoped pairing and delivery tracking. */
export interface ClinicalIntegrationAdapter {
  dispatch(
    context: {
      organizationId: string;
      branchId: string;
      patientId: string;
      visitId: string;
      actorId: string;
    },
    order: { id: string; kind: keyof typeof orderKinds; title: string },
  ): Promise<{ externalReference: string }>;
}
/** Future pharmacy adapters are opt-in ports, never invoked by saving or printing. */
export interface PrescriptionIntegrationAdapter {
  submit(
    context: {
      organizationId: string;
      branchId: string;
      patientId: string;
      visitId: string;
      actorId: string;
    },
    prescription: { id: string; revision: number; items: readonly Medication[] },
  ): Promise<{ externalReference: string }>;
}
