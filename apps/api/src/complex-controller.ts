import { complexSlot, validateComplexSchedule } from './complex-schedules';
import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Req,
  Query,
  Inject,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ClinicService, parse, audit } from './service';
import { type SessionRequest, authenticate, hashPassword } from './security';
import { tenantAccess } from './system-access';
import { baghdadDay, dayStart, addDays } from '../../../packages/config/src/clinic-time';
import * as c from '../../../packages/contracts/src/complex';
@Controller('api/complex/:org')
export class ComplexController {
  constructor(@Inject(ClinicService) readonly foundation: ClinicService) {}
  get db() {
    return this.foundation.db;
  }
  async scope(req: SessionRequest, org: string, permission = 'workspace.view') {
    parse(z.uuid(), org);
    const user = await authenticate(this.db, req);
    const member = await this.db.membership.findUnique({
      where: { organizationId_userId: { organizationId: org, userId: user.id } },
      include: { role: true, branches: true, organization: true },
    });
    if (user.platformAdmin) throw new ForbiddenException();
    if (!member?.active || member.organization.system !== 'ClinicOS+')
      throw new ForbiddenException();
    await tenantAccess(this.db, org);
    const can = (p: string) =>
      member.role.systemKey === 'owner' || member.role.permissions.includes(p);
    if (!can(permission)) throw new ForbiddenException();
    return {
      user,
      member,
      org,
      can,
      allowed: (branch: string) =>
        member.organizationWide || member.branches.some((b) => b.branchId === branch),
    };
  }
  async locked<T>(org: string, fn: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${org}::uuid FOR NO KEY UPDATE`;
      return fn(tx);
    });
  }
  async event(
    tx: Prisma.TransactionClient,
    s: Awaited<ReturnType<ComplexController['scope']>>,
    action: string,
    targetId: string,
    before: unknown = null,
    after: unknown = null,
    destinationId: string | null = null,
    requestKey?: string,
    amount = 0,
    day = baghdadDay(),
  ) {
    const destination = destinationId
      ? await tx.complexDestination.findFirst({
          where: { id: destinationId, organizationId: s.org },
          select: { branchId: true },
        })
      : null;
    await audit(
      tx,
      s.org,
      s.user.id,
      action,
      targetId,
      destination ? { branchId: destination.branchId } : {},
    );
    return tx.complexEvent.create({
      data: {
        organizationId: s.org,
        actorId: s.user.id,
        actorName: s.user.name,
        action,
        targetId,
        before: before === null ? Prisma.JsonNull : (before as Prisma.InputJsonValue),
        after: after === null ? Prisma.JsonNull : (after as Prisma.InputJsonValue),
        destinationId,
        requestKey,
        amount,
        day,
      },
    });
  }
  async dest(
    s: Awaited<ReturnType<ComplexController['scope']>>,
    id: string,
    tx: Prisma.TransactionClient = this.db,
  ) {
    const d = await tx.complexDestination.findFirst({
      where: { id, organizationId: s.org, active: true },
    });
    if (!d || !s.allowed(d.branchId)) throw new ForbiddenException();
    return d;
  }
  @Get() async data(
    @Req() req: SessionRequest,
    @Param('org') org: string,
    @Query('day') requestedDay?: string,
  ) {
    const s = await this.scope(req, org),
      all = await this.db.complexDestination.findMany({
        where: { organizationId: org },
        orderBy: { name: 'asc' },
      }),
      destinations = all.filter((d) => s.allowed(d.branchId));
    const ids = destinations.map((d) => d.id),
      branches = destinations.map((d) => d.branchId),
      today = requestedDay ? parse(c.ledgerSchema.shape.day, requestedDay) : baghdadDay();
    const reception = s.can('patients.manage') || s.can('queue.manage') || s.can('clinical.manage');
    const people = reception
      ? await this.db.complexPerson.findMany({
          where: {
            organizationId: org,
            ...(!s.member.organizationWide
              ? {
                  id: {
                    in: (
                      await this.db.complexPatientLink.findMany({
                        where: { organizationId: org, branchId: { in: branches } },
                      })
                    ).map((l) => l.personId),
                  },
                }
              : {}),
          },
          orderBy: { fileNumber: 'asc' },
        })
      : [];
    const rawQueues = await this.db.complexQueue.findMany({
      where: { organizationId: org, destinationId: { in: ids }, day: today },
      orderBy: { createdAt: 'asc' },
    });
    const cq = await this.db.queueEntry.findMany({
      where: {
        id: { in: rawQueues.flatMap((q) => (q.clinicalQueueId ? [q.clinicalQueueId] : [])) },
      },
    });
    const queues = rawQueues.map((q) => ({
      ...q,
      status: cq.find((v) => v.id === q.clinicalQueueId)?.status || q.status,
      person: reception ? people.find((p) => p.id === q.personId) : undefined,
    }));
    const clinical = await this.db.queueEntry.findMany({
      where: { organizationId: org, branchId: { in: branches }, day: today },
    });
    const staff = s.can('staff.manage')
      ? await this.db.membership.findMany({
          where: { organizationId: org },
          include: {
            user: { select: { id: true, name: true, username: true, active: true } },
            role: true,
            branches: true,
          },
        })
      : [];
    const referrals = await this.db.complexReferral.findMany({
      where: { organizationId: org, OR: [{ fromId: { in: ids } }, { toId: { in: ids } }] },
      orderBy: { createdAt: 'desc' },
    });
    const lab = await this.db.labRequest.findMany({
      where: { id: { in: referrals.flatMap((r) => (r.labRequestId ? [r.labRequestId] : [])) } },
      select: { id: true, status: true },
    });
    const viewReferrals = referrals
      .filter((r) => {
        const target = destinations.find((d) => d.id === r.toId);
        return (
          s.can('clinical.manage') ||
          (!!target &&
            (target.kind === 'pharmacy'
              ? s.can('pharmacy.sell') || s.can('pharmacy.manage')
              : s.can('lab.requests') || s.can('lab.results') || s.can('lab.approve')))
        );
      })
      .map((r) => ({
        ...r,
        status: lab.find((v) => v.id === r.labRequestId)?.status || r.status,
        person: people.find((p) => p.id === r.personId),
      }));
    const departmentStats = await Promise.all(
      destinations
        .filter((d) => d.active && d.kind !== 'doctor')
        .map(async (d) => ({
          destinationId: d.id,
          name: d.name,
          kind: d.kind,
          label:
            d.kind === 'pharmacy'
              ? 'عمليات البيع اليوم'
              : d.kind === 'radiology'
                ? 'طلبات الأشعة اليوم'
                : 'طلبات القسم اليوم',
          total:
            d.kind === 'pharmacy'
              ? await this.db.systemInvoice.count({
                  where: { organizationId: org, branchId: d.branchId, kind: 'sale', day: today },
                })
              : await this.db.labRequest.count({
                  where: {
                    organizationId: org,
                    branchId: d.branchId,
                    specialty: d.kind,
                    createdAt: { gte: dayStart(today), lt: dayStart(addDays(today, 1)) },
                  },
                }),
        })),
    );
    const finance = s.can('finance.manage'),
      stock = finance || s.can('pharmacy.manage');
    const events = await this.db.complexEvent.findMany({
      where: {
        organizationId: org,
        ...(!s.member.organizationWide ? { destinationId: { in: ids } } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    const payments = finance
      ? await this.db.clinicPayment.findMany({
          where: { organizationId: org, branchId: { in: branches } },
        })
      : [];
    const expenses = finance
      ? await this.db.expensePayment.findMany({
          where: { organizationId: org, branchId: { in: branches } },
        })
      : [];
    const invoices = finance
      ? await this.db.systemInvoice.findMany({
          where: { organizationId: org, branchId: { in: branches } },
          include: { receipts: true },
        })
      : [];
    const ledger = finance
      ? [
          ...events
            .filter(
              (e) =>
                ['cash.receipt', 'cash.expense', 'stock.purchase'].includes(e.action) &&
                e.amount > 0,
            )
            .map((e) => ({
              id: e.id,
              kind: e.action === 'cash.receipt' ? 'receipt' : 'expense',
              amount: e.amount,
              day: e.day,
              destinationId: e.destinationId,
              description: (e.after as any)?.description || 'شراء مستلزمات',
            })),
          ...payments.map((p) => ({
            id: p.id,
            kind: 'receipt',
            amount: p.amount,
            day: p.receivedOn,
            destinationId: destinations.find((d) => d.branchId === p.branchId)?.id,
            description: 'دفعة زيارة',
          })),
          ...expenses.map((p) => ({
            id: p.id,
            kind: 'expense',
            amount: p.amount,
            day: p.paidOn,
            destinationId: destinations.find((d) => d.branchId === p.branchId)?.id,
            description: 'تسديد مصروف',
          })),
          ...invoices.flatMap((i) =>
            i.receipts.map((p) => ({
              id: p.id,
              kind: i.kind === 'purchase' ? 'expense' : 'receipt',
              amount: p.amount,
              day: p.day,
              destinationId: destinations.find((d) => d.branchId === i.branchId)?.id,
              description: i.reference,
            })),
          ),
        ]
      : [];
    const inventory = stock
      ? await this.db.inventoryItem.findMany({
          where: { organizationId: org, branchId: { in: branches } },
          orderBy: { name: 'asc' },
        })
      : [];
    const visits = finance
      ? await this.db.visit.findMany({
          where: { organizationId: org, branchId: { in: branches }, completedAt: { not: null } },
          select: { id: true, fee: true, branchId: true },
        })
      : [];
    const dues = finance
      ? visits
          .map((v) => ({
            reference: v.id,
            description: 'زيارة',
            total: v.fee,
            paid: payments.filter((p) => p.visitId === v.id).reduce((n, p) => n + p.amount, 0),
            branchId: v.branchId,
          }))
          .concat(
            invoices.map((i) => ({
              reference: i.id,
              description: i.kind === 'purchase' ? 'مستحق مورد' : 'فاتورة قسم',
              total: i.total,
              paid: i.receipts.reduce((n, r) => n + r.amount, 0),
              branchId: i.branchId,
            })),
          )
          .concat(
            events
              .filter((e) => e.action === 'stock.purchase')
              .map((e) => {
                const purchase = e.after as any;
                return {
                  reference: e.id,
                  description: 'شراء مستلزمات',
                  total: purchase.quantity * purchase.unitCost,
                  paid:
                    e.amount +
                    events
                      .filter(
                        (p) => p.action === 'cash.expense' && (p.after as any)?.purchaseId === e.id,
                      )
                      .reduce((n, p) => n + p.amount, 0),
                  branchId: destinations.find((d) => d.id === e.destinationId)!.branchId,
                };
              }),
          )
          .filter((d) => d.paid < d.total)
      : [];
    const oldAudits =
      s.can('audit.view') && s.member.organizationWide
        ? await this.db.auditLog.findMany({
            where: { organizationId: org },
            orderBy: { createdAt: 'desc' },
            take: 1000,
          })
        : [];
    const names = oldAudits.length
      ? await this.db.user.findMany({
          where: { id: { in: oldAudits.map((a) => a.actorId) } },
          select: { id: true, name: true },
        })
      : [];
    const historical = oldAudits
      .filter(
        (a) =>
          !events.some(
            (e) =>
              e.action === a.action &&
              e.targetId === a.targetId &&
              e.actorId === a.actorId &&
              Math.abs(e.createdAt.getTime() - a.createdAt.getTime()) < 2000,
          ),
      )
      .map((a) => ({
        ...a,
        actorName: names.find((u) => u.id === a.actorId)?.name || 'حساب سابق',
        day: baghdadDay(a.createdAt),
        destinationId: null,
        amount: 0,
        before: null,
        after: null,
      }));
    return {
      queueDay: today,
      organization: {
        id: org,
        name: s.member.organization.name,
        phone: s.member.organization.phone,
        governorate: s.member.organization.governorate,
      },
      permissions: s.member.role.permissions,
      owner: s.member.role.systemKey === 'owner',
      organizationWide: s.member.organizationWide,
      labScopes:
        s.member.role.systemKey === 'owner'
          ? destinations
              .filter((d) => d.kind !== 'doctor' && d.kind !== 'pharmacy')
              .map((d) => d.kind)
          : s.member.labScopes,
      profile: await this.db.complexProfile.findUnique({ where: { organizationId: org } }),
      destinations: destinations.map((d) => ({
        ...d,
        waiting: queues.filter((q) => q.destinationId === d.id && q.status === 'arrived').length,
        busy: queues.some((q) => q.destinationId === d.id && q.status === 'in_progress'),
        member: staff.find((m) => m.id === d.memberId)?.user?.name,
      })),
      people,
      queues: reception ? queues : [],
      referrals: viewReferrals,
      staff,
      inventory,
      departmentStats,
      ledger,
      dues,
      events: s.can('audit.view')
        ? [...events, ...historical].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        : stock
          ? events.filter((e) => e.action.startsWith('stock.'))
          : [],
      summary: {
        visitors: new Set(
          queues
            .filter((q) => ['arrived', 'in_progress', 'completed'].includes(q.status))
            .map((q) => q.personId),
        ).size,
        waiting: queues.filter((q) => q.status === 'arrived').length,
        completed: clinical.filter((q) => q.status === 'completed').length,
        received: finance
          ? ledger
              .filter((l) => l.kind === 'receipt' && l.day === today)
              .reduce((n, l) => n + l.amount, 0)
          : null,
        expenses: finance
          ? ledger
              .filter((l) => l.kind === 'expense' && l.day === today)
              .reduce((n, l) => n + l.amount, 0)
          : null,
      },
    };
  }
  @Post('people') async person(
    @Req() req: Request,
    @Param('org') org: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, 'patients.manage'),
      input = parse(c.personSchema, body);
    if (!s.member.organizationWide) throw new ForbiddenException();
    return this.locked(org, async (tx) => {
      const { requestKey, ...demographics } = input;
      if (requestKey) {
        const old = await tx.complexEvent.findUnique({
          where: { organizationId_requestKey: { organizationId: org, requestKey } },
        });
        if (old) {
          const person = await tx.complexPerson.findFirst({
            where: { id: old.targetId, organizationId: org },
          });
          if (
            old.action !== 'complex.person.created' ||
            !person ||
            person.name !== input.name ||
            person.phone !== input.phone
          )
            throw new ConflictException();
          return person;
        }
      }
      const max = await tx.complexPerson.aggregate({
          where: { organizationId: org },
          _max: { fileNumber: true },
        }),
        p = await tx.complexPerson.create({
          data: {
            organizationId: org,
            fileNumber: (max._max.fileNumber || 0) + 1,
            ...demographics,
          },
        });
      await this.event(
        tx,
        s,
        'complex.person.created',
        p.id,
        null,
        { fileNumber: p.fileNumber },
        null,
        requestKey,
      );
      return p;
    });
  }
  @Post('destinations') async destination(
    @Req() req: Request,
    @Param('org') org: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, 'branches.manage'),
      input = parse(c.destinationSchema, body);
    if (!s.member.organizationWide) throw new ForbiddenException();
    return this.locked(org, async (tx) => {
      const branch = await tx.branch.create({
        data: { organizationId: org, name: input.name, address: input.room },
      });
      if (input.memberId) {
        const m = await tx.membership.findFirst({
          where: { id: input.memberId, organizationId: org, active: true },
          include: { role: true },
        });
        if (!m || !m.role.permissions.includes('clinical.manage') || m.role.systemKey === 'owner')
          throw new ForbiddenException();
        if (!m.organizationWide)
          await tx.membershipBranch.create({
            data: { membershipId: m.id, organizationId: org, branchId: branch.id },
          });
      }
      const d = await tx.complexDestination.create({
        data: {
          organizationId: org,
          branchId: branch.id,
          ...input,
          workSchedule: input.workSchedule || Prisma.DbNull,
        },
      });
      await this.event(tx, s, 'complex.destination.created', d.id, null, input, d.id);
      return d;
    });
  }
  @Patch('destinations/:id') async updateDestination(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    parse(z.uuid(), id);
    const s = await this.scope(req, org, 'branches.manage'),
      input = parse(c.destinationSchema.omit({ kind: true, memberId: true }), body);
    return this.locked(org, async (tx) => {
      const old = await tx.complexDestination.findFirst({ where: { id, organizationId: org } });
      if (!old || !s.allowed(old.branchId)) throw new ForbiddenException();
      await tx.$queryRaw`SELECT id FROM "Branch" WHERE id=${old.branchId}::uuid FOR UPDATE`;
      if (input.workSchedule !== undefined) {
        if (input.version !== old.version) throw new ConflictException('STALE_VERSION');
        await validateComplexSchedule(tx, old, input.workSchedule);
      }
      const { version, workSchedule, ...fields } = input;
      const row = await tx.complexDestination.update({
        where: { id },
        data: {
          ...fields,
          version: { increment: 1 },
          ...(input.workSchedule !== undefined
            ? { workSchedule: input.workSchedule || Prisma.DbNull }
            : {}),
        },
      });
      await tx.branch.update({
        where: { id: row.branchId },
        data: { name: row.name, address: row.room },
      });
      await this.event(tx, s, 'complex.destination.updated', id, old, row, id);
      return row;
    });
  }
  @Post('queue') async enqueue(
    @Req() req: Request,
    @Param('org') org: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, 'queue.manage'),
      input = parse(c.queueSchema, body);
    return this.locked(org, async (tx) => {
      const d = await this.dest(s, input.destinationId, tx),
        p = await tx.complexPerson.findFirst({
          where: { id: input.personId, organizationId: org },
        });
      if (
        !p ||
        (!s.member.organizationWide &&
          !(await tx.complexPatientLink.findFirst({
            where: { organizationId: org, personId: p.id, branchId: d.branchId },
          })))
      )
        throw new ForbiddenException();
      const previous = await tx.complexQueue.findUnique({
        where: { organizationId_requestKey: { organizationId: org, requestKey: input.requestKey } },
      });
      if (previous) {
        if (
          previous.personId !== p.id ||
          previous.destinationId !== d.id ||
          (input.day && previous.day !== input.day) ||
          (input.appointmentTime && previous.appointmentTime !== input.appointmentTime)
        )
          throw new ConflictException();
        return previous;
      }
      let clinicalQueueId: string | null = null,
        number = 0;
      const day = input.day || baghdadDay();
      if (
        day < baghdadDay() ||
        day > addDays(baghdadDay(), 365) ||
        (input.walkIn && day !== baghdadDay()) ||
        (input.walkIn && input.appointmentTime)
      )
        throw new BadRequestException('Invalid booking day/time');
      await tx.$queryRaw`SELECT id FROM "Branch" WHERE id=${d.branchId}::uuid FOR UPDATE`;
      let slot: Awaited<ReturnType<typeof complexSlot>> = null;
      if (d.kind === 'doctor') {
        await tx.$queryRaw`SELECT id FROM "Branch" WHERE id=${d.branchId}::uuid FOR UPDATE`;
        let link = await tx.complexPatientLink.findUnique({
          where: { personId_branchId: { personId: p.id, branchId: d.branchId } },
        });
        if (!link) {
          const max = await tx.patient.aggregate({
              where: { branchId: d.branchId },
              _max: { fileNumber: true },
            }),
            patient = await tx.patient.create({
              data: {
                organizationId: org,
                branchId: d.branchId,
                name: p.name,
                phone: p.phone,
                fileNumber: (max._max.fileNumber || 0) + 1,
              },
            });
          link = await tx.complexPatientLink.create({
            data: {
              organizationId: org,
              personId: p.id,
              branchId: d.branchId,
              patientId: patient.id,
            },
          });
        }
        let q = await tx.queueEntry.findFirst({
          where: {
            branchId: d.branchId,
            patientId: link.patientId,
            day,
            status: { in: ['booked', 'arrived', 'in_progress'] },
          },
        });
        if (!q) {
          slot = await complexSlot(tx, org, d.branchId, day, input.appointmentTime, input.walkIn);
          const max = await tx.queueEntry.aggregate({
            where: { branchId: d.branchId, day },
            _max: { number: true },
          });
          q = await tx.queueEntry.create({
            data: {
              organizationId: org,
              branchId: d.branchId,
              patientId: link.patientId,
              day,
              number: (max._max.number || 0) + 1,
              status: input.walkIn ? 'arrived' : 'booked',
              arrivedAt: input.walkIn ? new Date() : null,
              appointmentTime: slot?.slot || input.appointmentTime || null,
            },
          });
        }
        clinicalQueueId = q.id;
        number = q.number;
        const old = await tx.complexQueue.findUnique({ where: { clinicalQueueId } });
        if (old) return old;
      } else {
        slot = await complexSlot(tx, org, d.branchId, day, input.appointmentTime, input.walkIn);
        const duplicate = await tx.complexQueue.findFirst({
          where: {
            destinationId: d.id,
            personId: p.id,
            day,
            status: { in: ['booked', 'arrived', 'in_progress'] },
          },
        });
        if (duplicate) return duplicate;
        const max = await tx.complexQueue.aggregate({
          where: { destinationId: d.id, day },
          _max: { number: true },
        });
        number = (max._max.number || 0) + 1;
      }
      const row = await tx.complexQueue.create({
        data: {
          organizationId: org,
          personId: p.id,
          destinationId: d.id,
          day,
          number,
          clinicalQueueId,
          status: input.walkIn ? 'arrived' : 'booked',
          appointmentTime: slot?.slot || input.appointmentTime || null,
          requestKey: input.requestKey,
        },
      });
      await this.event(
        tx,
        s,
        'complex.queue.created',
        row.id,
        null,
        { number, day },
        d.id,
        input.requestKey,
      );
      return row;
    });
  }
  @Patch('queue/:id') async queueStatus(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, 'queue.manage'),
      v = parse(z.strictObject({ status: z.enum(['arrived', 'cancelled', 'no_show']) }), body);
    parse(z.uuid(), id);
    return this.locked(org, async (tx) => {
      const row = await tx.complexQueue.findFirst({ where: { id, organizationId: org } });
      if (!row) throw new NotFoundException();
      const d = await this.dest(s, row.destinationId, tx);
      await tx.$queryRaw`SELECT id FROM "Branch" WHERE id=${d.branchId}::uuid FOR UPDATE`;
      const clinical = row.clinicalQueueId
          ? await tx.queueEntry.findFirstOrThrow({
              where: { id: row.clinicalQueueId, organizationId: org, branchId: d.branchId },
            })
          : null,
        status = clinical?.status || row.status;
      if (status === v.status) return row;
      if (
        !['booked', 'arrived'].includes(status) ||
        (v.status === 'arrived' && (status !== 'booked' || row.day !== baghdadDay()))
      )
        throw new ConflictException('لا يمكن تغيير حالة الدور الحالية.');
      if (clinical)
        await tx.queueEntry.update({
          where: { id: clinical.id },
          data: { status: v.status, ...(v.status === 'arrived' ? { arrivedAt: new Date() } : {}) },
        });
      const updated = await tx.complexQueue.update({ where: { id }, data: { status: v.status } });
      await this.event(tx, s, 'complex.queue.' + v.status, id, null, { status: v.status }, d.id);
      return updated;
    });
  }
  @Post('referrals') async referral(
    @Req() req: Request,
    @Param('org') org: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, 'clinical.manage'),
      input = parse(c.referralSchema, body);
    return this.locked(org, async (tx) => {
      const from = await this.dest(s, input.fromId, tx),
        to = await tx.complexDestination.findFirst({
          where: { id: input.toId, organizationId: org, active: true },
        });
      if (
        !to ||
        to.kind === 'doctor' ||
        from.kind !== 'doctor' ||
        !(await tx.complexPerson.findFirst({ where: { id: input.personId, organizationId: org } }))
      )
        throw new ForbiddenException();
      const old = await tx.complexReferral.findUnique({
        where: { organizationId_requestKey: { organizationId: org, requestKey: input.requestKey } },
      });
      if (old) {
        if (
          old.personId !== input.personId ||
          old.fromId !== input.fromId ||
          old.toId !== input.toId ||
          old.service !== input.service
        )
          throw new ConflictException();
        return old;
      }
      if (
        !s.member.organizationWide &&
        !(await tx.complexPatientLink.findFirst({
          where: { organizationId: org, personId: input.personId, branchId: from.branchId },
        }))
      )
        throw new ForbiddenException();
      let labRequestId: string | null = null;
      if (to.kind !== 'pharmacy') {
        const invoice = await tx.systemInvoice.create({
          data: {
            organizationId: org,
            branchId: to.branchId,
            specialty: to.kind,
            kind: 'lab',
            reference: 'INT-' + randomUUID().slice(0, 8),
            total: 0,
            day: baghdadDay(),
            lines: [{ name: input.service, price: 0, quantity: 1 }],
            requestKey: input.requestKey,
          },
        });
        const p = await tx.complexPerson.findUniqueOrThrow({ where: { id: input.personId } });
        const r = await tx.labRequest.create({
          data: {
            organizationId: org,
            branchId: to.branchId,
            invoiceId: invoice.id,
            specialty: to.kind,
            reference: 'ملف ' + p.fileNumber,
            service: input.service,
          },
        });
        labRequestId = r.id;
      }
      const row = await tx.complexReferral.create({
        data: { organizationId: org, ...input, labRequestId },
      });
      await this.event(
        tx,
        s,
        'complex.referral.created',
        row.id,
        null,
        { fromId: from.id, toId: to.id },
        to.id,
        input.requestKey,
      );
      return row;
    });
  }
  @Post('team') async addMember(
    @Req() req: Request,
    @Param('org') org: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, 'staff.manage');
    if (!s.member.organizationWide) throw new ForbiddenException();
    const input = parse(c.teamSchema, body);
    this.validateGrant(s, input);
    const enabled = await this.db.complexDestination.findMany({
      where: { organizationId: org, active: true, kind: { in: input.labScopes } },
    });
    if (input.labScopes.some((v) => !enabled.some((d) => d.kind === v)))
      throw new ForbiddenException();
    const passwordHash = await hashPassword(input.password);
    return this.locked(org, async (tx) => {
      const user = await tx.user.create({
          data: {
            name: input.name,
            username: input.username,
            passwordHash,
            mustChangePassword: true,
          },
        }),
        role = await tx.role.create({
          data: {
            organizationId: org,
            name: 'عضو ' + randomUUID(),
            permissions: input.permissions,
          },
        }),
        member = await tx.membership.create({
          data: {
            organizationId: org,
            userId: user.id,
            roleId: role.id,
            organizationWide: input.organizationWide,
            labScopes: input.labScopes,
          },
        });
      await this.branches(tx, org, member.id, input.branchIds);
      await this.event(tx, s, 'complex.member.created', member.id, null, {
        username: input.username,
        permissions: input.permissions,
      });
      return { id: member.id };
    });
  }
  validateGrant(
    s: Awaited<ReturnType<ComplexController['scope']>>,
    input: { permissions: string[]; labScopes: string[]; organizationWide: boolean },
  ) {
    if (
      input.permissions.some((p) => !s.can(p)) ||
      (input.organizationWide && !s.member.organizationWide)
    )
      throw new ForbiddenException();
  }
  async branches(tx: Prisma.TransactionClient, org: string, id: string, ids: string[]) {
    if (
      (await tx.branch.count({ where: { organizationId: org, id: { in: ids } } })) !==
      new Set(ids).size
    )
      throw new ForbiddenException();
    await tx.membershipBranch.deleteMany({ where: { membershipId: id } });
    await tx.membershipBranch.createMany({
      data: [...new Set(ids)].map((branchId) => ({
        organizationId: org,
        membershipId: id,
        branchId,
      })),
    });
  }
  @Patch('team/:id') async updateMember(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    parse(z.uuid(), id);
    const s = await this.scope(req, org, 'roles.manage');
    if (!s.member.organizationWide) throw new ForbiddenException();
    const input = parse(c.teamUpdateSchema, body);
    this.validateGrant(s, input);
    return this.locked(org, async (tx) => {
      const old = await tx.membership.findFirst({
        where: { id, organizationId: org },
        include: { role: true, branches: true },
      });
      if (
        !old ||
        old.role.systemKey === 'owner' ||
        old.userId === s.user.id ||
        old.role.permissions.some((p) => !s.can(p))
      )
        throw new ForbiddenException();
      const available = await tx.complexDestination.findMany({
        where: { organizationId: org, active: true, kind: { in: input.labScopes } },
      });
      if (input.labScopes.some((v) => !available.some((d) => d.kind === v)))
        throw new ForbiddenException();
      const role = await tx.role.create({
        data: {
          organizationId: org,
          name: 'صلاحيات ' + randomUUID(),
          permissions: input.permissions,
        },
      });
      await tx.membership.update({
        where: { id },
        data: {
          roleId: role.id,
          active: input.active,
          labScopes: input.labScopes,
          organizationWide: input.organizationWide,
        },
      });
      await this.branches(tx, org, id, input.branchIds);
      await this.event(
        tx,
        s,
        'complex.member.updated',
        id,
        {
          permissions: old.role.permissions,
          active: old.active,
          organizationWide: old.organizationWide,
          labScopes: old.labScopes,
          branchIds: old.branches.map((b) => b.branchId),
        },
        {
          permissions: input.permissions,
          active: input.active,
          organizationWide: input.organizationWide,
          labScopes: input.labScopes,
          branchIds: input.branchIds,
        },
      );
      return { ok: true };
    });
  }
  @Post('ledger') async ledger(
    @Req() req: Request,
    @Param('org') org: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, 'finance.manage'),
      input = parse(c.ledgerSchema, body);
    return this.locked(org, async (tx) => {
      const d = await this.dest(s, input.destinationId, tx);
      if (input.day > baghdadDay()) throw new BadRequestException();
      const old = await tx.complexEvent.findUnique({
        where: { organizationId_requestKey: { organizationId: org, requestKey: input.requestKey } },
      });
      if (old) {
        if (
          JSON.stringify(Object.entries(old.after as object).sort()) !==
          JSON.stringify(Object.entries(input).sort())
        )
          throw new ConflictException();
        return old;
      }
      if (input.visitId && input.purchaseId) throw new BadRequestException();
      if (input.purchaseId) {
        const purchase = await tx.complexEvent.findFirst({
          where: {
            id: input.purchaseId,
            organizationId: org,
            destinationId: d.id,
            action: 'stock.purchase',
          },
        });
        if (!purchase || input.kind !== 'cash.expense') throw new BadRequestException();
        const details = purchase.after as any;
        const settlements = await tx.complexEvent.findMany({
          where: {
            organizationId: org,
            destinationId: d.id,
            action: 'cash.expense',
            after: { path: ['purchaseId'], equals: purchase.id },
          },
        });
        const remaining =
          details.quantity * details.unitCost -
          purchase.amount -
          settlements.reduce((n, e) => n + e.amount, 0);
        if (input.amount > remaining) throw new BadRequestException();
      }
      if (input.visitId) {
        const v = await tx.visit.findFirst({
          where: { id: input.visitId, organizationId: org, branchId: d.branchId },
          include: { payments: true },
        });
        if (
          !v ||
          input.kind !== 'cash.receipt' ||
          input.amount > v.fee - v.payments.reduce((n, p) => n + p.amount, 0)
        )
          throw new BadRequestException();
        await tx.clinicPayment.create({
          data: {
            organizationId: org,
            branchId: d.branchId,
            visitId: v.id,
            amount: input.amount,
            receivedOn: input.day,
            method: 'نقداً',
            requestKey: input.requestKey,
          },
        });
        return this.event(tx, s, 'complex.visit.paid', v.id, null, input, d.id, input.requestKey);
      }
      return this.event(
        tx,
        s,
        input.kind,
        randomUUID(),
        null,
        input,
        d.id,
        input.requestKey,
        input.amount,
        input.day,
      );
    });
  }
  @Post('stock') async stock(
    @Req() req: Request,
    @Param('org') org: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org);
    if (!s.can('finance.manage') && !s.can('pharmacy.manage')) throw new ForbiddenException();
    const input = parse(c.stockSchema, body);
    return this.locked(org, async (tx) => {
      const d = await this.dest(s, input.destinationId, tx),
        old = await tx.complexEvent.findUnique({
          where: {
            organizationId_requestKey: { organizationId: org, requestKey: input.requestKey },
          },
        });
      if (old) {
        if (
          JSON.stringify(Object.entries(old.after as object).sort()) !==
          JSON.stringify(Object.entries(input).sort())
        )
          throw new ConflictException();
        return old;
      }
      if (input.kind === 'stock.purchase') {
        if (!input.name || input.unitCost === undefined) throw new BadRequestException();
        const total = input.quantity * input.unitCost;
        if (total > 1000000000 || (input.paid ?? total) > total) throw new BadRequestException();
        const row = await tx.inventoryItem.create({
          data: {
            organizationId: org,
            branchId: d.branchId,
            name: input.name,
            quantity: input.quantity,
            unitCost: input.unitCost,
            expiresOn: input.expiresOn,
          },
        });
        return this.event(
          tx,
          s,
          input.kind,
          row.id,
          null,
          input,
          d.id,
          input.requestKey,
          input.paid ?? total,
        );
      }
      if (!input.itemId || !input.toId || input.toId === d.id) throw new BadRequestException();
      const to = await this.dest(s, input.toId, tx),
        item = await tx.inventoryItem.findFirst({
          where: { id: input.itemId, organizationId: org, branchId: d.branchId },
        });
      if (!item || item.quantity < input.quantity) throw new ConflictException();
      await tx.inventoryItem.update({
        where: { id: item.id },
        data: { quantity: { decrement: input.quantity } },
      });
      await tx.inventoryItem.create({
        data: {
          organizationId: org,
          branchId: to.branchId,
          name: item.name,
          quantity: input.quantity,
          unitCost: item.unitCost,
          lowThreshold: item.lowThreshold,
          expiresOn: item.expiresOn,
        },
      });
      return this.event(
        tx,
        s,
        input.kind,
        item.id,
        { quantity: item.quantity },
        input,
        d.id,
        input.requestKey,
      );
    });
  }
  @Patch('profile') async profile(
    @Req() req: Request,
    @Param('org') org: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, 'settings.manage');
    if (!s.member.organizationWide) throw new ForbiddenException();
    const input = parse(c.profileSchema, body);
    return this.locked(org, async (tx) => {
      const old = await tx.complexProfile.findUnique({ where: { organizationId: org } });
      const organizationBefore = await tx.organization.findUniqueOrThrow({
        where: { id: org },
        select: { name: true, phone: true, governorate: true },
      });
      await tx.organization.update({
        where: { id: org },
        data: { name: input.name, phone: input.phone, governorate: input.governorate },
      });
      const p = await tx.complexProfile.upsert({
        where: { organizationId: org },
        create: {
          organizationId: org,
          rooms: input.rooms,
          hours: input.hours,
          queueNote: input.queueNote,
        },
        update: { rooms: input.rooms, hours: input.hours, queueNote: input.queueNote },
      });
      await this.event(
        tx,
        s,
        'complex.profile.updated',
        org,
        { ...old, ...organizationBefore },
        input,
      );
      return p;
    });
  }
}
