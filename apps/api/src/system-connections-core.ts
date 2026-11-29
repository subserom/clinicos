import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PrismaClient, Prisma } from '@prisma/client';
import type { Request } from 'express';
import { z } from 'zod';
import { authenticate } from './security';
import { tenantAccess } from './system-access';
import { parse, audit } from './service';
import { lockBranchScopes } from './branch-locks';
export type Tx = Prisma.TransactionClient;
export async function connectionActor(
  db: PrismaClient,
  req: Request,
  org: string,
  branch: string,
  owner = false,
) {
  parse(z.uuid(), org);
  parse(z.uuid(), branch);
  const user = await authenticate(db, req),
    tenant = await tenantAccess(db, org);
  if (user.platformAdmin) throw new ForbiddenException();
  const member = await db.membership.findUnique({
    where: { organizationId_userId: { organizationId: org, userId: user.id } },
    include: { role: true, branches: true },
  });
  if (
    !member?.active ||
    (!member.organizationWide && !member.branches.some((b) => b.branchId === branch)) ||
    (owner
      ? member.role.systemKey !== 'owner'
      : !member.role.permissions.includes('workspace.view') && member.role.systemKey !== 'owner')
  )
    throw new ForbiddenException();
  const location = await db.branch.findFirst({
    where: { id: branch, organizationId: org, clinicActive: true },
    select: { id: true, name: true },
  });
  if (!location) throw new NotFoundException();
  return { user, member, tenant, branch: location };
}
export async function lockConnections<T>(
  db: PrismaClient,
  branches: string[],
  fn: (tx: Tx) => Promise<T>,
) {
  return db.$transaction(
    async (tx) => {
      await lockBranchScopes(tx, branches);
      return fn(tx);
    },
    { maxWait: 10000, timeout: 20000 },
  );
}
export async function connectionAudit(
  tx: Tx,
  row: { sourceOrgId: string; sourceBranchId: string; targetOrgId: string; targetBranchId: string },
  actorId: string,
  action: string,
  target: string,
) {
  await audit(tx, row.sourceOrgId, actorId, action, target, { branchId: row.sourceBranchId });
  if (row.targetOrgId !== row.sourceOrgId || row.targetBranchId !== row.sourceBranchId)
    await audit(tx, row.targetOrgId, actorId, action, target, { branchId: row.targetBranchId });
}
export async function activeConnection(tx: Tx, id: string) {
  const c = await tx.systemConnection.findUnique({ where: { id } });
  if (!c?.active) throw new ForbiddenException('الربط متوقف. لا يمكن إرسال بيانات جديدة.');
  const source = await tenantAccess(tx as PrismaClient, c.sourceOrgId),
    target = await tenantAccess(tx as PrismaClient, c.targetOrgId);
  if (
    !['ClinicOS', 'ClinicOS+'].includes(source.system) ||
    ![c.kind === 'lab' ? 'LabOS' : 'PharmaOS', 'ClinicOS+'].includes(target.system)
  )
    throw new ForbiddenException();
  const destination = await tx.organization.findUniqueOrThrow({
    where: { id: c.targetOrgId },
    select: { labSpecialties: true },
  });
  if (
    c.kind === 'lab' &&
    target.system === 'LabOS' &&
    !destination.labSpecialties.includes(c.specialty)
  )
    throw new ForbiddenException();
  if (
    target.system === 'ClinicOS+' &&
    !(await tx.complexDestination.count({
      where: {
        organizationId: c.targetOrgId,
        branchId: c.targetBranchId,
        active: true,
        kind: c.kind === 'pharmacy' ? 'pharmacy' : c.specialty,
      },
    }))
  )
    throw new ForbiddenException();
  if (
    source.system === 'ClinicOS+' &&
    !(await tx.complexDestination.count({
      where: {
        organizationId: c.sourceOrgId,
        branchId: c.sourceBranchId,
        active: true,
        kind: 'doctor',
      },
    }))
  )
    throw new ForbiddenException();
  const branches = await tx.branch.count({
    where: { id: { in: [c.sourceBranchId, c.targetBranchId] }, clinicActive: true },
  });
  if (branches !== 2) throw new ForbiddenException();
  return c;
}
