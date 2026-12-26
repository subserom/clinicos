import { contact } from './clinic-contact';
import type { Request } from 'express';
import type { ClinicalService } from './clinic-service';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ForbiddenException } from '@nestjs/common';
import { parse } from './service';
import * as c from '../../../packages/contracts/src/clinic';
import {
  financialSummary,
  receiptFilter,
  visibleVisits,
  clinicalActivity,
  readReport,
} from './clinic-reporting-core';
import { reportQuery } from '../../../packages/contracts/src/clinic-reports';
import { baghdadDay, addDays, dayStart, isOpenDay } from '../../../packages/config/src/clinic-time';
export class ClinicSummaryService {
  constructor(private clinical: ClinicalService) {}
  async finance(req: Request, org: string, branch: string, query: unknown) {
    const actor = await this.clinical.scope(req, org, branch, 'finance.manage');
    const q = parse(
      z
        .object({
          receiptId: z.uuid().optional(),
          expenseId: z.uuid().optional(),
          shiftDay: c.daySchema.optional(),
          method: z.enum(['all', 'cash', 'card', 'transfer', 'unrecorded']).default('all'),
          from: c.daySchema,
          to: c.daySchema,
          page: z.coerce.number().int().min(1).max(10000).default(1),
          ledger: z.enum(['revenue', 'expenses', 'payroll', 'inventory']).default('revenue'),
        })
        .refine((v) => v.from <= v.to),
      query,
    );
    const financialScope = {
      org,
      branch,
      permissions:
        actor.system === 'ClinicOS'
          ? actor.member.role.permissions
          : ['clinical.manage', 'clinical.mental.read'],
    };
    return this.clinical.db.$transaction(
      async (tx) => {
        const [payments, expenses, visits, inventory, staff] = await Promise.all([
          tx.clinicPayment.findMany({
            where: { ...receiptFilter(financialScope, q), id: q.receiptId },
            include: {
              visit: {
                select: {
                  id: true,
                  queue: { select: { id: true, day: true, number: true, appointmentTime: true } },
                  patient: { select: contact },
                },
              },
            },
            orderBy: [{ receivedOn: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
            skip: (q.page - 1) * 50,
            take: 50,
          }),
          tx.clinicExpense.findMany({
            where: {
              branchId: branch,
              payments: q.expenseId ? { some: { id: q.expenseId } } : undefined,
              ...(q.ledger === 'payroll' ? { category: 'salary' } : {}),
            },
            include: { payments: { orderBy: { paidOn: 'desc' } } },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: (q.page - 1) * 50,
            take: 50,
          }),
          tx.visit.findMany({
            where: { ...visibleVisits(financialScope), completedAt: { not: null } },
            select: {
              id: true,
              fee: true,
              discount: true,
              patient: { select: contact },
              completedDay: true,
              materials: { select: { quantity: true, unitCost: true } },
              payments: { select: { amount: true } },
              queue: {
                select: {
                  id: true,
                  day: true,
                  number: true,
                  appointmentTime: true,
                  consultationPaymentMethod: true,
                },
              },
            },
            orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
            skip: (q.page - 1) * 50,
            take: 50,
          }),
          tx.inventoryItem.findMany({
            where: { branchId: branch },
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
            skip: (q.page - 1) * 50,
            take: 50,
          }),
          tx.membership.findMany({
            where: {
              organizationId: org,
              active: true,
              OR: [{ organizationWide: true }, { branches: { some: { branchId: branch } } }],
            },
            select: { user: { select: { id: true, name: true } } },
            take: 200,
          }),
        ]);
        const summary = await financialSummary(tx, financialScope, q);
        const shift = q.shiftDay
          ? await tx.clinicPayment.groupBy({
              by: ['method'],
              where: receiptFilter(financialScope, {
                from: q.shiftDay,
                to: q.shiftDay,
                method: 'all',
              }),
              _sum: { amount: true },
            })
          : undefined;
        return {
          ...summary,
          filters: { from: q.from, to: q.to, method: q.method },
          payments,
          shift: shift?.map(({ method, _sum }) => ({ method, amount: _sum.amount ?? 0 })),
          expenses,
          visits,
          inventory,
          staff: staff.map((m) => m.user),
          clinic: {
            ...(await this.clinical.config(branch, tx)),
            name: actor.branch.name || actor.branch.organization.name,
          },
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30000 },
    );
  }
  async overview(req: Request, org: string, branch: string, period: unknown) {
    const actor = await this.clinical.scope(req, org, branch, 'clinical.manage');
    if (actor.system === 'ClinicOS') return this.clinicOverview(req, org, branch, period, actor);
    if (period && typeof period === 'object') period = (period as { days?: unknown }).days;
    const days = parse(
      z.coerce.number().pipe(z.union([z.literal(1), z.literal(7), z.literal(30)])),
      period || 7,
    );
    const today = baghdadDay(),
      from = addDays(today, 1 - days),
      previousFrom = addDays(from, -days),
      month = today.slice(0, 7) + '-01';
    const [queue, completed, newPatients, allPatients, drafts, followUps, trend, previous, unique] =
      await Promise.all([
        this.clinical.queue(req, org, branch, today),
        this.clinical.db.visit.count({ where: { branchId: branch, completedDay: today } }),
        this.clinical.db.patient.count({
          where: {
            branchId: branch,
            createdAt: { gte: dayStart(today), lt: dayStart(addDays(today, 1)) },
          },
        }),
        this.clinical.db.patient.count({ where: { branchId: branch } }),
        this.clinical.db.visit.count({ where: { branchId: branch, completedAt: null } }),
        this.clinical.db.followUp.count({
          where: {
            branchId: branch,
            bookedQueueId: null,
            OR: [{ requestedDay: { lte: today } }, { requestedDay: null }],
          },
        }),
        this.clinical.db.visit.groupBy({
          by: ['completedDay'],
          where: { branchId: branch, completedDay: { gte: from, lte: today } },
          _count: true,
        }),
        this.clinical.db.visit.count({
          where: { branchId: branch, completedDay: { gte: previousFrom, lt: from } },
        }),
        this.clinical.db.visit.groupBy({
          by: ['patientId'],
          where: { branchId: branch, completedDay: { gte: from, lte: today } },
        }),
      ]);
    const profile = await this.clinical.config(branch);
    let nextAvailable: string | null = null;
    const counts = await this.clinical.db.queueEntry.groupBy({
      by: ['day'],
      where: {
        branchId: branch,
        day: { gte: today, lte: addDays(today, 365) },
        status: { notIn: ['cancelled', 'no_show'] },
      },
      _count: true,
    });
    for (let i = 0; i <= 365; i++) {
      const day = addDays(today, i);
      if (
        isOpenDay(day, profile.workdays, profile.holidays) &&
        (counts.find((c) => c.day === day)?._count || 0) < profile.capacity
      ) {
        nextAvailable = day;
        break;
      }
    }
    const financeAllowed = actor.member.role.permissions.includes('finance.manage');
    const totals = financeAllowed
      ? await this.clinical.db.clinicPayment.groupBy({
          by: ['receivedOn'],
          where: { branchId: branch, receivedOn: { gte: month < from ? month : from, lte: today } },
          _sum: { amount: true },
        })
      : [];
    return {
      today,
      bookings: queue.rows.length,
      waiting: queue.rows.filter((q) => q.status === 'arrived').length,
      completed,
      newPatients,
      allPatients,
      drafts,
      followUps,
      cancelled: queue.rows.filter((q) => q.status === 'cancelled').length,
      noShow: queue.rows.filter((q) => q.status === 'no_show').length,
      longestWaitMinutes: Math.max(
        0,
        ...queue.rows
          .filter((q) => q.status === 'arrived')
          .map((q) => Math.floor((Date.now() - (q.arrivedAt?.getTime() || Date.now())) / 60000)),
      ),
      queue: queue.rows.filter((q) => q.status === 'arrived').slice(0, 8),
      nextAvailable,
      previous,
      uniquePatients: unique.length,
      performance: Array.from({ length: days }, (_, i) => {
        const day = addDays(from, i);
        return {
          day,
          visits: trend.find((t) => t.completedDay === day)?._count || 0,
          received: financeAllowed
            ? totals.find((t) => t.receivedOn === day)?._sum.amount || 0
            : null,
        };
      }),
      receivedToday: financeAllowed
        ? totals.find((t) => t.receivedOn === today)?._sum.amount || 0
        : null,
      receivedMonth: financeAllowed
        ? totals.filter((t) => t.receivedOn >= month).reduce((n, t) => n + (t._sum.amount || 0), 0)
        : null,
    };
  }
  private async clinicOverview(
    req: Request,
    org: string,
    branch: string,
    input: unknown,
    actor: Awaited<ReturnType<ClinicalService['scope']>>,
  ) {
    if (actor.user.platformAdmin) throw new ForbiddenException();
    const args = parse(
      z.strictObject({
        days: z.coerce
          .number()
          .pipe(z.union([z.literal(1), z.literal(7), z.literal(30)]))
          .default(7),
        from: c.daySchema.optional(),
        to: c.daySchema.optional(),
        method: z.enum(['all', 'cash', 'card', 'transfer', 'unrecorded']).default('all'),
        doctorId: reportQuery.shape.doctorId,
        serviceName: reportQuery.shape.serviceName,
        visitType: reportQuery.shape.visitType,
        visitStatus: reportQuery.shape.visitStatus,
      }),
      input && typeof input === 'object' ? input : { days: input || 7 },
    );
    const today = baghdadDay(),
      q = parse(reportQuery, {
        from: args.from || addDays(today, 1 - args.days),
        to: args.to || today,
        method: args.method,
        doctorId: args.doctorId,
        serviceName: args.serviceName,
        visitType: args.visitType,
        visitStatus: args.visitStatus,
      }),
      profile = await this.clinical.config(branch),
      scope = { org, branch, permissions: actor.member.role.permissions };
    const [queue, report, allPatients, availability, previous, todayActivity, drafts, followUps] =
      await Promise.all([
        this.clinical.queue(req, org, branch, today),
        this.clinical.db.$transaction((tx) => readReport(tx, scope, q), {
          isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
          timeout: 30000,
        }),
        this.clinical.db.patient.count({ where: { organizationId: org, branchId: branch } }),
        this.clinical.db.queueEntry.groupBy({
          by: ['day'],
          where: {
            branchId: branch,
            day: { gte: today, lte: addDays(today, 365) },
            status: { notIn: ['cancelled', 'no_show'] },
          },
          _count: true,
        }),
        this.clinical.db.visit.count({
          where: {
            ...visibleVisits(scope),
            completedAt: {
              gte: dayStart(
                addDays(
                  q.from,
                  -(Math.round((Date.parse(q.to) - Date.parse(q.from)) / 86400000) + 1),
                ),
              ),
              lt: dayStart(q.from),
            },
          },
        }),
        clinicalActivity(this.clinical.db, scope, { from: today, to: today }),
        this.clinical.db.visit.count({ where: { ...visibleVisits(scope), completedAt: null } }),
        this.clinical.db.followUp.count({
          where: {
            branchId: branch,
            bookedQueueId: null,
            visit: visibleVisits(scope),
            OR: [{ requestedDay: { lte: today } }, { requestedDay: null }],
          },
        }),
      ]);
    let nextAvailable: string | null = null;
    for (let i = 0; i <= 365; i++) {
      const day = addDays(today, i);
      if (
        isOpenDay(day, profile.workdays, profile.holidays) &&
        (availability.find((r) => r.day === day)?._count || 0) < profile.capacity
      ) {
        nextAvailable = day;
        break;
      }
    }
    const canFinance = actor.member.role.permissions.includes('finance.manage'),
      [todayCash, monthCash] = canFinance
        ? await Promise.all([
            this.clinical.db.clinicPayment.aggregate({
              where: receiptFilter(scope, { ...q, from: today, to: today }),
              _sum: { amount: true },
            }),
            this.clinical.db.clinicPayment.aggregate({
              where: receiptFilter(scope, { ...q, from: today.slice(0, 7) + '-01', to: today }),
              _sum: { amount: true },
            }),
          ])
        : [null, null];
    return {
      report,
      today,
      bookings: queue.rows.length,
      waiting: queue.rows.filter((r) => r.status === 'arrived').length,
      completed: todayActivity.completedVisits,
      newPatients: todayActivity.newPatients,
      allPatients,
      drafts,
      followUps,
      cancelled: queue.rows.filter((r) => r.status === 'cancelled').length,
      noShow: queue.rows.filter((r) => r.status === 'no_show').length,
      longestWaitMinutes: Math.max(
        0,
        ...queue.rows
          .filter((r) => r.status === 'arrived')
          .map((r) => Math.floor((Date.now() - (r.arrivedAt?.getTime() || Date.now())) / 60000)),
      ),
      queue: queue.rows.filter((r) => r.status === 'arrived').slice(0, 8),
      nextAvailable,
      previous,
      uniquePatients: report.activity?.uniquePatients || 0,
      performance: report.daily.map((d) => ({
        day: d.day,
        visits: d.visits || 0,
        received: d.received,
      })),
      receivedToday: todayCash ? todayCash._sum.amount || 0 : null,
      receivedMonth: monthCash ? monthCash._sum.amount || 0 : null,
    };
  }
}
