import { z } from 'zod';
import { daySchema } from './platform';

const required = z.string().trim().min(1).max(160);
const text = (max = 160) => z.string().trim().max(max).default('');
const magnitude = z.string().regex(/^\d{1,9}(\.\d{1,6})?$/);
const positive = magnitude.refine((value) => Number(value) > 0);
export const vetStockCategories = [
  'medication',
  'vaccine',
  'supplement',
  'consumable',
  'food',
  'surgery',
  'prevention',
  'other',
] as const;
const requestKey = z.uuid();
const iqd = z.number().int().min(0).max(1_000_000_000);
export const vetStockItemInput = z.strictObject({
  requestKey,
  sku: required,
  barcode: text().transform((value) => value || null),
  name: required,
  category: z.enum(vetStockCategories),
  unit: required,
  supplier: text(),
  manufacturer: text(),
  storage: text(),
  refrigerated: z.boolean().default(false),
  reorderLevel: magnitude.default('0'),
  saleIqd: iqd.default(0),
});
const itemId = z.uuid();
const reason = z.string().trim().min(3).max(500);
export const vetStockCommand = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('receive'),
    requestKey,
    itemId,
    quantity: positive,
    lot: required,
    location: text(),
    manufactureDay: daySchema.optional(),
    expiry: daySchema.optional(),
    unitCostIqd: iqd,
  }),
  z.strictObject({
    action: z.enum(['adjust', 'waste', 'expired']),
    requestKey,
    itemId,
    lotId: z.uuid(),
    quantity: magnitude,
    reason,
  }),
  z.strictObject({
    action: z.literal('dispense'),
    requestKey,
    itemId,
    quantity: positive,
    reason,
    prescription: z
      .strictObject({ revisionId: z.uuid(), line: z.number().int().min(0).max(39) })
      .optional(),
  }),
  z.strictObject({ action: z.literal('return'), requestKey, itemId, movementId: z.uuid(), reason }),
]);
type StockItem = z.output<typeof vetStockItemInput>;
export type VetStockProduct = Omit<StockItem, 'requestKey'> & {
  id: string;
  available: string;
  lots: {
    id: string;
    lot: string;
    expiry: string | null;
    onHand: string;
    location: string;
    manufactureDay: string | null;
  }[];
};
