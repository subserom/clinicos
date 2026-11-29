import { z } from 'zod';

// Explicit historical mappings: never infer a product, unit conversion, or batch from a name.
export const reconciliationMapping = z.strictObject({
  invoiceId: z.uuid(),
  sourceReference: z.string().trim().min(3).max(200),
  reason: z.string().trim().min(3).max(500),
  lines: z
    .array(
      z.strictObject({
        position: z.number().int().min(0).max(99),
        productId: z.uuid(),
        unitLabel: z.string().trim().min(1).max(80),
        factor: z.number().int().min(1).max(100000),
        allocations: z
          .array(
            z.strictObject({
              batchId: z.uuid(),
              quantity: z.number().int().min(1).max(1000000000),
            }),
          )
          .min(1)
          .max(100)
          .refine((v) => new Set(v.map((a) => a.batchId)).size === v.length, 'Duplicate batch'),
      }),
    )
    .min(1)
    .max(100)
    .refine((v) => new Set(v.map((l) => l.position)).size === v.length, 'Duplicate position'),
});
export const reconciliationPost = reconciliationMapping.extend({
  requestKey: z.uuid(),
  previewHash: z.string().regex(/^[a-f0-9]{64}$/),
  confirmed: z.literal(true),
});
export type ReconciliationMapping = z.infer<typeof reconciliationMapping>;
export type ReconciliationPreview = {
  previewHash: string;
  reference: string;
  kind: string;
  total: number;
  cost: number;
  lines: {
    position: number;
    originalName: string;
    productName: string;
    quantity: number;
    unitLabel: string;
    factor: number;
    unitPrice: number;
    cost: number;
    allocations: { batchId: string; batch: string; quantity: number; unitCost: number }[];
  }[];
};
export type ReconciliationRecord = {
  id: string;
  invoiceId: string;
  actorId: string;
  sourceReference: string;
  reason: string;
  previewHash: string;
  createdAt: string;
};
