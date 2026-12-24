import { ForbiddenException } from '@nestjs/common';
import type { SpecialistActor, Tx } from './pharmacy-core';
import { loadCustomerAccounts, type PharmacyBranchScope } from './pharmacy-accounts';
import { addDays, baghdadDay, dayStart } from '../../../packages/config/src/clinic-time';
import type {
  PharmacyReport,
  PharmacyReportColumn,
  PharmacyReportQuery,
} from '../../../packages/contracts/src/pharmacy-accounts';

const currency = (label: string): PharmacyReportColumn => ({ label, format: 'money' });
const count = (label: string): PharmacyReportColumn => ({ label, format: 'number' });
const dayColumn: PharmacyReportColumn = { label: 'التاريخ', format: 'date' };
const amount = (label: string, value: number) => ({ label, value, format: 'money' as const });
const tally = (label: string, value: number) => ({ label, value, format: 'number' as const });

export function pharmacyReportBranches(tx: Tx, actor: SpecialistActor) {
  return tx.branch.findMany({
    where: {
      organizationId: actor.organizationId,
      clinicActive: true,
      ...(actor.member.organizationWide
        ? {}
        : {
            memberships: {
              some: { membershipId: actor.member.id, organizationId: actor.organizationId },
            },
          }),
      ...(actor.member.organization.system === 'ClinicOS+' ? { id: actor.branchId } : {}),
    },
    select: { id: true, name: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
}

export async function pharmacyReport(tx: Tx, actor: SpecialistActor, query: PharmacyReportQuery) {
  const allowed = await pharmacyReportBranches(tx, actor);
  const branches =
    query.branch === 'all' ? allowed : allowed.filter((branch) => branch.id === query.branch);
  if (!branches.length || (query.branch === 'all' && branches.length < 2)) {
    throw new ForbiddenException('الفرع المطلوب خارج نطاق صلاحية التقارير.');
  }
  const scope = {
    organizationId: actor.organizationId,
    branchId: { in: branches.map((branch) => branch.id) },
  };
  const today = baghdadDay();
  const report: PharmacyReport = {
    query,
    branches,
    asOf: today,
    metrics: [],
    notes: [],
    tables: [],
  };
  const branchNames = new Map(branches.map((branch) => [branch.id, branch.name]));
  const period = { gte: query.from, lte: query.to };

  if (query.tab === 'sales') {
    const [sales, returns] = await Promise.all([
      tx.systemInvoice.groupBy({
        by: ['day'],
        where: { ...scope, kind: 'sale', day: period },
        _sum: { total: true },
        _count: { _all: true },
      }),
      tx.pharmacyReturn.groupBy({
        by: ['day'],
        where: { ...scope, kind: 'sale', day: period },
        _sum: { total: true },
      }),
    ]);
    const salesByDay = new Map(sales.map((row) => [row.day, row]));
    const returnsByDay = new Map(returns.map((row) => [row.day, row._sum.total || 0]));
    const days = [...new Set([...salesByDay.keys(), ...returnsByDay.keys()])].sort();
    const gross = sales.reduce((sum, row) => sum + (row._sum.total || 0), 0);
    const refunded = returns.reduce((sum, row) => sum + (row._sum.total || 0), 0);
    const invoices = sales.reduce((sum, row) => sum + row._count._all, 0);
    report.metrics = [
      amount('إجمالي المبيعات', gross),
      amount('المرتجعات', refunded),
      amount('صافي المبيعات', gross - refunded),
      tally('عدد الفواتير', invoices),
    ];
    report.notes = [
      'المبيعات بتاريخ اعتماد الفاتورة والمرتجعات بتاريخ تسجيلها. تحصيل الديون يظهر في تقرير الديون بتاريخ الدفعة.',
    ];
    report.tables = [
      {
        title: 'ملخص المبيعات حسب اليوم',
        columns: [
          dayColumn,
          currency('إجمالي المبيعات'),
          currency('المرتجعات'),
          currency('صافي المبيعات'),
          count('عدد الفواتير'),
        ],
        rows: days.map((day) => {
          const sale = salesByDay.get(day);
          const gross = sale?._sum.total || 0;
          const returned = returnsByDay.get(day) || 0;
          return {
            id: day,
            cells: [day, gross, returned, gross - returned, sale?._count._all || 0],
          };
        }),
        totals: ['الإجمالي', gross, refunded, gross - refunded, invoices],
      },
    ];
  }

  if (query.tab === 'profit') {
    const [sales, returns] = await Promise.all([
      tx.systemInvoice.findMany({
        where: { ...scope, kind: 'sale', day: period },
        select: { id: true, branchId: true, day: true, total: true, lines: true },
      }),
      tx.pharmacyReturn.findMany({
        where: { ...scope, kind: 'sale', day: period },
        select: { id: true, invoiceId: true, day: true, total: true, recoveredCost: true },
      }),
    ]);
    const salesById = new Map(sales.map((sale) => [sale.id, sale]));
    const outsidePeriod = [...new Set(returns.map((row) => row.invoiceId))].filter(
      (id) => !salesById.has(id),
    );
    if (outsidePeriod.length) {
      const originals = await tx.systemInvoice.findMany({
        where: { ...scope, kind: 'sale', id: { in: outsidePeriod } },
        select: { id: true, branchId: true, day: true, total: true, lines: true },
      });
      for (const original of originals) salesById.set(original.id, original);
    }
    const costs = await tx.pharmacyInvoiceLine.groupBy({
      by: ['invoiceId'],
      where: { ...scope, invoiceId: { in: [...salesById.keys()] } },
      _sum: { cost: true },
      _count: { _all: true },
    });
    const costByInvoice = new Map(costs.map((cost) => [cost.invoiceId, cost]));
    const values = new Map<
      string,
      { sales: number; netKnown: number; cost: number; missing: number }
    >();
    const on = (day: string) => {
      const entry = values.get(day) || { sales: 0, netKnown: 0, cost: 0, missing: 0 };
      values.set(day, entry);
      return entry;
    };
    const hasCost = (sale: (typeof sales)[number] | undefined) => {
      if (!sale) return false;
      const recorded = costByInvoice.get(sale.id);
      return Boolean(
        recorded &&
        Array.isArray(sale.lines) &&
        recorded._count._all === sale.lines.length &&
        !sale.lines.some(
          (line) =>
            line && typeof line === 'object' && !Array.isArray(line) && line.costKnown === false,
        ),
      );
    };
    for (const sale of sales) {
      const entry = on(sale.day);
      entry.sales += sale.total;
      if (!hasCost(sale)) {
        entry.missing++;
      } else {
        entry.netKnown += sale.total;
        entry.cost += costByInvoice.get(sale.id)?._sum.cost || 0;
      }
    }
    const missingReturns = new Set<string>();
    for (const returned of returns) {
      const entry = on(returned.day);
      entry.sales -= returned.total;
      if (!hasCost(salesById.get(returned.invoiceId))) {
        const key = returned.day + ':' + returned.invoiceId;
        if (!missingReturns.has(key) && salesById.get(returned.invoiceId)?.day !== returned.day)
          entry.missing++;
        missingReturns.add(key);
        continue;
      }
      entry.netKnown -= returned.total;
      entry.cost -= returned.recoveredCost;
    }
    const totals = [...values.values()].reduce(
      (sum, row) => ({
        sales: sum.sales + row.sales,
        netKnown: sum.netKnown + row.netKnown,
        cost: sum.cost + row.cost,
        missing: sum.missing + row.missing,
      }),
      { sales: 0, netKnown: 0, cost: 0, missing: 0 },
    );
    report.metrics = [
      amount('صافي المبيعات', totals.sales),
      amount('صافي تكلفة البضاعة الموثّقة', totals.cost),
      amount(totals.missing ? 'مجمل الربح الجزئي' : 'مجمل الربح', totals.netKnown - totals.cost),
      tally('فواتير بتكلفة غير موثّقة', totals.missing),
    ];
    report.notes = [
      'مجمل الربح قبل المصروفات. تُخصم قيمة المرتجع وتُسوّى تكلفة البضاعة المستعادة في تاريخ تسجيل المرتجع.',
      ...(totals.missing
        ? ['الحساب جزئي. استُبعدت مبيعات الفواتير التي لا تحتوي تكلفة موثّقة من حساب الربح.']
        : []),
    ];
    report.tables = [
      {
        title: 'مجمل الربح حسب اليوم',
        columns: [
          dayColumn,
          currency('صافي المبيعات'),
          currency('صافي التكلفة الموثّقة'),
          currency('مجمل الربح الموثّق'),
          count('فواتير غير مكتملة'),
        ],
        rows: [...values.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([day, row]) => ({
            id: day,
            cells: [day, row.sales, row.cost, row.netKnown - row.cost, row.missing],
          })),
        totals: [
          'الإجمالي',
          totals.sales,
          totals.cost,
          totals.netKnown - totals.cost,
          totals.missing,
        ],
      },
    ];
  }

  if (query.tab === 'stock') {
    const [products, movements] = await Promise.all([
      tx.pharmacyProduct.findMany({
        where: scope,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          name: true,
          branchId: true,
          active: true,
          unit: true,
          lowThreshold: true,
          batches: { where: { quantity: { gt: 0 } }, select: { quantity: true, expiresOn: true } },
        },
      }),
      tx.pharmacyMovement.groupBy({
        by: ['branchId', 'productId', 'kind'],
        where: {
          ...scope,
          createdAt: { gte: dayStart(query.from), lt: dayStart(addDays(query.to, 1)) },
        },
        _sum: { quantity: true },
        _count: { _all: true },
        orderBy: [{ branchId: 'asc' }, { productId: 'asc' }, { kind: 'asc' }],
      }),
    ]);
    const productById = new Map(products.map((row) => [row.id, row]));
    const soon = addDays(today, 90);
    const current = products
      .filter((row) => row.active)
      .map((row) => ({
        ...row,
        available: row.batches
          .filter((batch) => batch.expiresOn >= today)
          .reduce((sum, batch) => sum + batch.quantity, 0),
        near: row.batches.filter((batch) => batch.expiresOn >= today && batch.expiresOn <= soon)
          .length,
        expired: row.batches.filter((batch) => batch.expiresOn < today).length,
      }));
    const movementTitles: Record<string, string> = {
      sale: 'بيع',
      purchase: 'شراء',
      sale_return: 'مرتجع بيع',
      purchase_return: 'مرتجع شراء',
      count: 'تسوية جرد',
    };
    report.metrics = [
      tally('الأصناف النشطة حاليًا', current.length),
      tally(
        'أصناف قاربت النفاد حاليًا',
        current.filter((row) => row.available <= row.lowThreshold).length,
      ),
      tally(
        'تشغيلات تنتهي خلال 90 يومًا',
        current.reduce((sum, row) => sum + row.near, 0),
      ),
      tally(
        'الحركات خلال الفترة',
        movements.reduce((sum, row) => sum + row._count._all, 0),
      ),
    ];
    report.notes = [
      'الكميات والصلاحيات رصيد حالي بوحدة المخزون لكل صنف. حركة المخزون وحدها تتبع الفترة المحددة.',
    ];
    report.tables = [
      {
        title: 'الأرصدة الحالية',
        columns: [
          { label: 'الصنف' },
          { label: 'الفرع' },
          { label: 'الوحدة' },
          count('المتاح'),
          count('حد التنبيه'),
          count('قريبة الانتهاء'),
          count('منتهية'),
          { label: 'الحالة' },
        ],
        rows: current.map((row) => ({
          id: row.id,
          cells: [
            row.name,
            branchNames.get(row.branchId)!,
            row.unit,
            row.available,
            row.lowThreshold,
            row.near,
            row.expired,
            row.available <= row.lowThreshold ? 'مخزون منخفض' : 'متاح',
          ],
        })),
      },
      {
        title: 'حركة المخزون خلال الفترة',
        columns: [
          { label: 'الصنف' },
          { label: 'الفرع' },
          { label: 'الحركة' },
          { label: 'الوحدة' },
          count('صافي الكمية'),
          count('عدد الحركات'),
        ],
        rows: movements.map((row) => ({
          id: [row.branchId, row.productId, row.kind].join(':'),
          cells: [
            productById.get(row.productId)?.name || row.productId,
            branchNames.get(row.branchId)!,
            movementTitles[row.kind] || row.kind,
            productById.get(row.productId)?.unit || null,
            row._sum.quantity || 0,
            row._count._all,
          ],
        })),
      },
    ];
  }

  if (query.tab === 'purchases') {
    const [invoices, returns] = await Promise.all([
      tx.systemInvoice.findMany({
        where: { ...scope, kind: 'purchase', day: period },
        select: {
          id: true,
          branchId: true,
          contactId: true,
          contact: { select: { name: true } },
          day: true,
          reference: true,
          total: true,
        },
        orderBy: [{ day: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      }),
      tx.pharmacyReturn.findMany({
        where: { ...scope, kind: 'purchase', day: period },
        select: { invoiceId: true, total: true },
      }),
    ]);
    const origins = await tx.systemInvoice.findMany({
      where: { ...scope, kind: 'purchase', id: { in: returns.map((row) => row.invoiceId) } },
      select: { id: true, branchId: true, contactId: true, contact: { select: { name: true } } },
    });
    const byInvoice = new Map(origins.map((row) => [row.id, row]));
    const suppliers = new Map<
      string,
      { name: string; branchId: string; count: number; gross: number; returns: number }
    >();
    const supplierFor = (invoice: (typeof origins)[number]) => {
      const key = invoice.contactId || invoice.branchId;
      const row = suppliers.get(key) || {
        name: invoice.contact?.name || 'بدون مورد',
        branchId: invoice.branchId,
        count: 0,
        gross: 0,
        returns: 0,
      };
      suppliers.set(key, row);
      return row;
    };
    for (const invoice of invoices) {
      const row = supplierFor(invoice);
      row.count++;
      row.gross += invoice.total;
    }
    for (const returned of returns) {
      const origin = byInvoice.get(returned.invoiceId);
      if (origin) supplierFor(origin).returns += returned.total;
    }
    const gross = invoices.reduce((sum, row) => sum + row.total, 0);
    const returned = returns.reduce((sum, row) => sum + row.total, 0);
    report.metrics = [
      amount('إجمالي المشتريات', gross),
      amount('مرتجعات الشراء', returned),
      amount('صافي المشتريات', gross - returned),
      tally('عدد الفواتير', invoices.length),
    ];
    report.notes = ['الفواتير بتاريخ التسجيل والمرتجعات بتاريخ إجراء المرتجع في الفترة المحددة.'];
    report.tables = [
      {
        title: 'ملخص المشتريات حسب المورد',
        columns: [
          { label: 'المورد' },
          { label: 'الفرع' },
          count('عدد الفواتير'),
          currency('المشتريات'),
          currency('المرتجعات'),
          currency('الصافي'),
        ],
        rows: [...suppliers.entries()]
          .sort(([, a], [, b]) => a.name.localeCompare(b.name, 'ar'))
          .map(([id, row]) => ({
            id,
            cells: [
              row.name,
              branchNames.get(row.branchId)!,
              row.count,
              row.gross,
              row.returns,
              row.gross - row.returns,
            ],
          })),
        totals: ['الإجمالي', null, invoices.length, gross, returned, gross - returned],
      },
      {
        title: 'فواتير المشتريات خلال الفترة',
        columns: [
          dayColumn,
          { label: 'رقم الفاتورة' },
          { label: 'المورد' },
          { label: 'الفرع' },
          currency('المبلغ'),
        ],
        rows: invoices.map((row) => ({
          id: row.id,
          cells: [
            row.day,
            row.reference,
            row.contact?.name || 'بدون مورد',
            branchNames.get(row.branchId)!,
            row.total,
          ],
        })),
      },
    ];
  }

  if (query.tab === 'debts') {
    await addDebtReport(tx, scope, report, branchNames);
  }
  return report;
}

async function addDebtReport(
  tx: Tx,
  scope: PharmacyBranchScope,
  report: PharmacyReport,
  branchNames: Map<string, string>,
) {
  const { customerMap, debts, collections } = await loadCustomerAccounts(tx, scope);
  const byCustomer = new Map<string, number>();
  const branches = new Map(debts.map((row) => [row.customerId, row.branchId]));
  const { from, to } = report.query;
  for (const row of collections) {
    if (row.day >= from && row.day <= to) {
      byCustomer.set(row.customerId, (byCustomer.get(row.customerId) || 0) + row.amount);
    }
  }
  const current = [...customerMap.values()].filter(
    (row) => row.balance !== 0 || byCustomer.has(row.id),
  );
  const balance = current.reduce((sum, row) => sum + row.balance, 0);
  const collected = [...byCustomer.values()].reduce((sum, value) => sum + value, 0);
  report.metrics = [
    amount('الرصيد المتبقي حاليًا', balance),
    amount('تحصيل الديون خلال الفترة', collected),
    tally('فواتير عليها رصيد حاليًا', debts.filter((row) => row.balance > 0).length),
  ];
  report.notes = [
    'الرصيد حالي لجميع الفواتير الآجلة. التحصيل يشمل الدفعات اللاحقة بتاريخ استلامها، حتى لو كانت الفاتورة قبل الفترة.',
  ];
  report.tables = [
    {
      title: 'أرصدة العملاء وتحصيلات الفترة',
      columns: [
        { label: 'العميل' },
        { label: 'الفرع' },
        currency('الرصيد الحالي'),
        currency('تحصيلات الفترة'),
      ],
      rows: current.map((row) => {
        const branchId = branches.get(row.id)!;
        return {
          id: row.id,
          customer: { id: row.id, branchId },
          cells: [row.name, branchNames.get(branchId)!, row.balance, byCustomer.get(row.id) || 0],
        };
      }),
      totals: ['الإجمالي', null, balance, collected],
    },
  ];
}
