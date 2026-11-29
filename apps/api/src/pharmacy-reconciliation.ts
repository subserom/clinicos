import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Req,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { SpecialistController } from './specialist-controller';
import { ClinicService, audit, parse } from './service';
import { digest } from './security';
import { bounded, type SpecialistActor, type Tx } from './pharmacy-core';
import {
  reconciliationMapping,
  reconciliationPost,
  type ReconciliationMapping,
  type ReconciliationPreview,
} from '../../../packages/contracts/src/pharmacy-reconciliation';

const integer = z.number().int().min(0).max(1000000000);
const originalLines = z
  .array(
    z.object({
      name: z.string().min(1).max(500),
      quantity: integer.refine((v) => v > 0),
      price: integer,
      productId: z.uuid().optional(),
      unit: z.string().optional(),
      factor: integer.optional(),
      baseQuantity: integer.optional(),
      batch: z.string().optional(),
    }),
  )
  .min(1)
  .max(100);

async function preview(
  tx: Tx,
  s: SpecialistActor,
  v: ReconciliationMapping,
): Promise<ReconciliationPreview> {
  const scope = { organizationId: s.organizationId, branchId: s.branchId };
  const invoice = await tx.systemInvoice.findFirst({
    where: { ...scope, id: v.invoiceId, specialty: null, kind: { in: ['sale', 'purchase'] } },
  });
  if (!invoice) throw new NotFoundException();
  if (
    (await tx.pharmacyInvoiceLine.count({ where: { ...scope, invoiceId: invoice.id } })) ||
    (await tx.pharmacyReturn.count({ where: { ...scope, invoiceId: invoice.id } }))
  )
    throw new ConflictException('الفاتورة موثقة أو لها مرتجع؛ لا يمكن استبدال سجلها.');
  const parsed = originalLines.safeParse(invoice.lines);
  if (!parsed.success)
    throw new BadRequestException(
      'بنية الفاتورة القديمة غير مكتملة. يبقى أصلها محفوظاً بدون تسوية.',
    );
  const originals = parsed.data;
  if (
    bounded(originals.reduce((sum, l) => sum + bounded(l.quantity * l.price), 0)) !==
      invoice.total ||
    v.lines.length !== originals.length ||
    v.lines.some((l) => l.position >= originals.length)
  )
    throw new BadRequestException('يجب مطابقة جميع سطور الفاتورة ومجموعها الأصلي.');
  const lines: ReconciliationPreview['lines'] = [];
  for (const l of [...v.lines].sort((a, b) => a.position - b.position)) {
    const original = originals[l.position];
    const product = await tx.pharmacyProduct.findFirst({ where: { ...scope, id: l.productId } });
    if (!product) throw new NotFoundException();
    const baseQuantity = bounded(original.quantity * l.factor);
    if (
      (original.productId && original.productId !== product.id) ||
      (original.unit !== undefined && original.unit !== l.unitLabel) ||
      (original.factor !== undefined && original.factor !== l.factor) ||
      (original.baseQuantity !== undefined && original.baseQuantity !== baseQuantity) ||
      bounded(l.allocations.reduce((n, a) => n + a.quantity, 0)) !== baseQuantity
    )
      throw new BadRequestException('الوحدة والتشغيلات يجب أن تطابق الكمية وبيانات السطر الأصلي.');
    const allocations: ReconciliationPreview['lines'][number]['allocations'] = [];
    for (const allocation of [...l.allocations].sort((a, b) =>
      a.batchId.localeCompare(b.batchId),
    )) {
      const batch = await tx.pharmacyBatch.findFirst({
        where: { ...scope, id: allocation.batchId, productId: product.id },
      });
      if (!batch) throw new NotFoundException();
      if (
        (original.batch !== undefined && original.batch !== batch.batch) ||
        (invoice.kind === 'purchase' && bounded(batch.unitCost * l.factor) !== original.price)
      )
        throw new BadRequestException('تشغيلة الشراء وكلفتها يجب أن تطابقا الفاتورة الأصلية.');
      allocations.push({
        batchId: batch.id,
        batch: batch.batch,
        quantity: allocation.quantity,
        unitCost: batch.unitCost,
      });
    }
    const cost = bounded(allocations.reduce((n, a) => n + bounded(a.quantity * a.unitCost), 0));
    lines.push({
      position: l.position,
      originalName: original.name,
      productName: product.name,
      quantity: original.quantity,
      unitLabel: l.unitLabel,
      factor: l.factor,
      unitPrice: original.price,
      cost,
      allocations,
    });
  }
  const result = {
    reference: invoice.reference,
    kind: invoice.kind,
    total: invoice.total,
    cost: bounded(lines.reduce((n, l) => n + l.cost, 0)),
    lines,
  };
  // The fingerprint covers the original, selected identities, evidence reference and live costs.
  const previewHash = digest(JSON.stringify({ invoice, mapping: v, result }));
  return { ...result, previewHash };
}

@Controller('api/specialist/PharmaOS/:branch/operations/reconciliations')
export class PharmacyReconciliationController {
  private access: SpecialistController;
  constructor(@Inject(ClinicService) foundation: ClinicService) {
    this.access = new SpecialistController(foundation);
  }
  private async owner(r: Request, branch: string) {
    const s = await this.access.scope(r, 'PharmaOS', branch, undefined);
    if (s.member.role.systemKey !== 'owner') throw new ForbiddenException();
    return s;
  }
  @Get() async history(@Req() r: Request, @Param('branch') branch: string) {
    const s = await this.owner(r, branch);
    return this.access.db.pharmacyReconciliation.findMany({
      where: { organizationId: s.organizationId, branchId: branch },
      select: {
        id: true,
        invoiceId: true,
        actorId: true,
        sourceReference: true,
        reason: true,
        previewHash: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }
  @Post('preview') async review(
    @Req() r: Request,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.owner(r, branch),
      v = parse(reconciliationMapping, body);
    return this.access.locked(branch, (tx) => preview(tx, s, v));
  }
  @Post() async post(@Req() r: Request, @Param('branch') branch: string, @Body() body: unknown) {
    const s = await this.owner(r, branch),
      v = parse(reconciliationPost, body);
    // Strip the posting envelope; use the same exact mapping for preview and confirmation.
    const { requestKey, previewHash, confirmed: _confirmed, ...mapping } = v;
    const requestHash = digest(JSON.stringify({ mapping, previewHash }));
    return this.access.locked(branch, async (tx) => {
      const previous = await tx.pharmacyReconciliation.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey } },
      });
      if (previous) {
        if (previous.organizationId !== s.organizationId || previous.requestHash !== requestHash)
          throw new ConflictException('مفتاح الطلب استُخدم لعملية مختلفة.');
        return { id: previous.id, invoiceId: previous.invoiceId };
      }
      const reviewed = await preview(tx, s, mapping);
      if (reviewed.previewHash !== previewHash)
        throw new ConflictException('تغيّرت بيانات المطابقة. أعد المعاينة قبل التأكيد.');
      for (const l of reviewed.lines) {
        const mapped = mapping.lines.find((m) => m.position === l.position)!;
        await tx.pharmacyInvoiceLine.create({
          data: {
            organizationId: s.organizationId,
            branchId: branch,
            invoiceId: mapping.invoiceId,
            productId: mapped.productId,
            position: l.position,
            quantity: l.quantity,
            unitLabel: l.unitLabel,
            factor: l.factor,
            unitPrice: l.unitPrice,
            cost: l.cost,
            allocations: l.allocations.map(({ batchId, quantity, unitCost }) => ({
              batchId,
              quantity,
              unitCost,
            })),
          },
        });
      }
      const row = await tx.pharmacyReconciliation.create({
        data: {
          organizationId: s.organizationId,
          branchId: branch,
          invoiceId: mapping.invoiceId,
          actorId: s.user.id,
          sourceReference: mapping.sourceReference,
          reason: mapping.reason,
          requestKey,
          requestHash,
          previewHash,
        },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.invoice.reconciled', row.id, {
        branchId: branch,
      });
      return { id: row.id, invoiceId: row.invoiceId };
    });
  }
}
