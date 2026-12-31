import { z } from 'zod';
import { daySchema } from './clinic';

export const pharmacyReportTabs = [
  'sales',
  'profit',
  'stock',
  'purchases',
  'debts',
  'sales-profit',
  'purchases-stock',
] as const;
export const pharmacyReportQuery = z
  .strictObject({
    from: daySchema,
    to: daySchema,
    branch: z.union([z.uuid(), z.literal('all')]),
    tab: z.enum(pharmacyReportTabs),
  })
  .refine(
    ({ from, to }) => from <= to && Date.parse(to) - Date.parse(from) < 366 * 86400000,
    'اختر فترة صحيحة لا تزيد على 366 يومًا.',
  );

export type PharmacyReportQuery = z.infer<typeof pharmacyReportQuery>;
export type PharmacyReportBranch = { id: string; name: string };
export type PharmacyReportColumn = { label: string; format?: 'money' | 'number' | 'date' };
export type PharmacyReportCell = string | number | null;
export type PharmacyReport = {
  query: PharmacyReportQuery;
  branches: PharmacyReportBranch[];
  asOf: string;
  metrics: { label: string; value: number; format: 'money' | 'number' }[];
  notes: string[];
  tables: {
    title: string;
    columns: PharmacyReportColumn[];
    rows: {
      id: string;
      cells: PharmacyReportCell[];
      customer?: { id: string; branchId: string };
      supplier?: { id: string; branchId: string };
    }[];
    totals?: PharmacyReportCell[];
  }[];
};

export type PharmacyDebtStatus = 'open' | 'partial' | 'settled';
export type PharmacyDebt = {
  id: string;
  customerId: string;
  customerName: string;
  branchId: string;
  reference: string;
  day: string;
  total: number;
  paid: number;
  balance: number;
  returnedTotal: number;
  status: PharmacyDebtStatus;
};
export type PharmacyCustomerSummary = {
  id: string;
  name: string;
  phone: string;
  creditTotal: number;
  paid: number;
  balance: number;
};
export type PharmacyAccountMove = {
  id: string;
  type: 'sale' | 'payment' | 'return' | 'refund';
  day: string;
  invoiceId: string;
  reference: string;
  method: string | null;
  amount: number;
  delta: number;
  balance: number;
};
export type PharmacyCustomerAccounts = {
  customers: PharmacyCustomerSummary[];
  debts: PharmacyDebt[];
  balance: number;
  canReceivePayment: boolean;
};
export type PharmacyCustomerStatement = {
  customer: PharmacyCustomerSummary;
  rows: PharmacyAccountMove[];
};
