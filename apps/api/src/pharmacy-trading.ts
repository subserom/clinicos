import { scheduleProductImages } from './pharmacy-product-image';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { SpecialistController } from './specialist-controller';
import { parse, audit } from './service';
import { digest } from './security';
import {
  purchaseSchema,
  saleSchema,
  stockIntakeSchema,
} from '../../../packages/contracts/src/specialist';
import { distributeInvoiceDiscount } from '../../../packages/contracts/src/pharmacy-operations';
import { finalizePharmacyDraft } from './pharmacy-drafts';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import {
  activeShift,
  bounded,
  checkUnits,
  stockMovement,
  unitFor,
  type SpecialistActor,
} from './pharmacy-core';
export class PharmacyTrading {
  constructor(private controller: SpecialistController) {}
  async purchase(s: SpecialistActor, body: unknown, transaction?: Prisma.TransactionClient) {
    const input = parse(purchaseSchema, body),
      hash = digest(JSON.stringify(input));
    const save = async (tx: Prisma.TransactionClient) => {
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
    };
    return transaction ? save(transaction) : this.controller.locked(s.branchId, save);
  }
  async intake(s: SpecialistActor, body: unknown) {
    const created: Parameters<typeof scheduleProductImages>[1] = [];
    const input = parse(stockIntakeSchema, body);
    const requestHash = digest(JSON.stringify(input));
    const result = await this.controller.locked(s.branchId, async (tx) => {
      const scope = { organizationId: s.organizationId, branchId: s.branchId };
      const key = { branchId: s.branchId, requestKey: input.requestKey };
      const previous = await tx.pharmacyStockIntake.findUnique({
        where: { branchId_requestKey: key },
      });
      if (previous) {
        if (previous.requestHash !== requestHash)
          throw new ConflictException('سبق استخدام طلب الحفظ.');
        return previous;
      }
      const lines = [];
      for (const [index, line] of input.lines.entries()) {
        const { product: definition, productId, ...details } = line;
        let product = productId
          ? await tx.pharmacyProduct.findFirst({ where: { ...scope, id: productId } })
          : null;
        if (definition) {
          const normalize = (value: string) =>
            value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
          const candidates = await tx.pharmacyProduct.findMany({
            where: {
              ...scope,
              OR: [
                { name: { equals: definition.name, mode: 'insensitive' } },
                ...(definition.barcode ? [{ barcode: definition.barcode }] : []),
              ],
            },
          });
          const same = (candidate: (typeof candidates)[number]) =>
            (['name', 'scientificName', 'strength', 'form', 'size', 'category'] as const).every(
              (field) => normalize(candidate[field]) === normalize(definition[field]),
            );
          const barcodeMatch = candidates.find(
            (candidate) => candidate.barcode === definition.barcode,
          );
          if (barcodeMatch && !same(barcodeMatch))
            throw new ConflictException('الباركود مرتبط بصنف بمواصفات مختلفة.');
          const matches = candidates.filter(same);
          product = barcodeMatch ?? (matches.length === 1 ? matches[0] : null);
          if (
            matches.length &&
            (!product || (definition.barcode && product.barcode !== definition.barcode))
          )
            throw new ConflictException('يوجد صنف مطابق. اختره من نتائج البحث وراجع الباركود.');
          if (!product) {
            checkUnits(definition);
            product = await tx.pharmacyProduct.create({
              data: {
                ...scope,
                ...definition,
                barcode: definition.barcode || 'INT-' + randomUUID(),
              },
            });
            created.push(product);
            await audit(tx, s.organizationId, s.user.id, 'pharmacy.product.created', product.id);
          }
        }
        if (!product) throw new ForbiddenException();
        if (!product.active || (line.version !== undefined && line.version !== product.version))
          throw new ConflictException('راجع حالة الصنف ووحداته ثم أعد المحاولة.');
        const unit = unitFor(product, line.unit);
        const batch = line.batch || 'INT-' + input.requestKey + '-' + (index + 1);
        if (input.purchase) {
          if (line.unitCost === undefined)
            throw new BadRequestException('أدخل تكلفة الشراء لكل بند.');
          lines.push({ ...details, productId: product.id, batch, unitCost: line.unitCost });
        } else {
          if (line.bonus || line.discount)
            throw new BadRequestException('البونص والخصم متاحان لفاتورة الشراء.');
          const stock = await tx.pharmacyBatch.create({
            data: {
              ...scope,
              productId: product.id,
              batch,
              expiresOn: line.expiresOn,
              quantity: 0,
              unitCost: line.unitCost ?? 0,
              costKnown: line.unitCost !== undefined,
            },
          });
          await stockMovement(
            tx,
            s,
            stock,
            bounded(line.quantity * unit.factor),
            'opening',
            'رصيد افتتاحي',
            input.requestKey,
          );
        }
      }
      let invoiceId: string | undefined;
      if (input.purchase) {
        const { channel, representative, newSupplier, ...purchase } = input.purchase;
        const contactId = newSupplier
          ? (
              await tx.systemContact.create({
                data: {
                  ...scope,
                  ...newSupplier,
                  kind: 'supplier',
                  representative,
                  supplierType: channel === 'direct' ? 'دايركت من الشركة' : 'مذخر',
                },
              })
            ).id
          : purchase.contactId;
        const invoice = await this.purchase(
          s,
          {
            ...purchase,
            contactId,
            requestKey: input.requestKey,
            lines,
            notes: [channel === 'direct' ? 'دايركت من الشركة' : 'عن طريق المذخر', representative]
              .filter(Boolean)
              .join('، '),
          },
          tx,
        );
        invoiceId = invoice.id;
      }
      const row = await tx.pharmacyStockIntake.create({
        data: { ...scope, ...key, requestHash, invoiceId },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.stock.intake', input.requestKey, {
        branchId: s.branchId,
      });
      return row;
    });
    scheduleProductImages(this.controller.db, created);
    return result;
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
          ...(allocations.some(
            (allocation) =>
              p.batches.find((batch) => batch.id === allocation.batchId)?.costKnown === false,
          )
            ? { costKnown: false }
            : {}),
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
