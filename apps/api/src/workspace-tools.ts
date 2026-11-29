import { LabAttachmentsController } from './lab-attachments';
import { mentalAccess } from './medical-privacy';
import {
  Controller,
  Get,
  Post,
  Req,
  Res,
  Param,
  Query,
  Inject,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ClinicService, parse, audit } from './service';
import { ClinicalService } from './clinic-service';
import { authenticate } from './security';
import { tenantAccess } from './system-access';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import { ar } from '../../../packages/localization/src';
import { daySchema } from '../../../packages/contracts/src/platform';
// Explicit allowlist: never serialize authentication tables or newly added models automatically.
const exportModels = [
  'branch',
  'role',
  'membershipBranch',
  'auditLog',
  'clinicProfile',
  'patient',
  'queueEntry',
  'visit',
  'visitMaterial',
  'visitCorrection',
  'followUp',
  'inventoryItem',
  'clinicExpense',
  'clinicPayment',
  'expensePayment',
  'clinicalAttachment',
  'clinicPrescription',
  'clinicPrescriptionChange',
  'clinicalOrder',
  'clinicalOrderResult',
  'clinicalOrderEvent',
  'platformPeriod',
  'platformReceipt',
  'systemContact',
  'pharmacyProduct',
  'pharmacyBatch',
  'pharmacyInvoiceLine',
  'pharmacyReconciliation',
  'pharmacyReturn',
  'pharmacyMovement',
  'pharmacyCount',
  'pharmacyShift',
  'systemExpense',
  'systemExpensePayment',
  'clinicOperationalAlert',
  'clinicOperationalAlertState',
  'systemInvoice',
  'systemReceipt',
  'labRequest',
  'labService',
  'labServiceVersion',
  'labWorkProfile',
  'labAppointment',
  'labAttachment',
  'complexProfile',
  'complexDestination',
  'complexPerson',
  'complexPatientLink',
  'complexQueue',
  'complexReferral',
  'complexEvent',
] as const;
@Controller('api')
export class WorkspaceToolsController {
  constructor(
    @Inject(ClinicService) readonly foundation: ClinicService,
    @Inject(ClinicalService) private readonly clinical: ClinicalService,
  ) {}
  get db() {
    return this.foundation.db;
  }
  private async member(req: Request, org: string) {
    parse(z.uuid(), org);
    const user = await authenticate(this.db, req);
    const m = await this.db.membership.findUnique({
      where: { organizationId_userId: { organizationId: org, userId: user.id } },
      include: { role: true, branches: true, organization: true },
    });
    if (!m?.active || user.platformAdmin) throw new ForbiddenException();
    await tenantAccess(this.db, org);
    return {
      user,
      m,
      allowed: (id: string) => m.organizationWide || m.branches.some((b) => b.branchId === id),
    };
  }
  @Post('organizations/:org/export')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async export(@Req() req: Request, @Param('org') org: string, @Res() res: Response) {
    const { user, m } = await this.member(req, org);
    if (m.role.systemKey !== 'owner' || !m.organizationWide) throw new ForbiddenException();
    mentalAccess(
      !!(await this.db.visit.count({ where: { organizationId: org, mentalHealth: true } })),
      m.role.permissions,
    );
    const result = await this.db.$transaction(
      async (tx) => {
        const tables: Record<string, unknown> = {};
        for (const model of exportModels)
          tables[model] = await (tx[model] as any).findMany({
            where:
              model === 'visitMaterial' || model === 'visitCorrection'
                ? { visit: { organizationId: org } }
                : { organizationId: org },
          });
        tables.medicalFormTemplate = await tx.medicalFormTemplate.findMany({
          where: { OR: [{ builtInKey: { not: null } }, { organizationId: org }] },
        });
        tables.medicalFormVersion = await tx.medicalFormVersion.findMany({
          where: {
            templateId: { in: (tables.medicalFormTemplate as { id: string }[]).map((t) => t.id) },
          },
        });
        tables.medicalFormAssignment = await tx.medicalFormAssignment.findMany({
          where: { organizationId: org },
        });
        tables.medicalFormPreference = await tx.medicalFormPreference.findMany({
          where: { organizationId: org },
        });
        tables.visitMedicalForm = await tx.visitMedicalForm.findMany({
          where: { organizationId: org },
        });
        tables.platformPeriodEnd = await tx.platformPeriodEnd.findMany({
          where: { periodId: { in: (tables.platformPeriod as { id: string }[]).map((p) => p.id) } },
        });
        tables.membership = await tx.membership.findMany({
          where: { organizationId: org },
          select: {
            id: true,
            organizationId: true,
            userId: true,
            roleId: true,
            active: true,
            organizationWide: true,
            labScopes: true,
            user: { select: { id: true, name: true, username: true, email: true, active: true } },
          },
        });
        tables.invitation = await tx.invitation.findMany({
          where: { organizationId: org },
          select: {
            id: true,
            organizationId: true,
            roleId: true,
            username: true,
            email: true,
            branchIds: true,
            organizationWide: true,
            expiresAt: true,
            acceptedAt: true,
            createdAt: true,
          },
        });
        const connections = await tx.systemConnection.findMany({
          where: { OR: [{ sourceOrgId: org }, { targetOrgId: org }] },
          select: {
            id: true,
            sourceOrgId: true,
            sourceBranchId: true,
            targetOrgId: true,
            targetBranchId: true,
            kind: true,
            specialty: true,
            active: true,
            createdBy: true,
            revokedBy: true,
            revokedAt: true,
            createdAt: true,
          },
        });
        tables.systemConnection = connections;
        tables.systemConnectionInvite = await tx.systemConnectionInvite.findMany({
          where: { organizationId: org },
          select: {
            id: true,
            organizationId: true,
            branchId: true,
            kind: true,
            specialty: true,
            createdBy: true,
            expiresAt: true,
            usedAt: true,
            createdAt: true,
          },
        });
        const handoffs = await tx.systemTransfer.findMany({
          where: { OR: [{ sourceOrgId: org }, { targetOrgId: org }] },
        });
        const visibleVisits = await tx.visit.findMany({
          where: { id: { in: handoffs.map((h) => h.visitId) }, mentalHealth: false },
          select: { id: true },
        });
        tables.systemTransfer = handoffs
          .filter((h) => visibleVisits.some((v) => v.id === h.visitId))
          .map(({ requestKey, requestHash, ...safe }) => safe);
        tables.systemTransferEvent = await tx.systemTransferEvent.findMany({
          where: {
            organizationId: org,
            transferId: { in: (tables.systemTransfer as { id: string }[]).map((t) => t.id) },
          },
          select: {
            id: true,
            organizationId: true,
            branchId: true,
            transferId: true,
            actorId: true,
            action: true,
            createdAt: true,
          },
        });
        return {
          format: 'ClinicOS-data-export',
          version: 1,
          exportedAt: new Date().toISOString(),
          organization: await tx.organization.findUniqueOrThrow({ where: { id: org } }),
          tables,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 60000 },
    );
    // Preserve the existing portable export: new object-backed files must include
    // their bytes too. Reuse the same tenant/branch/patient/clinical download gate;
    // never emit an apparently complete export if a stored object is unavailable.
    for (const file of result.tables.clinicalAttachment as {
      id: string;
      branchId: string;
      storageKind: string;
      contentBase64: string | null;
    }[]) {
      if (file.storageKind !== 'legacy')
        file.contentBase64 = (
          await this.clinical.download(req, org, file.branchId, file.id)
        ).contentBase64;
    }
    for (const file of result.tables.labAttachment as {
      id: string;
      branchId: string;
      specialty: string;
      requestId: string;
      contentBase64?: string;
    }[]) {
      file.contentBase64 = (
        await new LabAttachmentsController(this.foundation).download(
          req,
          file.branchId,
          file.requestId,
          file.id,
          file.specialty,
        )
      ).contentBase64;
    }
    await audit(this.db, org, user.id, 'data.exported', org);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="clinicos-${org}-${baghdadDay()}.json"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  }
  @Post('platform/export')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async platformExport(@Req() req: Request, @Res() res: Response) {
    const user = await authenticate(this.db, req);
    if (!user.platformAdmin) throw new ForbiddenException();
    const data = await this.db.$transaction(
      async (tx) => {
        const result = {
          format: 'ClinicOS-platform-export',
          version: 1,
          exportedAt: new Date().toISOString(),
          organizations: await tx.organization.findMany(),
          periods: await tx.platformPeriod.findMany(),
          receipts: await tx.platformReceipt.findMany(),
          periodEnds: await tx.platformPeriodEnd.findMany(),
          accounts: await tx.membership.findMany({
            where: { role: { systemKey: 'owner' } },
            select: {
              organizationId: true,
              user: { select: { id: true, name: true, username: true, email: true, active: true } },
            },
          }),
          events: await tx.platformEvent.findMany({
            select: {
              id: true,
              actorName: true,
              action: true,
              organizationId: true,
              createdAt: true,
            },
          }),
        };
        await tx.platformEvent.create({
          data: { actorId: user.id, actorName: user.name, action: 'platform.data.exported' },
        });
        return result;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 60000 },
    );
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="clinicos-platform-${baghdadDay()}.json"`,
    );
    res.json(data);
  }
  @Get('organizations/:org/waiting-display')
  async waiting(@Req() req: Request, @Param('org') org: string, @Query('branch') branch?: string) {
    const s = await this.member(req, org),
      system = s.m.organization.system;
    if (
      !['ClinicOS', 'ClinicOS+'].includes(system) ||
      !s.m.role.permissions.some((p) => ['queue.manage', 'clinical.manage'].includes(p))
    )
      throw new ForbiddenException();
    if (branch) parse(z.uuid(), branch);
    const branches = await this.db.branch.findMany({
      where: { organizationId: org, clinicActive: true, ...(branch ? { id: branch } : {}) },
      include: { clinicProfile: true },
    });
    const allowed = branches.filter((b) => s.allowed(b.id));
    if (branch && !allowed.length) throw new ForbiddenException();
    const destinations =
      system === 'ClinicOS+'
        ? await this.db.complexDestination.findMany({
            where: {
              organizationId: org,
              kind: 'doctor',
              active: true,
              branchId: { in: allowed.map((b) => b.id) },
            },
          })
        : [];
    const valid =
      system === 'ClinicOS+'
        ? allowed.filter((b) => destinations.some((d) => d.branchId === b.id))
        : allowed;
    const queues = await this.db.queueEntry.findMany({
      where: {
        organizationId: org,
        branchId: { in: valid.map((b) => b.id) },
        day: baghdadDay(),
        status: { in: ['arrived', 'in_progress'] },
      },
      select: {
        id: true,
        branchId: true,
        number: true,
        status: true,
        arrivedAt: true,
        calledAt: true,
        createdAt: true,
        patient: { select: { name: true } },
      },
      orderBy: [{ createdAt: 'asc' }, { number: 'asc' }],
    });
    const current = queues.filter((q) => q.status === 'in_progress'),
      waiting = queues.filter((q) => q.status !== 'in_progress');
    const specialtyCode = branch
      ? valid[0]?.clinicProfile?.specialty ||
        destinations.find((d) => d.branchId === branch)?.specialty ||
        s.m.organization.specialty ||
        ''
      : 'الاستقبال المشترك';
    const specialtyLabel = (ar as Record<string, string>)[specialtyCode] || specialtyCode;
    if (branch)
      waiting.sort((a, b) =>
        valid[0]?.clinicProfile?.latePriority === 'arrival'
          ? (a.arrivedAt || a.createdAt).getTime() - (b.arrivedAt || b.createdAt).getTime()
          : a.number - b.number,
      );
    return {
      system,
      title: branch ? valid[0]?.name || s.m.organization.name : s.m.organization.name,
      specialty: specialtyLabel,
      rows: [...current, ...waiting].map((q) => ({
        id: q.id,
        number: q.number,
        name: q.patient.name,
        current: q.status === 'in_progress',
        called: q.status === 'arrived' && !!q.calledAt,
        calledAt: q.status === 'arrived' ? q.calledAt : null,
        destination: valid.find((b) => b.id === q.branchId)?.name || '',
        room: destinations.find((d) => d.branchId === q.branchId)?.room || '',
      })),
    };
  }
  @Get('clinic-portfolio')
  async portfolio(
    @Req() req: Request,
    @Query('from') from = baghdadDay().slice(0, 7) + '-01',
    @Query('to') to = baghdadDay(),
  ) {
    parse(daySchema, from);
    parse(daySchema, to);
    if (from > to || Date.parse(to) - Date.parse(from) > 366 * 86400000)
      throw new BadRequestException();
    const u = await authenticate(this.db, req);
    if (u.platformAdmin) throw new ForbiddenException();
    const members = await this.db.membership.findMany({
      where: {
        userId: u.id,
        active: true,
        organizationWide: true,
        role: { systemKey: 'owner' },
        organization: { system: 'ClinicOS' },
      },
      include: { organization: { include: { branches: { where: { clinicActive: true } } } } },
    });
    const rows = [];
    for (const m of members) {
      try {
        await tenantAccess(this.db, m.organizationId);
      } catch {
        continue;
      }
      for (const b of m.organization.branches) {
        const where = { organizationId: m.organizationId, branchId: b.id };
        const queues = await this.db.queueEntry.count({
          where: {
            ...where,
            day: { gte: from, lte: to },
            status: { notIn: ['cancelled', 'no_show'] },
          },
        });
        const completed = await this.db.visit.count({
          where: { ...where, completedDay: { gte: from, lte: to } },
        });
        const received =
          (
            await this.db.clinicPayment.aggregate({
              where: { ...where, receivedOn: { gte: from, lte: to } },
              _sum: { amount: true },
            })
          )._sum.amount || 0;
        const expenses =
          (
            await this.db.expensePayment.aggregate({
              where: { ...where, paidOn: { gte: from, lte: to } },
              _sum: { amount: true },
            })
          )._sum.amount || 0;
        const staff = await this.db.membership.findMany({
          where: {
            organizationId: m.organizationId,
            active: true,
            user: { active: true },
            OR: [{ organizationWide: true }, { branches: { some: { branchId: b.id } } }],
          },
          select: {
            user: { select: { name: true, username: true } },
            role: { select: { name: true } },
          },
        });
        rows.push({
          id: b.id,
          organizationId: m.organizationId,
          name: b.name,
          address: b.address,
          patients: await this.db.patient.count({ where }),
          bookings: queues,
          completed,
          received,
          expenses,
          completionRate: queues
            ? Math.round(
                ((await this.db.queueEntry.count({
                  where: { ...where, day: { gte: from, lte: to }, status: 'completed' },
                })) /
                  queues) *
                  100,
              )
            : 0,
          staff: staff.map((s) => ({
            name: s.user.name,
            username: s.user.username,
            role: s.role.name,
          })),
        });
      }
    }
    return { from, to, rows };
  }
}
