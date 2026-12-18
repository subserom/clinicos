import { Prisma } from '@prisma/client';
import type { SpecialistActor, Tx } from './pharmacy-core';
import { addDays, baghdadDay } from '../../../packages/config/src/clinic-time';

export async function pharmacyOverview(tx: Tx, actor: SpecialistActor, from: string, to: string) {
  const scope = { organizationId: actor.organizationId, branchId: actor.branchId };
  const today = baghdadDay();
  const weekStart = addDays(today, -6);
  const start = [today, weekStart, from].sort()[0];
  const end = to > today ? to : today;
  const salesAccess = actor.can('pharmacy.sell') || actor.can('finance.manage');
  const purchaseAccess = actor.can('pharmacy.manage') || actor.can('finance.manage');
  const stockAccess = actor.can('pharmacy.sell') || actor.can('pharmacy.manage');
  const kinds = [...(salesAccess ? ['sale'] : []), ...(purchaseAccess ? ['purchase'] : [])];
  const matchKind = kinds.length
    ? Prisma.sql`i.kind IN (${Prisma.join(kinds)})`
    : Prisma.sql`FALSE`;
  const [trend, totals, received, stock, latestSales, latestPurchases, saleCount] =
    await Promise.all([
      tx.$queryRaw<{ day: string; kind: string; value: bigint }[]>`
      SELECT day, kind, SUM(value)::bigint AS value FROM (
        SELECT i.day, i.kind, i.total AS value FROM "SystemInvoice" i
        WHERE i."organizationId" = ${scope.organizationId}::uuid AND i."branchId" = ${scope.branchId}::uuid
          AND ${matchKind} AND i.day BETWEEN ${start} AND ${end}
        UNION ALL
        SELECT i.day, i.kind, -i.total AS value FROM "PharmacyReturn" i
        WHERE i."organizationId" = ${scope.organizationId}::uuid AND i."branchId" = ${scope.branchId}::uuid
          AND ${matchKind} AND i.day BETWEEN ${start} AND ${end}
      ) events GROUP BY day, kind ORDER BY day
    `,
      tx.$queryRaw<{ kind: string; balance: bigint }[]>`
      WITH payments AS (
        SELECT "invoiceId", SUM(amount) AS paid FROM "SystemReceipt"
        WHERE "organizationId" = ${scope.organizationId}::uuid AND "branchId" = ${scope.branchId}::uuid
        GROUP BY "invoiceId"
      ), returned AS (
        SELECT "invoiceId", SUM(total) AS value, SUM(refunded) AS refunded FROM "PharmacyReturn"
        WHERE "organizationId" = ${scope.organizationId}::uuid AND "branchId" = ${scope.branchId}::uuid
        GROUP BY "invoiceId"
      )
      SELECT i.kind, SUM(i.total - COALESCE(r.value, 0) - COALESCE(p.paid, 0) + COALESCE(r.refunded, 0))::bigint AS balance
      FROM "SystemInvoice" i LEFT JOIN payments p ON p."invoiceId" = i.id LEFT JOIN returned r ON r."invoiceId" = i.id
      WHERE i."organizationId" = ${scope.organizationId}::uuid AND i."branchId" = ${scope.branchId}::uuid AND ${matchKind}
      GROUP BY i.kind
    `,
      salesAccess
        ? tx.systemReceipt.aggregate({
            where: { ...scope, day: today, invoice: { kind: 'sale' } },
            _sum: { amount: true },
          })
        : null,
      stockAccess
        ? tx.$queryRaw<{ low: bigint; upcoming: bigint; expired: bigint }[]>`
      SELECT COUNT(*) FILTER (WHERE COALESCE(available, 0) <= threshold)::bigint AS low,
        COALESCE(SUM(upcoming), 0)::bigint AS upcoming, COALESCE(SUM(expired), 0)::bigint AS expired
      FROM (
        SELECT p."lowThreshold" AS threshold,
          SUM(b.quantity) FILTER (WHERE b."expiresOn" >= ${today}) AS available,
          COUNT(b.id) FILTER (WHERE b."expiresOn" BETWEEN ${today} AND ${addDays(today, 90)} AND b.quantity > 0) AS upcoming,
          COUNT(b.id) FILTER (WHERE b."expiresOn" < ${today} AND b.quantity > 0) AS expired
        FROM "PharmacyProduct" p LEFT JOIN "PharmacyBatch" b
          ON b."organizationId" = p."organizationId" AND b."branchId" = p."branchId" AND b."productId" = p.id
        WHERE p."organizationId" = ${scope.organizationId}::uuid AND p."branchId" = ${scope.branchId}::uuid AND p.active
        GROUP BY p.id
      ) stock
    `
        : null,
      salesAccess ? latest(tx, scope, 'sale') : [],
      purchaseAccess ? latest(tx, scope, 'purchase') : [],
      salesAccess
        ? tx.systemInvoice.count({ where: { ...scope, day: today, kind: 'sale' } })
        : null,
    ]);
  const returns = await tx.pharmacyReturn.groupBy({
    by: ['invoiceId'],
    where: {
      ...scope,
      invoiceId: { in: [...latestSales, ...latestPurchases].map((row) => row.id) },
    },
    _sum: { total: true, refunded: true },
  });
  const adjustments = new Map(returns.map((row) => [row.invoiceId, row._sum]));
  const recent = (rows: Awaited<ReturnType<typeof latest>>) =>
    rows.map(({ contact, ...row }) => ({
      ...row,
      contactName: contact?.name || null,
      returnedTotal: adjustments.get(row.id)?.total || 0,
      refundedTotal: adjustments.get(row.id)?.refunded || 0,
    }));
  const balance = (kind: string) => Number(totals.find((row) => row.kind === kind)?.balance || 0);
  return {
    today,
    sales: salesAccess
      ? Number(trend.find((row) => row.day === today && row.kind === 'sale')?.value || 0)
      : null,
    received: received ? received._sum.amount || 0 : null,
    saleCount,
    receivables: salesAccess ? balance('sale') : null,
    payables: purchaseAccess ? balance('purchase') : null,
    stock: stock
      ? {
          low: Number(stock[0].low),
          upcoming: Number(stock[0].upcoming),
          expired: Number(stock[0].expired),
        }
      : null,
    trend: trend.map((row) => ({ ...row, value: Number(row.value) })),
    latestSales: recent(latestSales),
    latestPurchases: recent(latestPurchases),
  };
}

function latest(tx: Tx, scope: { organizationId: string; branchId: string }, kind: string) {
  return tx.systemInvoice.findMany({
    where: { ...scope, kind },
    select: {
      id: true,
      day: true,
      reference: true,
      total: true,
      createdAt: true,
      contact: { select: { name: true } },
      receipts: { select: { id: true, amount: true, day: true, method: true } },
    },
    take: 5,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
}
