import { z } from 'zod';
export const connectionCode = z.string().regex(/^[a-f0-9]{64}$/);
export const connectionInvite = z.strictObject({
  requestKey: z.uuid(),
  code: connectionCode,
  kind: z.enum(['lab', 'pharmacy']),
  specialty: z.enum(['pathology', 'radiology', 'dental', 'optics']).optional(),
});
export const connectionPreview = z.strictObject({ code: connectionCode });
export const connectionAccept = connectionPreview.extend({
  requestKey: z.uuid(),
  confirmed: z.literal(true),
});
export const transferSend = z
  .strictObject({
    requestKey: z.uuid(),
    connectionId: z.uuid(),
    orderId: z.uuid().optional(),
    prescription: z.boolean().default(false),
    revision: z.number().int().min(0),
    confirmed: z.literal(true),
  })
  .refine((v) => !!v.orderId !== v.prescription, 'Choose one document');
export const transferAction = z.strictObject({
  requestKey: z.uuid(),
  version: z.number().int().min(0),
});
export const transferLabAccept = transferAction.extend({
  serviceVersionId: z.uuid(),
  confirmed: z.literal(true),
});
export const transferPharmacyComplete = transferAction.extend({
  invoiceId: z.uuid(),
  confirmed: z.literal(true),
});
export const transferStates: Record<string, string> = {
  sent: 'مرسل',
  accepted: 'مستلم وقيد العمل',
  completed: 'مكتمل',
  rejected: 'مرفوض',
  cancelled: 'ملغي',
};
export type ConnectionRow = {
  id: string;
  sourceBranchId: string;
  targetBranchId: string;
  kind: string;
  specialty: string;
  active: boolean;
  sourceName: string;
  targetName: string;
};
export type TransferRow = {
  id: string;
  connectionId: string;
  reference: string;
  sourceName: string;
  targetName: string;
  specialty: string;
  kind: string;
  status: string;
  version: number;
  labRequestId: string | null;
  targetContactId: string | null;
  targetInvoiceId: string | null;
  createdAt: string;
  payload?: {
    patient: { name: string; sex: string; ageValue: number | null; ageUnit: string | null };
    doctorName: string;
    order?: { kind: string; title: string; details: string };
    items?: import('./clinical-documents').Medication[];
    legacyText?: string;
  };
};
