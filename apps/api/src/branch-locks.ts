import type { Prisma } from '@prisma/client';
import { NotFoundException } from '@nestjs/common';

/** Match ClinicalService/ComplexController: complex organizations first, then branches.
 * Standalone organizations retain branch-only serialization. Non-key complex
 * locks coordinate writers while leaving implicit organization FK reads available.
 */
export async function lockBranchScopes(tx: Prisma.TransactionClient, branchIds: string[]) {
  const ids = [...new Set(branchIds)].sort();
  const branches = await tx.branch.findMany({
    where: { id: { in: ids } },
    select: { organizationId: true, organization: { select: { system: true } } },
  });
  if (branches.length !== ids.length) throw new NotFoundException();
  const complexOrgs = [
    ...new Set(
      branches.filter((b) => b.organization.system === 'ClinicOS+').map((b) => b.organizationId),
    ),
  ].sort();
  for (const org of complexOrgs)
    await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${org}::uuid FOR NO KEY UPDATE`;
  for (const branch of ids)
    await tx.$queryRaw`SELECT id FROM "Branch" WHERE id=${branch}::uuid FOR UPDATE`;
}
