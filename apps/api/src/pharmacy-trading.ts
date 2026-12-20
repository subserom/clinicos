import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { SpecialistController } from './specialist-controller';
import { parse, audit } from './service';
import { digest } from './security';
import { purchaseSchema, saleSchema } from '../../../packages/contracts/src/specialist';
import { distributeInvoiceDiscount } from '../../../packages/contracts/src/pharmacy-operations';
import { finalizePharmacyDraft } from './pharmacy-drafts';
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
              !input.draft &&
              !input.receivedOn &&
              !input.supplierReference &&
              !input.notes &&
              !input.discount &&
              input.lines.every(
                (v) => !v.unit && v.version === undefined && !v.bonus && !v.discount,
              ) &&
              old.requestHash === digest(JSON.stringify(legacy))
            ))
        )
          throw new ConflictException();
        return old;
      }
      const today = baghdadDay(),
        receivedOn = input.receivedOn || input.day;
      if (receivedOn > today || input.day > receivedOn)
        throw new BadRequestException('تاريخ الاستلام غير صالح.');
      const scope = { organizationId: s.organizationId, branchId: s.branchId };
      const contact = await tx.systemContact.findFirst({
        where: { ...scope, id: input.contactId, kind: 'supplier' },
      });
      if (!contact) throw new ForbiddenException();

      const invoiceId = randomUUID(),
        lines: Record<string, unknown>[] = [],
        costs: Prisma.PharmacyInvoiceLineCreateManyInput[] = [];
      await finalizePharmacyDraft(tx, s, 'purchase', input.draft, invoiceId);
      const productIds = [...new Set(input.lines.map((line) => line.productId))];
      const products = new Map(
        (
          await tx.pharmacyProduct.findMany({
            where: { ...scope, id: { in: productIds } },
          })
        ).map((product) => [product.id, product]),
      );
      const prepared = input.lines.map((line) => {
        const product = products.get(line.productId);
        if (!product) throw new ForbiddenException();
        if (line.version !== undefined && line.version !== product.version)
          throw new ConflictException('تغيّر إعداد الصنف؛ حدّث البيانات وراجع السعر والوحدة.');
        if (!product.active) throw new ConflictException('الصنف مؤرشف.');
        if (line.expiresOn < today) throw new BadRequestException('لا يمكن استلام تشغيلة منتهية.');
        const unit = unitFor(product, line.unit);
        const price = bounded(line.unitCost * unit.factor);
        const gross = bounded(line.quantity * price);
        const net = gross - (line.discount || 0);
        if (net < 0) throw new BadRequestException('خصم السطر يتجاوز قيمته.');
        const delivered = line.quantity + (line.bonus || 0);
        return {
          line,
          product,
          unit,
          price,
          net,
          delivered,
          quantity: bounded(delivered * unit.factor),
        };
      });
      const subtotal = bounded(prepared.reduce((sum, row) => sum + row.net, 0));
      const discount = input.discount || 0;
      if (discount > subtotal) throw new BadRequestException('خصم الفاتورة يتجاوز مجموعها.');
      const total = subtotal - discount;
      if (input.paid > total) throw new BadRequestException('المبلغ المدفوع يتجاوز الصافي.');
      const distribution = distributeInvoiceDiscount(
        prepared.map((row) => row.net),
        discount,
      );
      for (const [position, item] of prepared.entries()) {
        const { line, product, unit, price, net, delivered, quantity } = item;
        const cost = net - distribution[position];
        const baseCost = Math.floor(cost / quantity);
        const remainder = cost % quantity;
        // Separate cost layers of the same labeled lot preserve the exact IQD total under FEFO.
        const layers = [
          { quantity: quantity - remainder, unitCost: baseCost },
          { quantity: remainder, unitCost: baseCost + 1 },
        ];
        const allocations: { batchId: string; quantity: number; unitCost: number }[] = [];
        for (const layer of layers.filter((row) => row.quantity > 0)) {
          const batch = await tx.pharmacyBatch.create({
            data: {
              ...scope,
              productId: product.id,
              batch: line.batch,
              expiresOn: line.expiresOn,
              quantity: 0,
              unitCost: layer.unitCost,
            },
          });
          await stockMovement(tx, s, batch, layer.quantity, 'purchase', 'شراء موثق', invoiceId);
          allocations.push({ batchId: batch.id, ...layer });
        }
        const id = randomUUID();
        lines.push({
          id,
          productId: product.id,
          name: product.name,
          quantity: line.quantity,
          price,
          total: cost,
          batch: line.batch,
          unit: unit.label,
          factor: unit.factor,
          baseQuantity: quantity,
          bonus: line.bonus || 0,
          lineDiscount: line.discount || 0,
          invoiceDiscount: distribution[position],
        });
        costs.push({
          ...scope,
          id,
          invoiceId,
          productId: product.id,
          position,
          quantity: delivered,
          unitLabel: unit.label,
          factor: unit.factor,
          unitPrice: price,
          cost,
          netTotal: cost,
          allocations,
        });
      }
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
          receivedOn: input.receivedOn || null,
          supplierReference: input.supplierReference || null,
          notes: input.notes || null,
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
            day: receivedOn,
            method: input.method,
            actorId: s.user.id,
            shiftId: await activeShift(tx, s, input.method, receivedOn),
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
      discount = input.discount || 0,
      hash = digest(JSON.stringify(input));
    if (discount && !s.can('pharmacy.manage')) throw new ForbiddenException();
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
              !discount &&
              !input.heldSaleId &&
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
            version: input.heldSaleVersion,
            organizationId: s.organizationId,
            branchId: s.branchId,
          },
        });
        if (consumed.count !== 1)
          throw new ConflictException(
            'تغيّرت الفاتورة المعلّقة أو أُغلقت. افتح النسخة الحالية من قائمة الفواتير.',
          );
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
      if (discount > total) throw new BadRequestException('الخصم أكبر من إجمالي الفاتورة.');
      if (discount) {
        const gross = costs.map((line) => line.unitPrice * line.quantity);
        const distribution = distributeInvoiceDiscount(gross, discount);
        costs.forEach((line, index) => {
          line.netTotal = gross[index] - distribution[index];
          lines[index].total = line.netTotal;
          lines[index].invoiceDiscount = distribution[index];
        });
        total -= discount;
      }
      if (input.paid > total || (input.paid < total && !input.contactId))
        throw new BadRequestException(
          'البيع الآجل يتطلب اختيار عميل، والمقبوض لا يتجاوز الإجمالي.',
        );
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
        ...(discount ? { discount } : {}),
      });
      return row;
    });
  }
}
