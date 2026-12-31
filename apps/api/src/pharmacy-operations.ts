import {
  Controller,
  Get,
  Post,
  Patch,
  Req,
  Param,
  Query,
  Body,
  Inject,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { finalizePharmacyDraft } from './pharmacy-drafts';
import { purchaseSchema } from '../../../packages/contracts/src/specialist';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { SpecialistController } from './specialist-controller';
import { ClinicService, parse, audit } from './service';
import { digest } from './security';
import { activeShift, bounded, checkUnits, invoiceReturns, stockMovement } from './pharmacy-core';
import { pharmacyOverview } from './pharmacy-overview';
import { pharmacyCustomerAccounts, pharmacyCustomerStatement } from './pharmacy-accounts';
import { pharmacyReport, pharmacyReportBranches } from './pharmacy-reports';
import { pharmacyReportQuery } from '../../../packages/contracts/src/pharmacy-accounts';
import { expectedShiftCash, pharmacySummary } from './pharmacy-finance';
import * as c from '../../../packages/contracts/src/pharmacy-operations';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, entry]) => [name, canonical(entry)]),
    );
  return value;
}
const allocations = z.array(
  z.strictObject({
    batchId: z.uuid(),
    quantity: z.number().int().positive(),
    unitCost: z.number().int().nonnegative(),
  }),
);
@Controller('api/specialist/PharmaOS/:branch/operations')
export class PharmacyOperationsController {
  private access: SpecialistController;
  constructor(@Inject(ClinicService) foundation: ClinicService) {
    this.access = new SpecialistController(foundation);
  }
  private async actor(r: Request, b: string, permission?: string) {
    const s = await this.access.scope(r, 'PharmaOS', b, undefined);
    if (permission) this.access.require(s, permission);
    return s;
  }
  @Get() async data(@Req() r: Request, @Param('branch') b: string, @Query() query: unknown) {
    const s = await this.actor(r, b),
      q = parse(c.operationsQuery, query),
      manage = s.can('pharmacy.manage'),
      finance = s.can('finance.manage');
    if (!manage && !finance && !s.can('pharmacy.sell')) throw new ForbiddenException();
    return this.access.db.$transaction(
      async (tx) => {
        const scope = { organizationId: s.organizationId, branchId: b },
          invoices = await tx.systemInvoice.findMany({
            where: {
              ...scope,
              ...(!finance && !s.can('pharmacy.sell') ? { kind: 'purchase' } : {}),
            },
            select: { id: true },
          }),
          invoiceId = { in: invoices.map((i) => i.id) },
          lines = manage
            ? await tx.pharmacyInvoiceLine.findMany({ where: { ...scope, invoiceId } })
            : [],
          returns =
            manage || finance
              ? await tx.pharmacyReturn.findMany({
                  where: { ...scope, invoiceId },
                  orderBy: { createdAt: 'desc' },
                })
              : [];
        const shiftScope = { ...scope, ...(finance ? {} : { userId: s.user.id }) };
        const openShifts = await tx.pharmacyShift.findMany({
          where: { ...shiftScope, closedAt: null },
          orderBy: { openedAt: 'desc' },
        });
        const closedShifts = await tx.pharmacyShift.findMany({
          where: { ...shiftScope, closedAt: { not: null } },
          orderBy: { closedAt: 'desc' },
          take: 100,
        });
        const shifts = [...openShifts, ...closedShifts];
        const expenses = finance
            ? await tx.systemExpense.findMany({
                where: { ...scope, specialty: null },
                orderBy: { createdAt: 'desc' },
              })
            : [],
          payments = finance
            ? await tx.systemExpensePayment.findMany({
                where: { ...scope, expenseId: { in: expenses.map((e) => e.id) } },
              })
            : [];
        const returnedByLine = new Map<string, number>();
        for (const row of returns) {
          for (const line of row.lines as { lineId: string; quantity: number }[]) {
            returnedByLine.set(line.lineId, (returnedByLine.get(line.lineId) || 0) + line.quantity);
          }
        }
        return {
          lines: lines.map((l) => ({
            id: l.id,
            invoiceId: l.invoiceId,
            productId: l.productId,
            quantity: l.quantity,
            unitLabel: l.unitLabel,
            factor: l.factor,
            unitPrice: l.unitPrice,
            netTotal: l.netTotal,
            returned: returnedByLine.get(l.id) || 0,
          })),
          returns: returns.map(
            ({
              id,
              invoiceId,
              total,
              refunded,
              day,
              reason,
              kind,
              method,
              disposition,
              lines,
            }) => ({
              id,
              invoiceId,
              total,
              refunded,
              day,
              reason,
              kind,
              method,
              disposition,
              lines,
            }),
          ),
          movements: manage
            ? await tx.pharmacyMovement.findMany({
                where: scope,
                orderBy: { createdAt: 'desc' },
                take: 500,
              })
            : [],
          shifts: await Promise.all(
            shifts.map(async (v) => ({ ...v, expectedCash: await expectedShiftCash(tx, s, v.id) })),
          ),
          expenses: expenses.map((e) => ({
            ...e,
            payments: payments.filter((p) => p.expenseId === e.id),
          })),
          summary: finance ? await pharmacySummary(tx, s, q) : null,
        };
      },
      { isolationLevel: 'RepeatableRead', timeout: 30000 },
    );
  }
  @Get('overview') async overview(
    @Req() r: Request,
    @Param('branch') b: string,
    @Query() query: unknown,
  ) {
    const s = await this.actor(r, b);
    if (!s.can('pharmacy.manage') && !s.can('finance.manage') && !s.can('pharmacy.sell'))
      throw new ForbiddenException();
    const { from, to } = parse(c.operationsQuery, query);
    return this.access.db.$transaction((tx) => pharmacyOverview(tx, s, from, to), {
      isolationLevel: 'RepeatableRead',
    });
  }
  @Get('customers') async customers(@Req() r: Request, @Param('branch') b: string) {
    const s = await this.actor(r, b);
    const canReceivePayment = s.can('pharmacy.sell');
    if (!canReceivePayment && !s.can('finance.manage')) throw new ForbiddenException();
    return this.access.db.$transaction(
      (tx) =>
        pharmacyCustomerAccounts(
          tx,
          { organizationId: s.organizationId, branchId: b },
          canReceivePayment,
        ),
      { isolationLevel: 'RepeatableRead' },
    );
  }
  @Get('customers/:id/statement') async customerStatement(
    @Req() r: Request,
    @Param('branch') b: string,
    @Param('id') id: string,
  ) {
    const s = await this.actor(r, b);
    if (!s.can('pharmacy.sell') && !s.can('finance.manage')) throw new ForbiddenException();
    parse(z.uuid(), id);
    return this.access.db.$transaction(
      (tx) => pharmacyCustomerStatement(tx, { organizationId: s.organizationId, branchId: b }, id),
      { isolationLevel: 'RepeatableRead' },
    );
  }
  @Get('reports/branches') async reportBranches(@Req() r: Request, @Param('branch') b: string) {
    const s = await this.actor(r, b, 'finance.manage');
    return pharmacyReportBranches(this.access.db, s);
  }
  @Get('reports') async reports(
    @Req() r: Request,
    @Param('branch') b: string,
    @Query() query: unknown,
  ) {
    const s = await this.actor(r, b, 'finance.manage');
    const input = parse(pharmacyReportQuery, query);
    return this.access.db.$transaction((tx) => pharmacyReport(tx, s, input), {
      isolationLevel: 'RepeatableRead',
      timeout: 30000,
    });
  }
  @Get('drafts/:kind') async draftList(
    @Req() r: Request,
    @Param('branch') b: string,
    @Param('kind') kind: string,
    @Query('id') id?: string,
    @Query('summary') summary?: string,
  ) {
    const s = await this.actor(r, b, 'pharmacy.manage');
    const type = parse(z.enum(['count', 'purchase']), kind);
    if (type === 'count' && summary === '1') {
      return this.access.db.$queryRaw`
        SELECT id, "updatedAt", payload->>'reason' AS reason
        FROM "PharmacyOperationDraft" WHERE "organizationId"=${s.organizationId}::uuid
        AND "branchId"=${b}::uuid AND kind='count' AND "finalizedId" IS NULL
        ORDER BY "updatedAt" DESC LIMIT 100`;
    }
    return this.access.db.pharmacyOperationDraft.findMany({
      where: {
        organizationId: s.organizationId,
        branchId: b,
        kind: type,
        finalizedId: null,
        id: id ? parse(z.uuid(), id) : undefined,
      },
      select: { id: true, version: true, payload: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }
  @Post('drafts/:kind') async saveDraft(
    @Req() r: Request,
    @Param('branch') b: string,
    @Param('kind') kind: string,
    @Body() body: unknown,
  ) {
    const s = await this.actor(r, b, 'pharmacy.manage');
    const type = parse(z.enum(['count', 'purchase']), kind);
    const input = parse(c.operationDraftSchema, body);
    const payload = input.payload;
    const values = payload && typeof payload === 'object' ? payload : {};
    const checked =
      type === 'count'
        ? parse(c.inventoryCountDraft, { ...values, requestKey: input.id })
        : parse(purchaseSchema, { ...values, requestKey: input.id });
    const { requestKey, draft, ...data } = checked;
    if (draft) throw new BadRequestException();
    return this.access.locked(b, async (tx) => {
      const scope = { id: input.id, organizationId: s.organizationId, branchId: b, kind: type };
      const prior = await tx.pharmacyOperationDraft.findFirst({ where: scope });
      if (prior?.finalizedId) throw new ConflictException('اعتُمدت المسودة مسبقًا.');
      const json = data as Prisma.InputJsonValue;
      // A retry of a committed update returns the existing draft rather than incrementing twice.
      if (prior && JSON.stringify(canonical(prior.payload)) === JSON.stringify(canonical(data)))
        return prior;
      if (prior && prior.version !== input.version)
        throw new ConflictException('تغيّرت المسودة؛ أعد فتحها.');
      if (!prior && input.version !== undefined) throw new NotFoundException();
      if (type === 'count' && 'lines' in checked) {
        const batchIds = checked.lines.flatMap((line) => ('batchId' in line ? [line.batchId] : []));
        if (
          (await tx.pharmacyBatch.count({
            where: { organizationId: s.organizationId, branchId: b, id: { in: batchIds } },
          })) !== batchIds.length
        )
          throw new ForbiddenException();
      }
      if ('contactId' in checked) {
        const contact = await tx.systemContact.findFirst({
          where: {
            organizationId: s.organizationId,
            branchId: b,
            kind: 'supplier',
            id: checked.contactId,
          },
        });
        if (!contact) throw new ForbiddenException();
        const ids = [...new Set(checked.lines.map((line) => line.productId))];
        if (
          (await tx.pharmacyProduct.count({
            where: { organizationId: s.organizationId, branchId: b, active: true, id: { in: ids } },
          })) !== ids.length
        )
          throw new ForbiddenException();
      }
      const saved = prior
        ? await tx.pharmacyOperationDraft.update({
            where: { id: prior.id },
            data: { payload: json, version: { increment: 1 } },
          })
        : await tx.pharmacyOperationDraft.create({
            data: { ...scope, actorId: s.user.id, payload: json },
          });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.' + type + '.draft_saved', saved.id, {
        branchId: b,
      });
      return saved;
    });
  }
  @Get('movements') async movements(
    @Req() r: Request,
    @Param('branch') b: string,
    @Query() query: unknown,
  ) {
    const s = await this.actor(r, b, 'pharmacy.manage');
    const q = parse(c.pharmacyMovementQuery, query);
    if (q.from && q.to && q.from > q.to) throw new BadRequestException('الفترة غير صالحة.');
    const scope = { organizationId: s.organizationId, branchId: b };
    const where = {
      ...scope,
      ...(q.batchId ? { batchId: q.batchId } : {}),
      ...(q.productId ? { productId: q.productId } : {}),
      ...(q.kind ? { kind: q.kind } : {}),
      createdAt: {
        gte: q.from ? new Date(q.from + 'T00:00:00+03:00') : undefined,
        lte: q.to ? new Date(q.to + 'T23:59:59.999+03:00') : undefined,
      },
    };
    return this.access.db.$transaction(
      async (tx) => {
        const [employees, invoices] = await Promise.all([
          q.employee
            ? tx.user.findMany({
                where: { name: { contains: q.employee, mode: 'insensitive' } },
                select: { id: true },
              })
            : undefined,
          q.reference
            ? tx.systemInvoice.findMany({
                where: { ...scope, reference: { contains: q.reference, mode: 'insensitive' } },
                select: { id: true },
              })
            : undefined,
        ]);
        const id = z.uuid().safeParse(q.reference);
        // A return movement points to the return record, not directly to its invoice.
        const sourceIds = async (invoiceIds: string[]) => {
          if (!invoiceIds.length) return [];
          const returns = await tx.pharmacyReturn.findMany({
            where: { ...scope, invoiceId: { in: invoiceIds } },
            select: { id: true },
          });
          return [...invoiceIds, ...returns.map((row) => row.id)];
        };
        const alternatives: Prisma.PharmacyMovementWhereInput[] = [];
        if (q.search) {
          const match = { contains: q.search, mode: 'insensitive' as const };
          const [lots, docs] = await Promise.all([
            tx.pharmacyBatch.findMany({
              where: {
                ...scope,
                OR: [
                  { batch: match },
                  {
                    product: {
                      OR: [{ name: match }, { scientificName: match }, { barcode: match }],
                    },
                  },
                ],
              },
              select: { id: true },
            }),
            tx.systemInvoice.findMany({
              where: { ...scope, reference: match },
              select: { id: true },
            }),
          ]);
          alternatives.push(
            { batchId: { in: lots.map((l) => l.id) } },
            { sourceId: { in: await sourceIds(docs.map((d) => d.id)) } },
          );
        }
        const filtered = {
          ...where,
          ...(alternatives.length ? { OR: alternatives } : {}),
          ...(employees ? { actorId: { in: employees.map((employee) => employee.id) } } : {}),
          ...(invoices
            ? {
                sourceId: {
                  in: [
                    ...(await sourceIds(invoices.map((invoice) => invoice.id))),
                    ...(id.success ? [id.data] : []),
                  ],
                },
              }
            : {}),
        };
        const [rows, total, kinds] = await Promise.all([
          tx.pharmacyMovement.findMany({
            where: filtered,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: (q.page - 1) * 10,
            take: 10,
          }),
          tx.pharmacyMovement.count({ where: filtered }),
          tx.pharmacyMovement.groupBy({
            by: ['kind'],
            where: { ...filtered, kind: undefined },
            _count: { _all: true },
            orderBy: { kind: 'asc' },
          }),
        ]);
        const users = await tx.user.findMany({
          where: { id: { in: [...new Set(rows.map((row) => row.actorId))] } },
          select: { id: true, name: true },
        });
        const actors = new Map(users.map((user) => [user.id, user.name]));
        const ids = rows.flatMap((row) => (row.sourceId ? [row.sourceId] : []));
        const returns = await tx.pharmacyReturn.findMany({
          where: { ...scope, id: { in: ids } },
          select: { id: true, invoiceId: true },
        });
        const originals = new Map(returns.map((r) => [r.id, r.invoiceId]));
        const sources = await tx.systemInvoice.findMany({
          where: { ...scope, id: { in: [...ids, ...originals.values()] } },
          select: { id: true, reference: true },
        });
        const references = new Map(sources.map((invoice) => [invoice.id, invoice.reference]));
        return {
          rows: rows.map(({ unitCost, ...row }) => {
            const invoiceId = row.sourceId ? (originals.get(row.sourceId) ?? row.sourceId) : '';
            const reference = references.get(invoiceId);
            return {
              ...row,
              employee: actors.get(row.actorId),
              reference,
              invoiceId: reference ? invoiceId : undefined,
            };
          }),
          total,
          kinds: kinds.map((entry) => ({ kind: entry.kind, count: entry._count._all })),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  @Patch('products/:id') async product(
    @Req() r: Request,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const s = await this.actor(r, b, 'pharmacy.manage'),
      v = parse(c.productUpdate, body);
    parse(z.uuid(), id);
    checkUnits(v);
    return this.access.locked(b, async (tx) => {
      const old = await tx.pharmacyProduct.findFirst({
        where: { id, organizationId: s.organizationId, branchId: b },
      });
      if (!old) throw new NotFoundException();
      if (old.version !== v.version) throw new ConflictException('STALE_VERSION');
      if (old.unit !== v.unit)
        throw new ConflictException(
          'لا يمكن تغيير وحدة المخزون الأساسية؛ أضف وحدات أكبر بمعامل تحويل واضح.',
        );
      const { version, ...data } = v;
      const saved = await tx.pharmacyProduct.update({
        where: { id },
        data: { ...data, version: { increment: 1 } },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.product.updated', id, { branchId: b });
      return saved;
    });
  }
  @Get('counts') async countHistory(
    @Req() r: Request,
    @Param('branch') b: string,
    @Query('id') id?: string,
    @Query('summary') summary?: string,
  ) {
    const s = await this.actor(r, b, 'pharmacy.manage');
    return this.access.db.pharmacyCount.findMany({
      where: {
        organizationId: s.organizationId,
        branchId: b,
        id: id ? parse(z.uuid(), id) : undefined,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, createdAt: true, reason: true, lines: summary !== '1' },
      take: 50,
    });
  }
  @Post('counts') async count(
    @Req() r: Request,
    @Param('branch') b: string,
    @Body() body: unknown,
  ) {
    const s = await this.actor(r, b, 'pharmacy.manage'),
      v = parse(c.inventoryCount, body),
      hash = digest(JSON.stringify(v));
    return this.access.locked(b, async (tx) => {
      const prior = await tx.pharmacyCount.findUnique({
        where: { branchId_requestKey: { branchId: b, requestKey: v.requestKey } },
      });
      if (prior) {
        if (prior.requestHash !== hash) throw new ConflictException();
        return { id: prior.id };
      }
      const id = randomUUID();
      await finalizePharmacyDraft(tx, s, 'count', v.draft, id);
      // Validate the entire snapshot while holding the branch lock. New batches also
      // invalidate a full count, even if all submitted quantities still match.
      const scope = { organizationId: s.organizationId, branchId: b };
      const batches = await tx.pharmacyBatch.findMany({
        where: { ...scope, ...(!v.full ? { id: { in: v.lines.map((l) => l.batchId) } } : {}) },
        select: { id: true, quantity: true, productId: true, unitCost: true },
      });
      const byId = new Map(batches.map((batch) => [batch.id, batch]));
      if (v.full && batches.length !== v.lines.length)
        throw new ConflictException('تغيّرت قائمة التشغيلات. راجع الجرد الشامل قبل التسوية.');
      const changes: Prisma.PharmacyMovementCreateManyInput[] = [];
      for (const l of v.lines) {
        const batch = byId.get(l.batchId);
        if (!batch) throw new NotFoundException();
        if (batch.quantity !== l.expected)
          throw new ConflictException('تغيّر رصيد التشغيلة؛ أعد التحميل قبل التسوية.');
        if (l.counted !== l.expected)
          changes.push({
            ...scope,
            batchId: batch.id,
            productId: batch.productId,
            unitCost: batch.unitCost,
            quantity: l.counted - l.expected,
            balanceAfter: l.counted,
            kind: 'count',
            reason: v.reason,
            sourceId: id,
            actorId: s.user.id,
          });
      }
      // Avoid two database round trips per line on large counts. The movement log,
      // batch updates, draft finalization and count remain in a single transaction.
      if (changes.length) {
        const updated = await tx.$executeRaw`
          UPDATE "PharmacyBatch" b SET quantity = c.counted
          FROM jsonb_to_recordset(${JSON.stringify(v.lines)}::jsonb)
            AS c("batchId" uuid, expected integer, counted integer)
          WHERE b.id=c."batchId" AND b."organizationId"=${s.organizationId}::uuid
            AND b."branchId"=${b}::uuid AND b.quantity=c.expected AND c.counted<>c.expected`;
        if (updated !== changes.length) throw new ConflictException('تغيّر الرصيد أثناء الجرد.');
        await tx.pharmacyMovement.createMany({ data: changes });
      }
      await tx.pharmacyCount.create({
        data: {
          id,
          organizationId: s.organizationId,
          branchId: b,
          reason: v.reason,
          lines: v.lines,
          actorId: s.user.id,
          requestKey: v.requestKey,
          requestHash: hash,
        },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.inventory.counted', id, {
        branchId: b,
      });
      return { id };
    });
  }
  @Post('returns') async refund(
    @Req() r: Request,
    @Param('branch') b: string,
    @Body() body: unknown,
  ) {
    const s = await this.actor(r, b, 'pharmacy.manage'),
      v = parse(c.returnSchema, body),
      hash = digest(JSON.stringify(v));
    return this.access.locked(b, async (tx) => {
      const prior = await tx.pharmacyReturn.findUnique({
        where: { branchId_requestKey: { branchId: b, requestKey: v.requestKey } },
      });
      if (prior) {
        if (prior.kind === 'sale' && !s.can('pharmacy.sell') && !s.can('finance.manage'))
          throw new ForbiddenException();
        if (prior.requestHash !== hash) throw new ConflictException();
        return { id: prior.id, total: prior.total, refunded: prior.refunded };
      }
      const invoice = await tx.systemInvoice.findFirst({
        where: {
          id: v.invoiceId,
          organizationId: s.organizationId,
          branchId: b,
          kind: { in: ['sale', 'purchase'] },
        },
        include: { receipts: true },
      });
      if (!invoice) throw new NotFoundException();
      if (invoice.kind === 'sale' && !s.can('pharmacy.sell') && !s.can('finance.manage'))
        throw new ForbiddenException();
      if (v.day > baghdadDay() || v.day < invoice.day)
        throw new BadRequestException('Invalid return date');
      const existing = await tx.pharmacyReturn.findMany({
          where: { organizationId: s.organizationId, branchId: b, invoiceId: invoice.id },
        }),
        recorded = existing.flatMap((v) => v.lines as { lineId: string; quantity: number }[]),
        id = randomUUID();
      let total = 0,
        recoveredCost = 0;
      for (const l of v.lines) {
        const line = await tx.pharmacyInvoiceLine.findFirst({
          where: {
            id: l.lineId,
            invoiceId: invoice.id,
            organizationId: s.organizationId,
            branchId: b,
          },
        });
        if (!line)
          throw new BadRequestException(
            'الفاتورة القديمة لا تحتوي تخصيص تشغيلات موثقاً؛ لا يمكن تخمين مرتجعها.',
          );
        const returned = recorded
          .filter((v) => v.lineId === l.lineId)
          .reduce((n, v) => n + v.quantity, 0);
        if (returned + l.quantity > line.quantity)
          throw new ConflictException('Return exceeds original quantity');
        total = bounded(total + c.proratedPharmacyReturn({ ...line, returned }, l.quantity));
        let skip = returned * line.factor,
          remaining = l.quantity * line.factor;
        for (const allocation of parse(allocations, line.allocations)) {
          const offset = Math.min(skip, allocation.quantity);
          skip -= offset;
          const quantity = Math.min(remaining, allocation.quantity - offset);
          if (!quantity) continue;
          const batch = await tx.pharmacyBatch.findFirst({
            where: {
              id: allocation.batchId,
              productId: line.productId,
              organizationId: s.organizationId,
              branchId: b,
            },
          });
          if (!batch) throw new NotFoundException();
          if (
            invoice.kind === 'sale' &&
            v.disposition === 'restock' &&
            batch.expiresOn < baghdadDay()
          )
            throw new ConflictException('التشغيلة منتهية؛ اختر عدم إرجاعها للمخزون القابل للبيع.');
          const delta =
            invoice.kind === 'purchase' ? -quantity : v.disposition === 'restock' ? quantity : 0;
          await stockMovement(
            tx,
            s,
            batch,
            delta,
            invoice.kind === 'purchase' ? 'purchase_return' : 'sale_return',
            v.reason,
            id,
          );
          if (invoice.kind === 'sale' && v.disposition === 'restock')
            recoveredCost = bounded(recoveredCost + quantity * allocation.unitCost);
          remaining -= quantity;
        }
        if (remaining) throw new ConflictException('Stored batch allocation is incomplete');
      }
      const oldTotal = existing.reduce((n, v) => n + v.total, 0),
        oldRefunded = existing.reduce((n, v) => n + v.refunded, 0),
        paid = invoice.receipts.reduce((n, v) => n + v.amount, 0) - oldRefunded,
        newTotal = invoice.total - oldTotal - total,
        minRefund = Math.max(0, paid - newTotal),
        maxRefund = Math.min(total, paid);
      if (newTotal < 0 || v.refunded < minRefund || v.refunded > maxRefund)
        throw new BadRequestException(
          'المبلغ المسترد لا يطابق الرصيد: يجب تسوية الزيادة المقبوضة مع عدم رد أكثر من المدفوع.',
        );
      const saved = await tx.pharmacyReturn.create({
        data: {
          id,
          organizationId: s.organizationId,
          branchId: b,
          invoiceId: invoice.id,
          kind: invoice.kind,
          total,
          refunded: v.refunded,
          recoveredCost,
          disposition: v.disposition,
          day: v.day,
          method: v.method,
          reason: v.reason,
          lines: v.lines,
          actorId: s.user.id,
          shiftId: await activeShift(tx, s, v.method, v.day),
          requestKey: v.requestKey,
          requestHash: hash,
        },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.return.recorded', id, { branchId: b });
      return { id: saved.id, total: saved.total, refunded: saved.refunded };
    });
  }
  @Post('shifts') async open(@Req() r: Request, @Param('branch') b: string, @Body() body: unknown) {
    const s = await this.actor(r, b, 'pharmacy.sell'),
      v = parse(c.shiftOpen, body);
    return this.access.locked(b, async (tx) => {
      const old = await tx.pharmacyShift.findUnique({
        where: { branchId_requestKey: { branchId: b, requestKey: v.requestKey } },
      });
      if (old) {
        if (old.userId !== s.user.id || old.openingCash !== v.openingCash)
          throw new ConflictException();
        return old;
      }
      if (
        await tx.pharmacyShift.findFirst({
          where: { branchId: b, userId: s.user.id, closedAt: null },
        })
      )
        throw new ConflictException('لديك وردية مفتوحة.');
      const row = await tx.pharmacyShift.create({
        data: {
          organizationId: s.organizationId,
          branchId: b,
          userId: s.user.id,
          openingCash: v.openingCash,
          requestKey: v.requestKey,
        },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.shift.opened', row.id, {
        branchId: b,
      });
      return row;
    });
  }
  @Post('shifts/:id/close') async close(
    @Req() r: Request,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const s = await this.actor(r, b),
      v = parse(c.shiftClose, body);
    parse(z.uuid(), id);
    if (!s.can('pharmacy.sell') && !s.can('finance.manage')) throw new ForbiddenException();
    return this.access.locked(b, async (tx) => {
      const row = await tx.pharmacyShift.findFirst({
        where: { id, organizationId: s.organizationId, branchId: b },
      });
      if (!row) throw new NotFoundException();
      if (row.userId !== s.user.id && !s.can('finance.manage')) throw new ForbiddenException();
      if (row.closedAt) {
        if (row.countedCash !== v.countedCash || row.note !== v.note) throw new ConflictException();
        return row;
      }
      const expectedCash = await expectedShiftCash(tx, s, id),
        difference = v.countedCash - expectedCash;
      if (!Number.isSafeInteger(expectedCash) || Math.abs(expectedCash) > 1000000000)
        throw new BadRequestException('Shift amount exceeds supported limit');
      if (difference !== 0 && v.note.length < 3)
        throw new BadRequestException('اكتب سبب فرق الصندوق.');
      const saved = await tx.pharmacyShift.update({
        where: { id },
        data: {
          closedAt: new Date(),
          expectedCash,
          countedCash: v.countedCash,
          difference,
          note: v.note,
        },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.shift.closed', id, { branchId: b });
      return saved;
    });
  }
  @Post('expenses') async expense(
    @Req() r: Request,
    @Param('branch') b: string,
    @Body() body: unknown,
  ) {
    const s = await this.actor(r, b, 'finance.manage'),
      v = parse(c.systemExpense, body),
      hash = digest(JSON.stringify(v));
    return this.access.locked(b, async (tx) => {
      const old = await tx.systemExpense.findUnique({
        where: { branchId_requestKey: { branchId: b, requestKey: v.requestKey } },
      });
      if (old) {
        if (old.requestHash !== hash) throw new ConflictException();
        return old;
      }
      const row = await tx.systemExpense.create({
        data: {
          ...v,
          organizationId: s.organizationId,
          branchId: b,
          actorId: s.user.id,
          requestHash: hash,
        },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.expense.created', row.id, {
        branchId: b,
      });
      return row;
    });
  }
  @Post('expenses/:id/payments') async expensePayment(
    @Req() r: Request,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const s = await this.actor(r, b, 'finance.manage'),
      v = parse(c.expensePayment, body),
      hash = digest(JSON.stringify({ id, ...v }));
    parse(z.uuid(), id);
    if (v.paidOn > baghdadDay()) throw new BadRequestException('Future payment date');
    return this.access.locked(b, async (tx) => {
      const old = await tx.systemExpensePayment.findUnique({
        where: { branchId_requestKey: { branchId: b, requestKey: v.requestKey } },
      });
      if (old) {
        if (old.requestHash !== hash) throw new ConflictException();
        return old;
      }
      const expense = await tx.systemExpense.findFirst({
        where: { id, organizationId: s.organizationId, branchId: b, specialty: null },
      });
      if (!expense) throw new NotFoundException();
      const paid = await tx.systemExpensePayment.aggregate({
        where: { expenseId: id, branchId: b },
        _sum: { amount: true },
      });
      if (v.amount > expense.amount - (paid._sum.amount || 0))
        throw new ConflictException('Payment exceeds balance');
      const row = await tx.systemExpensePayment.create({
        data: {
          ...v,
          organizationId: s.organizationId,
          branchId: b,
          expenseId: id,
          actorId: s.user.id,
          shiftId: await activeShift(tx, s, v.method, v.paidOn),
          requestHash: hash,
        },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.expense.paid', row.id, {
        branchId: b,
      });
      return row;
    });
  }
}
