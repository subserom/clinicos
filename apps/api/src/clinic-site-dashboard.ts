import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import { daySchema } from '../../../packages/contracts/src/clinic';
import { methods, reportQuery } from '../../../packages/contracts/src/clinic-reports';
import {
  clinicSections,
  comparisonMetrics,
  comparisonPermission,
  type ClinicDashboard,
  type ClinicDashboardSite,
} from '../../../packages/contracts/src/clinic-sites';
import { cashRows, clinicalActivity, financialSummary } from './clinic-reporting-core';
import { csvCell } from './clinic-report-csv';
import { audit, parse } from './service';
import type { ClinicalService } from './clinic-service';

type Member = {
  organizationId: string;
  userId: string;
  organizationWide: boolean;
  branches: { branchId: string }[];
  role: { systemKey: string | null; permissions: string[] };
  organization: { name: string; branches: { id: string; name: string; address: string }[] };
};

const querySchema = z
  .strictObject({
    section: z.enum(clinicSections),
    branches: z
      .string()
      .max(16000)
      .transform((v) => v.split(','))
      .pipe(z.array(z.uuid()).max(400))
      .optional(),
    day: daySchema.optional(),
    from: daySchema.optional(),
    to: daySchema.optional(),
    kind: z.enum(['all', 'receipt', 'expense_payment']).default('all'),
    metric: z.enum(comparisonMetrics).default('completed'),
    format: z.enum(['json', 'csv']).default('json'),
  })
  .refine((q) => q.format === 'json' || q.section === 'accounts' || q.section === 'reports');

export async function clinicDashboard(
  clinical: ClinicalService,
  req: Request,
  members: Member[],
  query: unknown,
): Promise<ClinicDashboard | string> {
  const q = parse(querySchema, query);
  const today = baghdadDay();
  const filter = parse(reportQuery, { from: q.from ?? today, to: q.to ?? today });
  const permission = {
    sites: null,
    schedule: 'queue.manage',
    accounts: 'finance.manage',
    reports: comparisonPermission(q.metric),
    team: 'staff.manage',
  }[q.section];
  const available = members.flatMap((m) => {
    if (permission && !m.role.permissions.includes(permission)) return [];
    return m.organization.branches
      .filter((b) => m.organizationWide || m.branches.some((grant) => grant.branchId === b.id))
      .map((b) => ({
        member: m,
        site: {
          id: b.id,
          org: m.organizationId,
          name: b.name,
          address: b.address,
          organizationName: m.organization.name,
        },
      }));
  });
  if (q.branches?.some((id) => !available.some(({ site }) => site.id === id)))
    throw new ForbiddenException();
  const selected = available.filter(({ site }) => !q.branches || q.branches.includes(site.id));
  const data: ClinicDashboard = {
    sites: available.map(({ site }) => site),
    today: [],
    schedules: [],
    accounts: [],
    comparison: [],
    team: [],
  };
  const db = clinical.db;
  if (q.section === 'sites') {
    data.today = await Promise.all(
      selected.map(async ({ member, site }) => {
        if (!member.role.permissions.includes('queue.manage'))
          return { ...site, waiting: null, bookings: null, completed: null };
        const counts = await db.queueEntry.groupBy({
          by: ['status'],
          where: { organizationId: site.org, branchId: site.id, day: today },
          _count: true,
        });
        return {
          ...site,
          waiting: counts.find((r) => r.status === 'arrived')?._count ?? 0,
          bookings: counts.reduce((sum, row) => sum + row._count, 0),
          completed: counts.find((r) => r.status === 'completed')?._count ?? 0,
        };
      }),
    );
  }
  if (q.section === 'schedule') {
    data.schedules = await Promise.all(
      selected.map(async ({ site }) => {
        const queue = await clinical.queue(req, site.org, site.id, q.day ?? today);
        return {
          ...site,
          current: queue.current?.number ?? null,
          next: queue.next?.number ?? null,
          waiting: queue.rows.filter((r) => r.status === 'arrived').length,
          rows: queue.rows.map((r) => ({
            id: r.id,
            name: r.patient.name,
            number: r.number,
            time: r.appointmentTime,
            status: r.status,
          })),
        };
      }),
    );
  }
  if (q.section === 'accounts' || q.section === 'reports') {
    await db.$transaction(
      async (tx) => {
        for (const { member, site } of selected) {
          const scope = { org: site.org, branch: site.id, permissions: member.role.permissions };
          if (q.section === 'accounts') {
            const summary = await financialSummary(tx, scope, filter);
            const rows = await cashRows(tx, scope, filter);
            data.accounts.push({
              ...site,
              ...summary,
              rows: rows.filter((r) => q.kind === 'all' || q.kind === r.kind),
            });
          } else {
            let value: number;
            if (permission === 'queue.manage') {
              value = await tx.queueEntry.count({
                where: {
                  organizationId: site.org,
                  branchId: site.id,
                  day: { gte: filter.from, lte: filter.to },
                  ...(q.metric === 'cancelled'
                    ? { status: 'cancelled' }
                    : q.metric === 'noShow'
                      ? { status: 'no_show' }
                      : {}),
                },
              });
            } else if (permission === 'clinical.manage') {
              const activity = await clinicalActivity(tx, scope, filter);
              value =
                q.metric === 'completed'
                  ? activity.completedVisits
                  : q.metric === 'newPatients'
                    ? activity.newPatients
                    : activity.returningPatients;
            } else {
              const summary = await financialSummary(tx, scope, filter);
              value =
                q.metric === 'received'
                  ? summary.received
                  : q.metric === 'paid'
                    ? summary.paid
                    : q.metric === 'patientDebt'
                      ? summary.patientDebt
                      : summary.net;
            }
            data.comparison.push({ ...site, value });
          }
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30000 },
    );
  }
  if (q.section === 'team') {
    for (const org of new Set(selected.map(({ site }) => site.org))) {
      const locations = selected.filter(({ site }) => site.org === org);
      const ids = locations.map(({ site }) => site.id);
      const member = locations[0].member;
      const owner = member.role.systemKey === 'owner' && member.organizationWide;
      const staff = await db.membership.findMany({
        where: {
          organizationId: org,
          ...(owner && !q.branches
            ? {}
            : {
                OR: [{ organizationWide: true }, { branches: { some: { branchId: { in: ids } } } }],
              }),
        },
        select: {
          id: true,
          active: true,
          organizationWide: true,
          roleId: true,
          role: { select: { name: true, systemKey: true } },
          user: { select: { name: true, active: true } },
          branches: { select: { branchId: true } },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      data.team.push(
        ...staff.map((s) => ({
          org,
          id: s.id,
          name: s.user.name,
          roleId: s.roleId,
          roleName: s.role.name,
          active: s.active && s.user.active,
          branchIds: s.organizationWide
            ? ids
            : ids.filter((id) => s.branches.some((b) => b.branchId === id)),
          editable: owner && s.role.systemKey !== 'owner',
        })),
      );
    }
  }
  if (q.format === 'json') return data;

  const label = (s: ClinicDashboardSite) => s.name + ' — ' + (s.address || s.organizationName);
  const rows =
    q.section === 'accounts'
      ? [
          ['التاريخ', 'العيادة', 'النوع', 'البيان', 'المبلغ د.ع', 'طريقة الدفع', 'المرجع'],
          ...data.accounts.flatMap((site) =>
            site.rows.map((r) => [
              r.day,
              label(site),
              r.kind === 'receipt' ? 'قبض' : 'دفع مصروف',
              r.label,
              r.amount,
              methods[r.method],
              r.referenceId,
            ]),
          ),
        ]
      : [
          ['العيادة', 'المؤشر', 'من', 'إلى', 'القيمة'],
          ...data.comparison.map((s) => [label(s), q.metric, filter.from, filter.to, s.value]),
        ];
  for (const { member, site } of selected)
    await audit(db, site.org, member.userId, 'clinic.report.exported', site.id, {
      branchId: site.id,
    });
  return '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
