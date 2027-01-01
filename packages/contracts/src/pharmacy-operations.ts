import { z } from 'zod';
import { daySchema } from './clinic';
import { productSchema } from './specialist';
const money = z.number().int().min(0).max(1000000000),
  reason = z.string().trim().min(3).max(500);
export const paymentMethod = z.enum(['cash', 'card', 'transfer']);
export const productUpdate = productSchema.extend({
  imageUrl: z.union([z.literal(''), z.url({ protocol: /^https$/ }).max(2048),
    z.string().max(24000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/)]).nullable().optional(),
  version: z.number().int().min(0),
  active: z.boolean(),
});
export const operationDraftRef = z.strictObject({
  id: z.uuid(),
  version: z.number().int().nonnegative(),
});
// Keep the price/quantity bounds shared by drafts and approval, but only
// drafts can contain uncounted batches. A blank count must never become zero.
export const inventoryCountLimit = 20000;
const countLine = z.strictObject({ batchId: z.uuid(), expected: money, counted: money });
const countFields = z.strictObject({
  requestKey: z.uuid(),
  draft: operationDraftRef.optional(),
  reason,
  full: z.boolean().optional(),
  lines: z.array(countLine).min(1).max(inventoryCountLimit),
});
const uniqueBatches = (v: { lines: { batchId: string }[] }) =>
  new Set(v.lines.map((l) => l.batchId)).size === v.lines.length;
export const inventoryCount = countFields.refine(uniqueBatches, 'Duplicate batch');
export const inventoryCountDraft = countFields
  .extend({
    lines: z
      .array(countLine.extend({ counted: money.nullable() }))
      .min(1)
      .max(inventoryCountLimit),
  })
  .refine(uniqueBatches, 'Duplicate batch');
export const returnSchema = z
  .strictObject({
    requestKey: z.uuid(),
    invoiceId: z.uuid(),
    reason,
    day: daySchema,
    method: paymentMethod,
    refunded: money,
    disposition: z.enum(['restock', 'discard']).default('restock'),
    lines: z
      .array(z.strictObject({ lineId: z.uuid(), quantity: z.number().int().min(1).max(100000) }))
      .min(1)
      .max(100),
  })
  .refine(
    (v) => new Set(v.lines.map((l) => l.lineId)).size === v.lines.length,
    'Duplicate return line',
  );
export const shiftOpen = z.strictObject({ requestKey: z.uuid(), openingCash: money });
export const shiftClose = z.strictObject({ countedCash: money, note: z.string().trim().max(500) });
export const systemExpense = z.strictObject({
  requestKey: z.uuid(),
  description: reason,
  category: z.enum(['rent', 'salary', 'utilities', 'supplies', 'other']),
  amount: money.refine((v) => v > 0),
  dueOn: daySchema,
});
export const expensePayment = z.strictObject({
  requestKey: z.uuid(),
  amount: money.refine((v) => v > 0),
  paidOn: daySchema,
  method: paymentMethod,
});
export const operationsQuery = z
  .strictObject({
    from: daySchema,
    to: daySchema,
    method: z.enum(['all', 'cash', 'card', 'transfer', 'unrecorded']).default('all'),
  })
  .refine(
    (q) => q.from <= q.to && (Date.parse(q.to) - Date.parse(q.from)) / 86400000 < 366,
    'Invalid period',
  );
export type PharmacyOperationsData = {
  lines: {
    id: string;
    invoiceId: string;
    productId: string;
    quantity: number;
    unitLabel: string;
    factor: number;
    unitPrice: number;
    netTotal?: number | null;
    returned: number;
  }[];
  returns: {
    id: string;
    invoiceId: string;
    total: number;
    refunded: number;
    day: string;
    reason: string;
    kind?: string;
    method?: string;
    disposition?: string;
    lines?: { lineId: string; quantity: number }[];
  }[];
  movements: {
    id: string;
    batchId: string;
    productId: string;
    quantity: number;
    balanceAfter: number;
    reason: string;
    createdAt: string;
  }[];
  shifts: {
    id: string;
    userId: string;
    openedAt: string;
    closedAt: string | null;
    openingCash: number;
    expectedCash: number | null;
    countedCash: number | null;
    difference: number | null;
  }[];
  expenses: {
    id: string;
    description: string;
    amount: number;
    dueOn: string;
    payments: { id: string; amount: number; paidOn: string; method: string }[];
  }[];
  summary: {
    netSales: number;
    costOfGoods: number;
    expenses: number;
    profit: number | null;
    unvaluedInvoices: number;
    received: number;
    purchasePaid: number;
    refundOut: number;
    refundIn: number;
    expensesPaid: number;
    netCash: number;
  } | null;
};
export const invoiceNet = (i: { total: number; returnedTotal?: number }) =>
  i.total - (i.returnedTotal || 0);
export const invoicePaid = (i: { receipts: { amount: number }[]; refundedTotal?: number }) =>
  i.receipts.reduce((a, r) => a + r.amount, 0) - (i.refundedTotal || 0);
export const invoiceBalance = (
  i: Parameters<typeof invoiceNet>[0] & Parameters<typeof invoicePaid>[0],
) => invoiceNet(i) - invoicePaid(i);

export const operationDraftSchema = z.strictObject({
  id: z.uuid(),
  version: z.number().int().nonnegative().optional(),
  payload: z.unknown(),
});
export type PharmacyDraft<T> = { id: string; version: number; payload: T; updatedAt: string };
export const pharmacyMovementQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  batchId: z.uuid().optional(),
  productId: z.uuid().optional(),
  search: z.string().trim().min(1).max(160).optional(),
  employee: z.string().trim().min(1).max(100).optional(),
  reference: z.string().trim().min(1).max(100).optional(),
  kind: z
    .enum(['purchase', 'sale', 'sale_return', 'purchase_return', 'count', 'opening'])
    .optional(),
  from: daySchema.optional(),
  to: daySchema.optional(),
});

export function proratedPharmacyReturn(
  line: { unitPrice: number; quantity: number; netTotal?: number | null; returned: number },
  quantity: number,
) {
  if (line.netTotal == null) return line.unitPrice * quantity;
  return (
    Math.floor((line.netTotal * (line.returned + quantity)) / line.quantity) -
    Math.floor((line.netTotal * line.returned) / line.quantity)
  );
}

/** Allocate the invoice discount by net line value using cumulative integer rounding. */
export function distributeInvoiceDiscount(lines: number[], discount: number) {
  const total = lines.reduce((sum, line) => sum + line, 0);
  let cumulative = 0n;
  let allocated = 0n;
  return lines.map((line) => {
    cumulative += BigInt(line);
    const throughLine = total > 0 ? (cumulative * BigInt(discount)) / BigInt(total) : 0n;
    const amount = Number(throughLine - allocated);
    allocated = throughLine;
    return amount;
  });
}

export type PharmacyOverviewInvoice = {
  id: string;
  reference: string;
  contactName: string | null;
  day: string;
  createdAt: string;
  total: number;
  returnedTotal: number;
  refundedTotal: number;
  receipts: { id: string; amount: number; day: string; method: string | null }[];
};
export type PharmacyOverviewData = {
  today: string;
  sales: number | null;
  received: number | null;
  saleCount: number | null;
  receivables: number | null;
  payables: number | null;
  stock: { low: number; upcoming: number; expired: number } | null;
  trend: { day: string; kind: string; value: number }[];
  latestSales: PharmacyOverviewInvoice[];
  latestPurchases: PharmacyOverviewInvoice[];
};
