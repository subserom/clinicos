import type { Tx, SpecialistActor } from './pharmacy-core';
import { dayStart, addDays } from '../../../packages/config/src/clinic-time';
export async function expectedShiftCash(tx: Tx, s: SpecialistActor, id: string) {
  const shift = await tx.pharmacyShift.findFirstOrThrow({
    where: { id, organizationId: s.organizationId, branchId: s.branchId },
  });
  if (shift.closedAt) return shift.expectedCash!;
  const [receipts, returns, expenses] = await Promise.all([
    tx.systemReceipt.findMany({
      where: {
        organizationId: s.organizationId,
        branchId: s.branchId,
        shiftId: id,
        method: 'cash',
      },
      select: { amount: true, invoice: { select: { kind: true } } },
    }),
    tx.pharmacyReturn.findMany({
      where: {
        organizationId: s.organizationId,
        branchId: s.branchId,
        shiftId: id,
        method: 'cash',
      },
      select: { kind: true, refunded: true },
    }),
    tx.systemExpensePayment.aggregate({
      where: {
        organizationId: s.organizationId,
        branchId: s.branchId,
        shiftId: id,
        method: 'cash',
      },
      _sum: { amount: true },
    }),
  ]);
  return (
    shift.openingCash +
    receipts.reduce((n, r) => n + (r.invoice.kind === 'purchase' ? -r.amount : r.amount), 0) +
    returns.reduce((n, r) => n + (r.kind === 'purchase' ? r.refunded : -r.refunded), 0) -
    (expenses._sum.amount || 0)
  );
}
export async function pharmacySummary(
  tx: Tx,
  s: SpecialistActor,
  q: { from: string; to: string; method: string },
) {
  const scope = { organizationId: s.organizationId, branchId: s.branchId },
    day = { gte: q.from, lte: q.to };
  const invoices = await tx.systemInvoice.findMany({
      where: { ...scope, kind: 'sale', day },
      select: { id: true, total: true, lines: true },
    }),
    ids = invoices.map((i) => i.id);
  const [lines, returns, expenses, receipts, expensePayments, adjustments] = await Promise.all([
    tx.pharmacyInvoiceLine.findMany({
      where: { ...scope, invoiceId: { in: ids } },
      select: { invoiceId: true, cost: true },
    }),
    tx.pharmacyReturn.findMany({ where: { ...scope, day } }),
    tx.systemExpense.aggregate({
      where: { ...scope, specialty: null, dueOn: day },
      _sum: { amount: true },
    }),
    tx.systemReceipt.findMany({
      where: {
        ...scope,
        day,
        ...(q.method === 'all' ? {} : { method: q.method === 'unrecorded' ? null : q.method }),
      },
      select: { amount: true, invoice: { select: { kind: true } } },
    }),
    tx.systemExpensePayment.aggregate({
      where: {
        ...scope,
        paidOn: day,
        ...(q.method === 'all'
          ? {}
          : q.method === 'unrecorded'
            ? { id: { in: [] } }
            : { method: q.method }),
      },
      _sum: { amount: true },
    }),
    tx.pharmacyMovement.findMany({
      where: {
        ...scope,
        kind: 'count',
        createdAt: { gte: dayStart(q.from), lt: dayStart(addDays(q.to, 1)) },
      },
      select: { quantity: true, unitCost: true },
    }),
  ]);
  const unvaluedInvoices = invoices.filter(
      (i) =>
        (i.total > 0 && (!Array.isArray(i.lines) || i.lines.length === 0)) ||
        lines.filter((l) => l.invoiceId === i.id).length !==
          (Array.isArray(i.lines) ? i.lines.length : 0),
    ).length,
    sold = lines.reduce((n, l) => n + l.cost, 0),
    saleReturns = returns.filter((r) => r.kind === 'sale'),
    netSales =
      invoices.reduce((n, i) => n + i.total, 0) - saleReturns.reduce((n, r) => n + r.total, 0),
    costOfGoods = sold - saleReturns.reduce((n, r) => n + r.recoveredCost, 0),
    received = receipts.filter((r) => r.invoice.kind === 'sale').reduce((n, r) => n + r.amount, 0),
    purchasePaid = receipts
      .filter((r) => r.invoice.kind === 'purchase')
      .reduce((n, r) => n + r.amount, 0),
    refundRows = returns.filter((r) => q.method === 'all' || r.method === q.method),
    refundOut = refundRows.filter((r) => r.kind === 'sale').reduce((n, r) => n + r.refunded, 0),
    refundIn = refundRows.filter((r) => r.kind === 'purchase').reduce((n, r) => n + r.refunded, 0),
    expensesPaid = expensePayments._sum.amount || 0,
    expenseCost = expenses._sum.amount || 0;
  return {
    netSales,
    costOfGoods,
    expenses: expenseCost,
    profit: unvaluedInvoices
      ? null
      : netSales -
        costOfGoods -
        expenseCost +
        adjustments.reduce((n, m) => n + m.quantity * m.unitCost, 0),
    unvaluedInvoices,
    received,
    purchasePaid,
    refundOut,
    refundIn,
    expensesPaid,
    netCash: received - purchasePaid - refundOut + refundIn - expensesPaid,
  };
}
