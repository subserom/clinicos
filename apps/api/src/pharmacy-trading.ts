import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { SpecialistController } from './specialist-controller';
import { parse, audit } from './service';
import { digest } from './security';
import { purchaseSchema, saleSchema } from '../../../packages/contracts/src/specialist';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import {
  activeShift,
  bounded,
  stockMovement,
  unitFor,
  type SpecialistActor,
} from './pharmacy-core';
export class PharmacyTrading {
  constructor(private controller: SpecialistController) {}
  async purchase(s: SpecialistActor, body: unknown) {
    const input = parse(purchaseSchema, body),
      hash = digest(JSON.stringify(input));
    return this.controller.locked(s.branchId, async (tx) => {
      const old = await tx.systemInvoice.findUnique({
        where: { branchId_requestKey: { branchId: s.branchId, requestKey: input.requestKey } },
      });
      const legacy = {
        contactId: input.contactId,
        requestKey: input.requestKey,
        paid: input.paid,
        day: input.day,
        lines: input.lines.map(({ unit, version, ...v }) => v),
      };
      if (old) {
        if (
          old.kind !== 'purchase' ||
          (old.requestHash !== hash &&
            !(
              input.method === 'cash' &&
              input.lines.every((v) => !v.unit && v.version === undefined) &&
              old.requestHash === digest(JSON.stringify(legacy))
            ))
        )
          throw new ConflictException();
        return old;
      }
      if (input.day > baghdadDay()) throw new BadRequestException('Future purchase date');
      const contact = await tx.systemContact.findFirst({
        where: {
          id: input.contactId,
          organizationId: s.organizationId,
          branchId: s.branchId,
          kind: 'supplier',
        },
      });
      if (!contact) throw new ForbiddenException();
      const invoiceId = randomUUID(),
        lines: Record<string, unknown>[] = [],
        costs: Prisma.PharmacyInvoiceLineCreateManyInput[] = [];
      let total = 0;
      for (const line of input.lines) {
        const p = await tx.pharmacyProduct.findFirst({
          where: { id: line.productId, organizationId: s.organizationId, branchId: s.branchId },
        });
        if (!p) throw new ForbiddenException();
        if (line.version !== undefined && line.version !== p.version)
          throw new ConflictException('تغيّر إعداد الصنف؛ حدّث البيانات وراجع السعر والوحدة.');
        if (!p.active) throw new ConflictException('Product is archived');
        if (line.expiresOn < baghdadDay()) throw new BadRequestException('Expired batch');
        const unit = unitFor(p, line.unit),
          quantity = bounded(line.quantity * unit.factor),
          price = bounded(line.unitCost * unit.factor),
          cost = bounded(quantity * line.unitCost);
        total = bounded(total + cost);
        const batch = await tx.pharmacyBatch.create({
            data: {
              organizationId: s.organizationId,
              branchId: s.branchId,
              productId: p.id,
              batch: line.batch,
              expiresOn: line.expiresOn,
              quantity: 0,
              unitCost: line.unitCost,
            },
          }),
          id = randomUUID();
        await stockMovement(tx, s, batch, quantity, 'purchase', 'شراء موثق', invoiceId);
        lines.push({
          id,
          productId: p.id,
          name: p.name,
          quantity: line.quantity,
          price,
          batch: line.batch,
          unit: unit.label,
          factor: unit.factor,
          baseQuantity: quantity,
        });
        costs.push({
          id,
          organizationId: s.organizationId,
          branchId: s.branchId,
          invoiceId,
          productId: p.id,
          position: costs.length,
          quantity: line.quantity,
          unitLabel: unit.label,
          factor: unit.factor,
          unitPrice: price,
          cost,
          allocations: [{ batchId: batch.id, quantity, unitCost: line.unitCost }],
        });
      }
      if (input.paid > total) throw new BadRequestException('Payment exceeds total');
      const row = await tx.systemInvoice.create({
        data: {
          id: invoiceId,
          organizationId: s.organizationId,
          branchId: s.branchId,
          contactId: input.contactId,
          kind: 'purchase',
          reference: 'PUR-' + invoiceId.slice(0, 8),
          total,
          day: input.day,
          lines: lines as Prisma.InputJsonValue,
          requestKey: input.requestKey,
          requestHash: hash,
        },
      });
      await tx.pharmacyInvoiceLine.createMany({ data: costs });
      if (input.paid)
        await tx.systemReceipt.create({
          data: {
            organizationId: s.organizationId,
            branchId: s.branchId,
            invoiceId,
            amount: input.paid,
            day: input.day,
            method: input.method,
            actorId: s.user.id,
            shiftId: await activeShift(tx, s, input.method, input.day),
            requestKey: input.requestKey,
          },
        });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.purchase.created', invoiceId, {
        branchId: s.branchId,
      });
      return row;
    });
  }
  async sale(s: SpecialistActor, body: unknown) {
    const input = parse(saleSchema, body),
      hash = digest(JSON.stringify(input));
    return this.controller.locked(s.branchId, async (tx) => {
      const old = await tx.systemInvoice.findUnique({
          where: { branchId_requestKey: { branchId: s.branchId, requestKey: input.requestKey } },
        }),
        legacy = {
          contactId: input.contactId,
          requestKey: input.requestKey,
          paid: input.paid,
          lines: input.lines.map(({ unit, version, ...v }) => v),
        };
      if (old) {
        if (
          old.kind !== 'sale' ||
          (old.requestHash !== hash &&
            !(
              input.method === 'cash' &&
              input.lines.every((v) => !v.unit && v.version === undefined) &&
              old.requestHash === digest(JSON.stringify(legacy))
            ))
        )
          throw new ConflictException();
        return old;
      }
      // Consume the held basket within the same transaction as the sale.
      // On stock, price or payment failure the deletion rolls back.
      if (input.heldSaleId) {
        const consumed = await tx.pharmacyHeldSale.deleteMany({
          where: {
            id: input.heldSaleId,
            organizationId: s.organizationId,
            branchId: s.branchId,
          },
        });
        if (consumed.count !== 1)
          throw new ConflictException('الفاتورة المعلّقة لم تعد متاحة؛ حدّث القائمة.');
      }
      if (
        input.contactId &&
        !(await tx.systemContact.findFirst({
          where: {
            id: input.contactId,
            organizationId: s.organizationId,
            branchId: s.branchId,
            kind: 'customer',
          },
        }))
      )
        throw new ForbiddenException();
      const invoiceId = randomUUID(),
        lines: Record<string, unknown>[] = [],
        costs: Prisma.PharmacyInvoiceLineCreateManyInput[] = [];
      let total = 0;
      const today = baghdadDay();
      for (const line of input.lines) {
        const p = await tx.pharmacyProduct.findFirst({
          where: { id: line.productId, organizationId: s.organizationId, branchId: s.branchId },
          include: {
            batches: {
              where: { expiresOn: { gte: today }, quantity: { gt: 0 } },
              orderBy: [{ expiresOn: 'asc' }, { id: 'asc' }],
            },
          },
        });
        if (!p) throw new ForbiddenException();
        if (line.version !== undefined && line.version !== p.version)
          throw new ConflictException('تغيّر إعداد الصنف؛ حدّث البيانات وراجع السعر والوحدة.');
        if (!p.active) throw new ConflictException('Product is archived');
        const unit = unitFor(p, line.unit),
          quantity = bounded(line.quantity * unit.factor);
        if (p.batches.reduce((n, b) => n + b.quantity, 0) < quantity)
          throw new ConflictException('INSUFFICIENT_STOCK');
        total = bounded(total + bounded(unit.price * line.quantity));
        let remaining = quantity,
          cost = 0;
        const allocations: { batchId: string; quantity: number; unitCost: number }[] = [];
        for (const batch of p.batches) {
          const n = Math.min(remaining, batch.quantity);
          if (!n) break;
          await stockMovement(tx, s, batch, -n, 'sale', 'صرف فعلي من تشغيلة', invoiceId);
          remaining -= n;
          cost = bounded(cost + n * batch.unitCost);
          allocations.push({ batchId: batch.id, quantity: n, unitCost: batch.unitCost });
        }
        const id = randomUUID();
        lines.push({
          id,
          productId: p.id,
          name: p.name,
          quantity: line.quantity,
          price: unit.price,
          unit: unit.label,
          factor: unit.factor,
          baseQuantity: quantity,
        });
        costs.push({
          id,
          organizationId: s.organizationId,
          branchId: s.branchId,
          invoiceId,
          productId: p.id,
          position: costs.length,
          quantity: line.quantity,
          unitLabel: unit.label,
          factor: unit.factor,
          unitPrice: unit.price,
          cost,
          allocations,
        });
      }
      if (input.paid > total || (input.paid < total && !input.contactId))
        throw new BadRequestException('Credit sale requires customer');
      const row = await tx.systemInvoice.create({
        data: {
          id: invoiceId,
          organizationId: s.organizationId,
          branchId: s.branchId,
          contactId: input.contactId,
          kind: 'sale',
          reference: 'INV-' + invoiceId.slice(0, 8),
          total,
          day: today,
          lines: lines as Prisma.InputJsonValue,
          requestKey: input.requestKey,
          requestHash: hash,
        },
      });
      await tx.pharmacyInvoiceLine.createMany({ data: costs });
      if (input.paid)
        await tx.systemReceipt.create({
          data: {
            organizationId: s.organizationId,
            branchId: s.branchId,
            invoiceId,
            amount: input.paid,
            day: today,
            method: input.method,
            actorId: s.user.id,
            shiftId: await activeShift(tx, s, input.method, today),
            requestKey: input.requestKey,
          },
        });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.sale.created', invoiceId, {
        branchId: s.branchId,
      });
      return row;
    });
  }
}
