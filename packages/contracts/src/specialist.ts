import { z } from 'zod';
import { daySchema, labSpecialties } from './platform';
const name = z.string().trim().min(2).max(160);
const money = z.number().int().min(0).max(1000000000);
export const supplierDetails = {
  notes: z.string().trim().max(500).optional(),
  address: z.string().trim().max(240).optional(),
  representative: z.string().trim().max(160).optional(),
  alternatePhone: z.string().trim().max(40).optional(),
  supplierType: z.string().trim().max(80).optional(),
};
export const contactSchema = z.strictObject({
  ...supplierDetails,
  name,
  phone: z.string().trim().max(40).default(''),
  kind: z.enum(['customer', 'supplier']),
});
export const productSchema = z.strictObject({
  name,
  scientificName: z.string().trim().max(160).default(''),
  strength: z.string().trim().max(60).default(''),
  barcode: z.string().trim().min(1).max(80),
  unit: z.enum(['علبة', 'شريط', 'حبة', 'عبوة']).default('علبة'),
  price: money,
  lowThreshold: z.number().int().min(0).max(1000000).default(5),
  units: z
    .array(
      z.strictObject({
        label: z.enum(['علبة', 'شريط', 'حبة', 'عبوة']),
        factor: z.number().int().min(2).max(1000),
        price: money,
      }),
    )
    .max(3)
    .default([]),
});
export const purchaseSchema = z.strictObject({
  draft: z.strictObject({ id: z.uuid(), version: z.number().int().nonnegative() }).optional(),
  supplierReference: z.string().trim().max(120).optional(),
  receivedOn: daySchema.optional(),
  notes: z.string().trim().max(500).optional(),
  discount: money.optional(),
  contactId: z.uuid(),
  requestKey: z.uuid(),
  paid: money,
  day: daySchema,
  method: z.enum(['cash', 'card', 'transfer']).default('cash'),
  lines: z
    .array(
      z.strictObject({
        productId: z.uuid(),
        version: z.number().int().min(0).optional(),
        batch: name,
        expiresOn: daySchema,
        quantity: z.number().int().min(1).max(100000),
        unitCost: money,
        bonus: z.number().int().min(0).max(100000).optional(),
        discount: money.optional(),
        unit: z.enum(['علبة', 'شريط', 'حبة', 'عبوة']).optional(),
      }),
    )
    .min(1)
    .max(100),
});
export const stockIntakeSchema = z.strictObject({
  requestKey: z.uuid(),
  purchase: purchaseSchema
    .pick({
      day: true,
      paid: true,
      method: true,
      supplierReference: true,
    })
    .extend({
      contactId: z.uuid().optional(),
      newSupplier: contactSchema.omit({ kind: true }).optional(),
      channel: z.enum(['direct', 'distributor']),
      representative: z.string().trim().max(160),
    })
    .refine((purchase) => Boolean(purchase.contactId) !== Boolean(purchase.newSupplier))
    .optional(),
  lines: z
    .array(
      purchaseSchema.shape.lines.element
        .omit({ productId: true, batch: true, unitCost: true })
        .extend({
          productId: z.uuid().optional(),
          product: productSchema
            .extend({
              barcode: z.string().trim().max(80),
              category: z.enum([
                'medicine',
                'cosmetic',
                'supplement',
                'medical_supply',
                'personal_care',
                'other',
              ]),
              form: z.string().trim().max(80),
              size: z.string().trim().max(80),
            })
            .optional(),
          unitCost: money.optional(),
          batch: z.string().trim().max(160).optional(),
        })
        .refine((line) => Boolean(line.productId) !== Boolean(line.product)),
    )
    .min(1)
    .max(100),
});
export const saleSchema = z
  .strictObject({
    contactId: z.uuid().nullable().default(null),
    requestKey: z.uuid(),
    paid: money,
    method: z.enum(['cash', 'card', 'transfer']).default('cash'),
    heldSaleId: z.uuid().optional(),
    heldSaleVersion: z.number().int().nonnegative().optional(),
    discount: money.optional(),
    lines: z
      .array(
        z.strictObject({
          productId: z.uuid(),
          version: z.number().int().min(0).optional(),
          quantity: z.number().int().min(1).max(100000),
          unit: z.enum(['علبة', 'شريط', 'حبة', 'عبوة']).optional(),
        }),
      )
      .min(1)
      .max(100),
  })
  .refine((sale) => (sale.heldSaleId === undefined) === (sale.heldSaleVersion === undefined), {
    message: 'حدّث الفاتورة المعلّقة قبل إتمام البيع.',
  });
export const heldSaleSchema = z.strictObject({
  version: z.number().int().nonnegative().optional(),
  contactId: z.uuid().nullable().default(null),
  lines: z
    .array(
      z.strictObject({
        productId: z.uuid(),
        unit: z.enum(['علبة', 'شريط', 'حبة', 'عبوة']),
        quantity: z.number().int().min(1).max(100000),
      }),
    )
    .min(1)
    .max(100),
});
export const receiptSchema = z.strictObject({
  amount: money.refine((v) => v > 0),
  day: daySchema,
  requestKey: z.uuid(),
  method: z.enum(['cash', 'card', 'transfer']).default('cash'),
});
export const labRequestSchema = z.strictObject({
  reference: name,
  service: name,
  price: money,
  paid: money,
  method: z.enum(['cash', 'card', 'transfer']).optional(),
  serviceVersionId: z.uuid().optional(),
  appointmentId: z.uuid().optional(),
  requestKey: z.uuid(),
});
export const labDetailsSchema = z.strictObject({
  values: z.record(z.string().max(64), z.unknown()).optional(),
  version: z.number().int().min(0),
  status: z.enum(['registered', 'in_progress', 'review', 'approved', 'delivered']),
  details: z
    .record(z.string().max(40), z.string().trim().max(5000))
    .refine((v) => Object.keys(v).length <= 25),
});
export const labFields: Record<(typeof labSpecialties)[number], { key: string; label: string }[]> =
  {
    pathology: [
      { key: 'sample', label: 'رمز العينة' },
      { key: 'tests', label: 'الفحوصات والنتائج والوحدات' },
      { key: 'reference', label: 'المجالات المرجعية حسب إعداد المختبر' },
      { key: 'notes', label: 'ملاحظات العينة' },
    ],
    radiology: [
      { key: 'exam', label: 'نوع الفحص' },
      { key: 'description', label: 'وصف الفحص' },
      { key: 'findings', label: 'النتائج' },
      { key: 'impression', label: 'الانطباع' },
    ],
    dental: [
      { key: 'work', label: 'نوع العمل' },
      { key: 'teeth', label: 'الأسنان أو الوحدات المطلوبة' },
      { key: 'material', label: 'المادة واللون' },
      { key: 'notes', label: 'ملاحظات التصنيع والتجربة' },
    ],
    optics: [
      { key: 'od', label: 'العين اليمنى OD — SPH / CYL / AXIS / ADD' },
      { key: 'os', label: 'العين اليسرى OS — SPH / CYL / AXIS / ADD' },
      { key: 'pd', label: 'PD حسب الوصفة المعتمدة' },
      { key: 'lens', label: 'العدسات والإطار' },
    ],
  };
export const labStates: Record<string, string> = {
  registered: 'مسجّل',
  in_progress: 'قيد الإجراء',
  review: 'بانتظار الاعتماد',
  approved: 'معتمد',
  delivered: 'تم التسليم',
};
export type SpecialistContact = {
  id: string;
  name: string;
  phone: string;
  kind: string;
  notes?: string;
  address?: string;
  representative?: string;
  alternatePhone?: string;
  supplierType?: string;
};
export type SpecialistProduct = {
  imageUrl?: string | null;
  category?: string;
  form?: string;
  size?: string;
  id: string;
  name: string;
  scientificName: string;
  strength: string;
  barcode: string;
  unit: string;
  price: number;
  lowThreshold: number;
  active?: boolean;
  version?: number;
  units?: { label: string; factor: number; price: number }[];
  batches: { id: string; batch: string; expiresOn: string; quantity: number; unitCost?: number }[];
};
export type PharmacyHeldSale = {
  id: string;
  version: number;
  contactId: string | null;
  actorId: string;
  createdAt: string;
  updatedAt: string;
  lines: { productId: string; quantity: number; unit: string; version: number; price: number }[];
};
export type SpecialistInvoice = {
  id: string;
  kind: string;
  reference: string;
  contactId: string | null;
  total: number;
  returnedTotal?: number;
  refundedTotal?: number;
  day: string;
  supplierReference?: string | null;
  receivedOn?: string | null;
  notes?: string | null;
  createdAt?: string;
  lines: {
    name: string;
    quantity: number;
    price: number;
    batch?: string;
    total?: number;
    bonus?: number;
    unit?: string;
    lineDiscount?: number;
    invoiceDiscount?: number;
  }[];
  receipts: { id: string; amount: number; day: string; method?: string | null }[];
};
export type SpecialistRequest = {
  templateSnapshot?: import('./laboratory').LabSnapshot | null;
  resultValues?: Record<string, unknown>;
  id: string;
  reference: string;
  service: string;
  specialty: string;
  status: string;
  version: number;
  details: Record<string, string>;
  createdAt: string;
  approvedAt: string | null;
  invoiceId: string;
};
export const pharmacyDocumentTypes = ['receipt', 'prescription'] as const;
export const pharmacySettingsDefaults = {
  logo: '',
  shareDocuments: [] as (typeof pharmacyDocumentTypes)[number][],
  lowStockAlerts: true,
  expiryAlertDays: 90,
};
export const pharmacyBranchSettingsPatch = z
  .strictObject({
    logo: z
      .string()
      .max(18000)
      .regex(/^(?:data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2})?$/)
      .optional(),
    shareDocuments: z
      .array(z.enum(pharmacyDocumentTypes))
      .max(pharmacyDocumentTypes.length)
      .refine((values) => new Set(values).size === values.length)
      .optional(),
    lowStockAlerts: z.boolean().optional(),
    expiryAlertDays: z.number().int().min(0).max(365).optional(),
  })
  .refine((values) => Object.values(values).some((value) => value !== undefined));
export type PharmacyAlert = {
  key: string;
  kind: 'stock' | 'expiry';
  product: string;
  remaining: number;
  unit: string;
  batch?: string;
  expiresOn?: string;
  read: boolean;
  archived: boolean;
};

export type SpecialistData = {
  actorId?: string;
  departmentQueue?: { id: string; personId: string; number: number; status: string }[];
  incoming?: {
    id: string;
    service: string;
    status: string;
    labRequestId: string | null;
    createdAt: string;
  }[];
  organization: { id: string; name: string; phone: string; governorate: string };
  branch: { id: string; name: string; address?: string };
  pharmacyBranding?: { logo: string; prescriptionTemplateName: string | null };
  permissions: string[];
  owner: boolean;
  specialties: string[];
  contacts: SpecialistContact[];
  products: SpecialistProduct[];
  invoices: SpecialistInvoice[];
  heldSales?: PharmacyHeldSale[];
  requests: SpecialistRequest[];
};
