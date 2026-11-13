import type { Prisma } from '@prisma/client';
import type {
  ReportFilter,
  ClinicalReport,
  ActivityRow,
  CashRow,
} from '../../../packages/contracts/src/clinic-reports';
import { baghdadDay, dayStart, addDays } from '../../../packages/config/src/clinic-time';
type Tx = Prisma.TransactionClient;
export type ReportScope = { org: string; branch: string; permissions: readonly string[] };
export const canReadRestricted = (s: ReportScope) =>
  s.permissions.includes('clinical.manage') && s.permissions.includes('clinical.mental.read');
export function visibleVisits(s: ReportScope): Prisma.VisitWhereInput {
  return {
    organizationId: s.org,
    branchId: s.branch,
    ...(canReadRestricted(s) ? {} : { mentalHealth: false }),
  };
}
export function receiptFilter(s: ReportScope, q: ReportFilter): Prisma.ClinicPaymentWhereInput {
  return {
    organizationId: s.org,
    branchId: s.branch,
    receivedOn: { gte: q.from, lte: q.to },
    visit: visibleVisits(s),
    ...(q.method === 'all'
      ? {}
      : q.method === 'unrecorded'
        ? { id: { in: [] } }
        : { method: q.method }),
  };
}
export function paidFilter(s: ReportScope, q: ReportFilter): Prisma.ExpensePaymentWhereInput {
  return {
    organizationId: s.org,
    branchId: s.branch,
    paidOn: { gte: q.from, lte: q.to },
    ...(q.method === 'all' ? {} : { method: q.method === 'unrecorded' ? null : q.method }),
  };
}
export async function financialSummary(tx: Tx, s: ReportScope, q: ReportFilter) {
  const v = { ...visibleVisits(s), completedAt: { not: null } };
  const [received, paid, fee, allReceipts, expense, allPaid, unknown] = await Promise.all([
    tx.clinicPayment.aggregate({ where: receiptFilter(s, q), _sum: { amount: true } }),
    tx.expensePayment.aggregate({ where: paidFilter(s, q), _sum: { amount: true } }),
    tx.visit.aggregate({ where: v, _sum: { fee: true, discount: true } }),
    tx.clinicPayment.aggregate({
      where: { organizationId: s.org, branchId: s.branch, visit: v },
      _sum: { amount: true },
    }),
    tx.clinicExpense.aggregate({
      where: { organizationId: s.org, branchId: s.branch },
      _sum: { amount: true },
    }),
    tx.expensePayment.aggregate({
      where: { organizationId: s.org, branchId: s.branch },
      _sum: { amount: true },
    }),
    tx.expensePayment.aggregate({
      where: paidFilter(s, { ...q, method: 'unrecorded' }),
      _sum: { amount: true },
    }),
  ]);
  const r = received._sum.amount || 0,
    p = paid._sum.amount || 0;
  return {
    received: r,
    paid: p,
    net: r - p,
    patientDebt: (fee._sum.fee || 0) - (fee._sum.discount || 0) - (allReceipts._sum.amount || 0),
    clinicDebt: (expense._sum.amount || 0) - (allPaid._sum.amount || 0),
    unrecordedPaid: unknown._sum.amount || 0,
  };
}
export async function cashRows(tx: Tx, s: ReportScope, q: ReportFilter): Promise<CashRow[]> {
  const [receipts, paid] = await Promise.all([
    tx.clinicPayment.findMany({
      where: receiptFilter(s, q),
      select: {
        id: true,
        amount: true,
        method: true,
        receivedOn: true,
        visitId: true,
        visit: { select: { patient: { select: { name: true } } } },
      },
    }),
    tx.expensePayment.findMany({
      where: paidFilter(s, q),
      select: {
        id: true,
        amount: true,
        method: true,
        paidOn: true,
        expenseId: true,
        expense: { select: { description: true } },
      },
    }),
  ]);
  return [
    ...receipts.map((p) => ({
      id: p.id,
      kind: 'receipt' as const,
      day: p.receivedOn,
      method: p.method as CashRow['method'],
      amount: p.amount,
      label: p.visit.patient.name,
      referenceId: p.visitId,
    })),
    ...paid.map((p) => ({
      id: p.id,
      kind: 'expense_payment' as const,
      day: p.paidOn,
      method: (p.method || 'unrecorded') as CashRow['method'],
      amount: p.amount,
      label: p.expense.description,
      referenceId: p.expenseId,
    })),
  ].sort(
    (a, b) =>
      a.day.localeCompare(b.day) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id),
  );
}
export async function clinicalActivity(
  tx: Tx,
  s: ReportScope,
  q: Pick<ReportFilter, 'from' | 'to'>,
) {
  type Row = {
    id: string;
    patientId: string;
    patientName: string;
    completedAt: Date;
    firstAt: Date;
    ordinal: bigint;
    arrivedAt: Date | null;
    startedAt: Date | null;
  };
  const history = await tx.$queryRaw<Row[]>`WITH history AS (
 SELECT v.id,v."patientId",p.name AS "patientName",v."completedAt",q."arrivedAt",q."startedAt",
 MIN(v."completedAt") OVER(PARTITION BY v."patientId") AS "firstAt",
 ROW_NUMBER() OVER(PARTITION BY v."patientId" ORDER BY v."completedAt",v.id) AS ordinal
 FROM "Visit" v JOIN "Patient" p ON p.id=v."patientId" AND p."branchId"=v."branchId" JOIN "QueueEntry" q ON q.id=v."queueId" AND q."branchId"=v."branchId"
 WHERE v."organizationId"=${s.org}::uuid AND v."branchId"=${s.branch}::uuid AND v."completedAt" IS NOT NULL AND v."completedAt"<${dayStart(addDays(q.to, 1))} AND (${canReadRestricted(s)} OR NOT v."mentalHealth")
 ) SELECT * FROM history WHERE "completedAt">=${dayStart(q.from)} ORDER BY "completedAt",id`;
  const rows: ActivityRow[] = history.map((v) => ({
    id: v.id,
    patientId: v.patientId,
    patientName: v.patientName,
    day: baghdadDay(v.completedAt),
    firstVisitDay: baghdadDay(v.firstAt),
    isFirstVisit: Number(v.ordinal) === 1,
    waitMinutes:
      v.arrivedAt && v.startedAt && v.startedAt >= v.arrivedAt
        ? Math.round((v.startedAt.getTime() - v.arrivedAt.getTime()) / 6000) / 10
        : null,
  }));
  const unique = new Set(rows.map((v) => v.patientId)),
    fresh = new Set(rows.filter((v) => v.firstVisitDay >= q.from).map((v) => v.patientId)),
    waits = history.flatMap((v) =>
      v.arrivedAt && v.startedAt && v.startedAt >= v.arrivedAt
        ? [(v.startedAt.getTime() - v.arrivedAt.getTime()) / 60000]
        : [],
    );
  return {
    completedVisits: rows.length,
    uniquePatients: unique.size,
    newPatients: fresh.size,
    returningPatients: unique.size - fresh.size,
    returnVisits: rows.filter((v) => !v.isFirstVisit).length,
    averageWaitMinutes: waits.length
      ? Math.round((waits.reduce((a, b) => a + b, 0) / waits.length) * 10) / 10
      : null,
    waitingSamples: waits.length,
    missingWaitTimes: rows.length - waits.length,
    rows,
  };
}
export async function readReport(tx: Tx, s: ReportScope, q: ReportFilter): Promise<ClinicalReport> {
  const finance = s.permissions.includes('finance.manage'),
    clinical = s.permissions.includes('clinical.manage');
  const [summary, cash, activity] = await Promise.all([
    finance ? financialSummary(tx, s, q) : null,
    finance ? cashRows(tx, s, q) : [],
    clinical ? clinicalActivity(tx, s, q) : null,
  ]);
  const daily: ClinicalReport['daily'] = [];
  for (let day = q.from; day <= q.to; day = addDays(day, 1)) {
    const received = finance
        ? cash
            .filter((r) => r.day === day && r.kind === 'receipt')
            .reduce((a, r) => a + r.amount, 0)
        : null,
      paid = finance
        ? cash
            .filter((r) => r.day === day && r.kind === 'expense_payment')
            .reduce((a, r) => a + r.amount, 0)
        : null;
    daily.push({
      day,
      visits: activity ? activity.rows.filter((v) => v.day === day).length : null,
      received,
      paid,
      net: received === null || paid === null ? null : received - paid,
    });
  }
  return {
    filters: q,
    timezone: 'Asia/Baghdad',
    currency: 'IQD',
    financial: summary ? { ...summary, rows: cash } : null,
    activity,
    daily,
  };
}
