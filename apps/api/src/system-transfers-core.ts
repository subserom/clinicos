import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { SystemTransfer, User, Visit } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { asJson } from './medical-forms-core';
import { digest } from './security';
import { stableJson } from '../../../packages/contracts/src/clinical-documents';
import { connectionAudit, type Tx } from './system-connections-core';
export const transferHash = (v: unknown) => digest(stableJson(v));
export const visitScope = (v: Visit) => ({
  organizationId: v.organizationId,
  branchId: v.branchId,
  visitId: v.id,
  patientId: v.patientId,
});
export async function transferVisit(tx: Tx, row: SystemTransfer) {
  const v = await tx.visit.findFirst({
    where: {
      id: row.visitId,
      organizationId: row.sourceOrgId,
      branchId: row.sourceBranchId,
      patientId: row.patientId,
    },
  });
  if (!v) throw new NotFoundException();
  if (v.mentalHealth) throw new ForbiddenException('السجل مقيّد؛ الربط الخارجي غير متاح له.');
  return v;
}
export async function transferEvent(
  tx: Tx,
  row: SystemTransfer,
  actor: Pick<User, 'id'>,
  key: string,
  hash: string,
  action: string,
  incoming = false,
) {
  await tx.systemTransferEvent.create({
    data: {
      organizationId: incoming ? row.targetOrgId : row.sourceOrgId,
      branchId: incoming ? row.targetBranchId : row.sourceBranchId,
      transferId: row.id,
      actorId: actor.id,
      requestKey: key,
      requestHash: hash,
      action,
    },
  });
  await connectionAudit(tx, row, actor.id, 'transfer.' + action, row.id);
}
export async function replayTransfer(tx: Tx, row: SystemTransfer, key: string, hash: string) {
  const old = await tx.systemTransferEvent.findUnique({
    where: { transferId_requestKey: { transferId: row.id, requestKey: key } },
  });
  if (old && old.requestHash !== hash)
    throw new ConflictException('مفتاح الطلب استُخدم لعملية مختلفة.');
  return !!old;
}
export async function orderDispatched(
  tx: Tx,
  v: Visit,
  orderId: string,
  actor: Pick<User, 'id' | 'name'>,
  key: string,
  hash: string,
) {
  const order = await tx.clinicalOrder.findFirst({ where: { id: orderId, ...visitScope(v) } });
  if (!order || !['requested', 'sent'].includes(order.status))
    throw new ConflictException('اعتمد طلب الفحص قبل إرساله، أو حدّث حالته.');
  const next = await tx.clinicalOrder.update({
    where: { id: order.id },
    data: { status: 'sent', revision: { increment: 1 } },
  });
  await tx.clinicalOrderEvent.create({
    data: {
      ...visitScope(v),
      orderId,
      action: 'dispatched.connected',
      before: asJson({ status: order.status }),
      after: asJson({ status: next.status }),
      actorId: actor.id,
      actorName: actor.name,
      requestKey: key,
      requestHash: hash,
    },
  });
}
export async function connectedResult(
  tx: Tx,
  row: SystemTransfer,
  actor: Pick<User, 'id' | 'name'>,
  key: string,
  hash: string,
  text: string,
) {
  const v = await transferVisit(tx, row);
  const order = await tx.clinicalOrder.findFirst({ where: { ...visitScope(v), id: row.orderId! } });
  if (!order || !['requested', 'sent', 'result_received', 'reviewed'].includes(order.status))
    throw new ConflictException('طلب الطبيب ملغي أو غير متاح لاستلام نتيجة.');
  const result = await tx.clinicalOrderResult.create({
    data: {
      ...visitScope(v),
      orderId: order.id,
      text,
      comment: 'نتيجة معتمدة من الجهة المرتبطة — ' + row.reference,
      actorId: actor.id,
      actorName: actor.name,
    },
  });
  const next = await tx.clinicalOrder.update({
    where: { id: order.id },
    data: { status: 'result_received', revision: { increment: 1 } },
  });
  // Reuse the existing per-user result notification source: an actual stored result, never a synthetic alert.
  await tx.clinicalOrderEvent.create({
    data: {
      ...visitScope(v),
      orderId: order.id,
      action: 'result.received',
      before: asJson({ status: order.status }),
      after: asJson({ status: next.status, result: { id: result.id } }),
      actorId: actor.id,
      actorName: actor.name,
      requestKey: key,
      requestHash: hash,
    },
  });
  return result;
}
export function publicTransfer(
  row: SystemTransfer,
  names: { sourceName: string; targetName: string },
  clinical: boolean,
) {
  return {
    id: row.id,
    connectionId: row.connectionId,
    reference: row.reference,
    ...names,
    kind: row.kind,
    specialty: row.specialty,
    status: row.status,
    version: row.version,
    labRequestId: row.labRequestId,
    targetContactId: row.targetContactId,
    targetInvoiceId: row.targetInvoiceId,
    createdAt: row.createdAt,
    ...(clinical ? { payload: row.payload } : {}),
  };
}
export async function transferNames(tx: Tx, rows: SystemTransfer[]) {
  const branches = await tx.branch.findMany({
    where: { id: { in: [...new Set(rows.flatMap((r) => [r.sourceBranchId, r.targetBranchId]))] } },
    include: { organization: { select: { name: true } } },
  });
  const name = (id: string) => {
    const b = branches.find((b) => b.id === id);
    return b ? b.organization.name + ' — ' + b.name : 'جهة محفوظة';
  };
  return (row: SystemTransfer) => ({
    sourceName: name(row.sourceBranchId),
    targetName: name(row.targetBranchId),
  });
}
export const transferReference = () => 'REF-' + randomUUID();
