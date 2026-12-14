import { ForbiddenException } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { subscriptionState, type systems } from '../../../packages/contracts/src/platform';
import { vetEntryPermissions, vetSystem } from '../../../packages/contracts/src/vet';
export async function tenantAccess(db: PrismaClient, organizationId: string) {
  const org = await db.organization.findUnique({ where: { id: organizationId } });
  if (!org?.accessEnabled)
    throw new ForbiddenException({
      code: 'ACCESS_STOPPED',
      message: 'Organization access is suspended',
    });
  const periods = await effectivePeriods(
    db,
    await db.platformPeriod.findMany({ where: { organizationId } }),
  );
  if (periods.length && !['active', 'trial'].includes(subscriptionState(periods)))
    throw new ForbiddenException({
      code: 'SUBSCRIPTION_INACTIVE',
      message: 'Subscription not active',
    });
  return org;
}
export async function systemAccess(
  db: PrismaClient,
  userId: string,
  system: (typeof systems)[number],
  specialty?: string,
) {
  const memberships = await db.membership.findMany({
    where: {
      userId,
      active: true,
      organization: { system },
      ...(system === vetSystem
        ? { role: { permissions: { hasEvery: [...vetEntryPermissions] } } }
        : {}),
    },
    include: { organization: true },
  });
  for (const m of memberships) {
    try {
      await tenantAccess(db, m.organizationId);
    } catch {
      continue;
    }
    if (
      system === 'LabOS' &&
      (!specialty ||
        !m.organization.labSpecialties.includes(specialty) ||
        !m.labScopes.includes(specialty))
    )
      continue;
    if (
      system === vetSystem &&
      !(await db.branch.count({
        where: {
          organizationId: m.organizationId,
          clinicActive: true,
          vetProfile: { isNot: null },
          ...(m.organizationWide ? {} : { memberships: { some: { membershipId: m.id } } }),
        },
      }))
    )
      continue;
    return {
      organizationId: m.organizationId,
      system,
      specialty,
      ready: true,
    };
  }
  throw new ForbiddenException({
    code: 'SYSTEM_ACCESS',
    message: 'Selected system or specialty is not authorized; choose another selection',
  });
}

export async function effectivePeriods<T extends { id: string; endsOn: string | null }>(
  db: Pick<PrismaClient, 'platformPeriodEnd'>,
  rows: T[],
): Promise<T[]> {
  const closed = await db.platformPeriodEnd.findMany({
    where: { periodId: { in: rows.map((r) => r.id) } },
  });
  return rows.map((row) => ({
    ...row,
    endsOn: closed.find((c) => c.periodId === row.id)?.endsOn || row.endsOn,
  }));
}
