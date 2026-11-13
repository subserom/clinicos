import { z } from 'zod';
import { daySchema } from './clinic';
export const methods = {
  all: 'كل طرق الدفع',
  cash: 'نقداً',
  card: 'بطاقة',
  transfer: 'تحويل',
  unrecorded: 'طريقة غير مسجلة',
} as const;
export const reportQuery = z
  .strictObject({
    from: daySchema,
    to: daySchema,
    method: z.enum(['all', 'cash', 'card', 'transfer', 'unrecorded']).default('all'),
  })
  .refine((q) => q.from <= q.to, 'Invalid report interval')
  .refine(
    (q) => (Date.parse(q.to) - Date.parse(q.from)) / 86400000 < 366,
    'Report interval exceeds 366 days',
  );
export type ReportFilter = z.infer<typeof reportQuery>;
export const notificationQuery = z.strictObject({
  status: z.enum(['active', 'unread', 'archived', 'all']).default('active'),
  category: z.enum(['all', 'clinical', 'administrative']).default('all'),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export const notificationState = z
  .strictObject({ read: z.boolean().optional(), archived: z.boolean().optional() })
  .refine((q) => q.read !== undefined || q.archived !== undefined);
export type ClinicalReport = {
  filters: ReportFilter;
  timezone: 'Asia/Baghdad';
  currency: 'IQD';
  financial: null | {
    received: number;
    paid: number;
    net: number;
    patientDebt: number;
    clinicDebt: number;
    unrecordedPaid: number;
    rows: CashRow[];
  };
  activity: null | {
    completedVisits: number;
    uniquePatients: number;
    newPatients: number;
    returningPatients: number;
    returnVisits: number;
    averageWaitMinutes: number | null;
    waitingSamples: number;
    missingWaitTimes: number;
    rows: ActivityRow[];
  };
  daily: {
    day: string;
    visits: number | null;
    received: number | null;
    paid: number | null;
    net: number | null;
  }[];
};
export type CashRow = {
  id: string;
  kind: 'receipt' | 'expense_payment';
  day: string;
  method: Exclude<ReportFilter['method'], 'all'>;
  amount: number;
  label: string;
  referenceId: string;
};
export type ActivityRow = {
  id: string;
  patientId: string;
  patientName: string;
  day: string;
  firstVisitDay: string;
  isFirstVisit: boolean;
  waitMinutes: number | null;
};
export type NotificationRow = {
  id: string;
  kind: 'clinical_result' | 'manual_dispatch';
  title: string;
  patientName: string;
  visitId: string;
  orderId: string;
  resultId?: string;
  createdAt: string;
  readAt: string | null;
  archivedAt: string | null;
};
export type NotificationList = {
  rows: NotificationRow[];
  unread: number;
  total: number;
  page: number;
  pages: number;
};
