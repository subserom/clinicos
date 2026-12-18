import type { PrismaClient } from '@prisma/client';
import { addDays, baghdadDay } from '../../../packages/config/src/clinic-time';
import {
  pharmacySettingsDefaults,
  type PharmacyAlert,
} from '../../../packages/contracts/src/specialist';

type BranchScope = { organizationId: string; branchId: string };

export async function activePharmacyAlerts(db: PrismaClient, where: BranchScope) {
  const policy =
    (await db.pharmacyBranchSettings.findUnique({
      where: { organizationId_branchId: where },
      select: { lowStockAlerts: true, expiryAlertDays: true },
    })) ?? pharmacySettingsDefaults;
  if (!policy.lowStockAlerts && policy.expiryAlertDays === 0) return [];
  const today = baghdadDay();
  const soon = addDays(today, policy.expiryAlertDays);
  const products = await db.pharmacyProduct.findMany({
    where: { ...where, active: true },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      unit: true,
      lowThreshold: true,
      batches: {
        where: { quantity: { gt: 0 } },
        orderBy: { expiresOn: 'asc' },
        select: { id: true, batch: true, expiresOn: true, quantity: true },
      },
    },
  });
  const alerts: Omit<PharmacyAlert, 'read' | 'archived'>[] = [];
  for (const product of products) {
    const base = { product: product.name, unit: product.unit };
    const sellable = product.batches
      .filter((batch) => batch.expiresOn >= today)
      .reduce((sum, batch) => sum + batch.quantity, 0);
    if (policy.lowStockAlerts && sellable <= product.lowThreshold) {
      alerts.push({
        ...base,
        key: `stock:${product.id}:${today}`,
        kind: 'stock',
        remaining: sellable,
      });
    }
    if (policy.expiryAlertDays > 0) {
      for (const batch of product.batches.filter((lot) => lot.expiresOn <= soon)) {
        const phase = batch.expiresOn < today ? 'expired' : 'upcoming';
        alerts.push({
          ...base,
          key: `expiry:${batch.id}:${batch.expiresOn}:${phase}`,
          kind: 'expiry',
          remaining: batch.quantity,
          batch: batch.batch,
          expiresOn: batch.expiresOn,
        });
      }
    }
  }
  return alerts;
}
