import type { Prisma } from '@prisma/client';
import { ForbiddenException } from '@nestjs/common';
import { selectedVisits, visibleVisits, type ReportScope } from './clinic-reporting-core';
import { baghdadDay, dayStart, addDays } from '../../../packages/config/src/clinic-time';
import type {
  OperationalReport,
  ReportFilter,
  ReportOptions,
} from '../../../packages/contracts/src/clinic-reports';

export async function reportOptions(
  tx: Prisma.TransactionClient,
  s: ReportScope,
): Promise<ReportOptions> {
  const [visits, members, profile] = await Promise.all([
    tx.visit.findMany({
      where: visibleVisits(s),
      select: { doctorId: true, doctorName: true, serviceName: true },
    }),
    tx.membership.findMany({
      where: {
        organizationId: s.org,
        active: true,
        role: { permissions: { has: 'clinical.manage' } },
        OR: [{ organizationWide: true }, { branches: { some: { branchId: s.branch } } }],
      },
      select: { user: { select: { id: true, name: true } } },
    }),
    tx.clinicProfile.findUnique({ where: { branchId: s.branch }, select: { services: true } }),
  ]);
  const doctors = new Map(visits.map((v) => [v.doctorId, { id: v.doctorId, name: v.doctorName }]));
  for (const m of members) doctors.set(m.user.id, m.user);
  const configured = Array.isArray(profile?.services)
    ? profile.services.flatMap((v) =>
        v && typeof v === 'object' && !Array.isArray(v) && typeof v.name === 'string'
          ? [v.name]
          : [],
      )
    : [];
  return {
    doctors: [...doctors.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar')),
    services: [
      ...new Set([...configured, ...visits.map((v) => v.serviceName)].filter(Boolean)),
    ].sort(),
  };
}
export async function operationalReport(
  tx: Prisma.TransactionClient,
  s: ReportScope,
  q: ReportFilter,
  kind: 'followups' | 'inventory',
): Promise<OperationalReport> {
  if (kind === 'followups') {
    if (!s.permissions.includes('clinical.manage')) throw new ForbiddenException();
    const rows = await tx.followUp.findMany({
      where: {
        organizationId: s.org,
        branchId: s.branch,
        visit: selectedVisits(s, q),
        OR: [
          { requestedDay: { gte: q.from, lte: q.to } },
          {
            requestedDay: null,
            createdAt: { gte: dayStart(q.from), lt: dayStart(addDays(q.to, 1)) },
          },
        ],
      },
      include: {
        patient: { select: { name: true } },
        visit: { select: { doctorName: true, serviceName: true } },
      },
      orderBy: [{ requestedDay: 'asc' }, { id: 'asc' }],
    });
    return {
      kind,
      columns: [
        'المريض',
        'الطبيب',
        'الخدمة',
        'يوم المتابعة المطلوب',
        'الفترة المطلوبة',
        'حالة التنسيق',
        'مرجع المتابعة',
      ],
      rows: rows.map((r) => [
        r.patient.name,
        r.visit.doctorName,
        r.visit.serviceName,
        r.requestedDay,
        r.period,
        r.bookedQueueId ? 'محجوزة' : 'بانتظار التنسيق',
        r.id,
      ]),
      note: 'الفترة تخص يوم المتابعة المطلوب؛ عند غيابه تستعمل يوم إنشاء المتابعة بتوقيت بغداد. طريقة الدفع لا تصفّي المتابعات. بقية فلاتر الزيارة تخص الزيارة الأصلية، مع تطبيق صلاحيات الطب النفسي.',
    };
  }
  if (!s.permissions.includes('finance.manage')) throw new ForbiddenException();
  const items = await tx.inventoryItem.findMany({
    where: { organizationId: s.org, branchId: s.branch },
    orderBy: { name: 'asc' },
  });
  const uses = await tx.visitMaterial.groupBy({
    by: ['itemId'],
    where: {
      branchId: s.branch,
      visit: {
        AND: [
          selectedVisits(s, q),
          { completedAt: { gte: dayStart(q.from), lt: dayStart(addDays(q.to, 1)) } },
        ],
      },
    },
    _sum: { quantity: true },
  });
  const totals = new Map(uses.map((v) => [v.itemId, v._sum.quantity || 0]));
  return {
    kind,
    columns: [
      'المادة',
      'الرصيد الحالي',
      'الاستهلاك في الفترة',
      'كلفة الوحدة الحالية د.ع',
      'حد التنبيه',
      'الصلاحية',
      'الحالة',
      'مرجع المادة',
    ],
    rows: items.map((i) => [
      i.name,
      i.quantity,
      totals.get(i.id) || 0,
      i.unitCost,
      i.lowThreshold,
      i.expiresOn,
      i.expiresOn && i.expiresOn < baghdadDay()
        ? 'منتهي'
        : i.quantity <= i.lowThreshold
          ? 'مخزون منخفض'
          : 'متوفر',
      i.id,
    ]),
    note: 'التواريخ والطبيب والخدمة ونوع وحالة الزيارة تصفّي الاستهلاك الفعلي عند إكمال الزيارة. الرصيد والكلفة والصلاحية حالية للفرع وليست إعادة بناء لرصيد تاريخي. طريقة الدفع لا تصفّي المخزون. الاستهلاك المقيّد يُستبعد حسب الصلاحيات.',
  };
}
