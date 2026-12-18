import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { SpecialistActor } from './pharmacy-core';

export async function finalizePharmacyDraft(
  tx: Prisma.TransactionClient,
  actor: SpecialistActor,
  kind: 'count' | 'purchase',
  draft: { id: string; version: number } | undefined,
  finalizedId: string,
) {
  if (!draft) return;
  const result = await tx.pharmacyOperationDraft.updateMany({
    where: {
      ...draft,
      organizationId: actor.organizationId,
      branchId: actor.branchId,
      kind,
      finalizedId: null,
    },
    data: { finalizedId, version: { increment: 1 } },
  });
  if (result.count !== 1) throw new ConflictException('تغيّرت المسودة أو اعتُمدت مسبقًا.');
}
