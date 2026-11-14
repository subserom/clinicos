import type { Prisma } from '@prisma/client';
import type { SpecialistController } from './specialist-controller';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { productSchema } from '../../../packages/contracts/src/specialist';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
export type SpecialistActor = Awaited<ReturnType<SpecialistController['scope']>>;
export type Tx = Prisma.TransactionClient;
export function bounded(value: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 1000000000)
    throw new BadRequestException('Amount exceeds supported limit');
  return value;
}
export function checkUnits(p: { unit: string; units: unknown }) {
  const units = productSchema.shape.units.parse(p.units);
  if (
    new Set(units.map((u) => u.label)).size !== units.length ||
    units.some((u) => u.label === p.unit)
  )
    throw new BadRequestException('Unit labels must be unique and different from the base unit');
  return units;
}
export function unitFor(p: { unit: string; price: number; units: unknown }, requested?: string) {
  if (!requested || requested === p.unit) return { label: p.unit, factor: 1, price: p.price };
  const u = checkUnits(p).find((v) => v.label === requested);
  if (!u) throw new BadRequestException('Unknown product unit');
  return u;
}
export async function activeShift(tx: Tx, s: SpecialistActor, method: string, day: string) {
  if (method !== 'cash' || day !== baghdadDay()) return null;
  return (
    (
      await tx.pharmacyShift.findFirst({
        where: {
          organizationId: s.organizationId,
          branchId: s.branchId,
          userId: s.user.id,
          closedAt: null,
        },
        select: { id: true },
      })
    )?.id || null
  );
}
export async function stockMovement(
  tx: Tx,
  s: SpecialistActor,
  batch: { id: string; productId: string; quantity: number; unitCost: number },
  delta: number,
  kind: string,
  reason: string,
  sourceId: string,
) {
  const balanceAfter = batch.quantity + delta;
  if (balanceAfter < 0 || !Number.isSafeInteger(balanceAfter) || balanceAfter > 1000000000)
    throw new ConflictException('INSUFFICIENT_STOCK');
  await tx.pharmacyBatch.update({ where: { id: batch.id }, data: { quantity: balanceAfter } });
  await tx.pharmacyMovement.create({
    data: {
      organizationId: s.organizationId,
      branchId: s.branchId,
      batchId: batch.id,
      productId: batch.productId,
      quantity: delta,
      balanceAfter,
      unitCost: batch.unitCost,
      kind,
      reason,
      sourceId,
      actorId: s.user.id,
    },
  });
}
export async function invoiceReturns(tx: Tx, branch: string, invoiceId: string) {
  const v = await tx.pharmacyReturn.aggregate({
    where: { branchId: branch, invoiceId },
    _sum: { total: true, refunded: true },
  });
  return { returnedTotal: v._sum.total || 0, refundedTotal: v._sum.refunded || 0 };
}
