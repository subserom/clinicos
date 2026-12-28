import { LabAttachmentsController } from './lab-attachments';
import { mentalAccess } from './medical-privacy';
import {
  Body,
  Controller,
  Get,
  Post,
  Delete,
  Req,
  Res,
  Param,
  Query,
  Inject,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ClinicService, parse, audit } from './service';
import { ClinicalService } from './clinic-service';
import { type SessionRequest, authenticate } from './security';
import { tenantAccess } from './system-access';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import { ar } from '../../../packages/localization/src';
import { daySchema } from '../../../packages/contracts/src/platform';
import { usernameSchema } from '../../../packages/contracts/src';
const clinicCopyLifetime = 24 * 60 * 60 * 1000;
const maxClinicCopyBytes = 64 * 1024 * 1024;
// Explicit allowlist: never serialize authentication tables or newly added models automatically.
const exportModels = [
  'branch',
  'role',
  'membershipBranch',
  'auditLog',
  'clinicProfile',
  'clinicSurgery',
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
  'pharmacyBranchSettings',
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
export class WorkspaceToolsController implements OnModuleInit, OnModuleDestroy {
  private copyCleanup?: ReturnType<typeof setInterval>;
  constructor(
    @Inject(ClinicService) readonly foundation: ClinicService,
    @Inject(ClinicalService) private readonly clinical: ClinicalService,
  ) {}
  get db() {
    return this.foundation.db;
  }
  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.copyCleanup = setInterval(
      () => {
        void this.db.clinicDataCopy
          .deleteMany({ where: { expiresAt: { lte: new Date() } } })
          .catch(() => console.error('Expired clinic copy cleanup failed'));
      },
      60 * 60 * 1000,
    );
    this.copyCleanup.unref();
  }
  onModuleDestroy() {
    clearInterval(this.copyCleanup);
  }
  private async member(req: SessionRequest, org: string) {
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
    const result = await this.snapshot(req, org);
    await audit(this.db, org, user.id, 'data.exported', org);
    return this.downloadSnapshot(res, org, JSON.stringify(result));
  }
  private async snapshot(req: Request, org: string, forCopy = false) {
    const result = await this.db.$transaction(
      async (tx) => {
        const tables: Record<string, unknown> = {};
        const organization = await tx.organization.findUniqueOrThrow({ where: { id: org } });
        for (const model of exportModels)
          tables[model] = await (tx[model] as any).findMany({
            where:
              model === 'visitMaterial' || model === 'visitCorrection'
                ? { visit: { organizationId: org } }
                : { organizationId: org },
          });
        if (
          forCopy &&
          (tables.visit as { mentalHealth: boolean }[]).some((visit) => visit.mentalHealth)
        )
          throw new ForbiddenException('تحتوي النسخة سجلات مقيّدة لا يمكن مشاركتها مع جهة أخرى.');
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
          where: forCopy && organization.system === 'PharmaOS'
            ? { sourceOrgId: org }
            : { OR: [{ sourceOrgId: org }, { targetOrgId: org }] },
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
          organization,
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
    return result;
  }
  private downloadSnapshot(res: Response, org: string, json: string) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="clinicos-${org}-${baghdadDay()}.json"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    return res.send(json);
  }
  private async dataCopyOwner(req: Request, org: string) {
    const actor = await this.member(req, org);
    const { system } = actor.m.organization;
    if (
      !['ClinicOS', 'PharmaOS'].includes(system) ||
      actor.m.role.systemKey !== 'owner' ||
      !actor.m.organizationWide
    )
      throw new ForbiddenException();
    return { user: actor.user, system };
  }
  @Get('organizations/:org/data-copies')
  async clinicCopies(@Req() req: Request, @Param('org') org: string) {
    const { user, system } = await this.dataCopyOwner(req, org);
    const valid = { expiresAt: { gt: new Date() } };
    const status = { id: true, createdAt: true, expiresAt: true, acceptedAt: true };
    const orderBy = { createdAt: 'desc' } as const;
    const [incoming, outgoing] = await Promise.all([
      this.db.clinicDataCopy.findMany({
        where: { ...valid, recipientId: user.id, organizationId: { not: org }, organization: { system } },
        select: {
          ...status,
          organization: { select: { name: true } },
          sender: { select: { name: true } },
        },
        orderBy,
        take: 50,
      }),
      this.db.clinicDataCopy.findMany({
        where: { ...valid, organizationId: org, senderId: user.id },
        select: { ...status, recipient: { select: { name: true, username: true } } },
        orderBy,
        take: 50,
      }),
    ]);
    return { incoming, outgoing };
  }
  @Post('organizations/:org/data-copies')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async sendClinicCopy(@Req() req: Request, @Param('org') org: string, @Body() body: unknown) {
    const { user, system } = await this.dataCopyOwner(req, org);
    const { username } = parse(
      z.strictObject({ username: usernameSchema, confirmed: z.literal(true) }),
      body,
    );
    const recipient = await this.db.user.findFirst({
      where: {
        username,
        active: true,
        platformAdmin: false,
        mustChangePassword: false,
        id: { not: user.id },
        memberships: {
          some: {
            active: true,
            organizationWide: true,
            role: { systemKey: 'owner' },
            organization: { id: { not: org }, system, accessEnabled: true },
          },
        },
      },
      select: { id: true },
    });
    if (!recipient)
      throw new BadRequestException(`اسم المستخدم لا يطابق صاحب حساب ${system} آخر متاح للاستلام.`);
    const payload = JSON.stringify(await this.snapshot(req, org, true));
    if (Buffer.byteLength(payload) > maxClinicCopyBytes)
      throw new BadRequestException('هذه النسخة أكبر من حد المشاركة الحالي، وهو ٦٤ ميبيبايت.');
    return this.db.$transaction(async (tx) => {
      const copy = await tx.clinicDataCopy.create({
        data: {
          organizationId: org,
          senderId: user.id,
          recipientId: recipient.id,
          payload,
          expiresAt: new Date(Date.now() + clinicCopyLifetime),
        },
        select: { id: true },
      });
      await audit(tx, org, user.id, 'data.copy.sent', copy.id);
      return copy;
    });
  }
  @Post('organizations/:org/data-copies/:id/accept')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async acceptClinicCopy(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Res() res: Response,
  ) {
    const { user, system } = await this.dataCopyOwner(req, org);
    parse(z.uuid(), id);
    parse(z.strictObject({ confirmed: z.literal(true) }), body);
    const where = {
      id,
      recipientId: user.id,
      organizationId: { not: org },
      organization: { accessEnabled: true, system },
      sender: { active: true },
      expiresAt: { gt: new Date() },
    };
    const copy = await this.db.$transaction(async (tx) => {
      const accepted = await tx.clinicDataCopy.updateMany({
        where: { ...where, acceptedAt: null },
        data: { acceptedAt: new Date() },
      });
      const row = await tx.clinicDataCopy.findFirst({
        where,
        select: { organizationId: true, senderId: true, payload: true },
      });
      if (!row) throw new NotFoundException();
      const sender = await tx.membership.findFirst({
        where: {
          organizationId: row.organizationId,
          userId: row.senderId,
          organizationWide: true,
          active: true,
          role: { systemKey: 'owner' },
        },
        select: { id: true },
      });
      if (!sender) throw new NotFoundException();
      if (accepted.count) await audit(tx, org, user.id, 'data.copy.accepted', id);
      return row;
    });
    return this.downloadSnapshot(res, copy.organizationId, copy.payload);
  }
  @Delete('organizations/:org/data-copies/:id')
  async revokeClinicCopy(@Req() req: Request, @Param('org') org: string, @Param('id') id: string) {
    const { user } = await this.dataCopyOwner(req, org);
    parse(z.uuid(), id);
    await this.db.$transaction(async (tx) => {
      const removed = await tx.clinicDataCopy.deleteMany({
        where: { id, organizationId: org, senderId: user.id },
      });
      if (!removed.count) throw new NotFoundException();
      await audit(tx, org, user.id, 'data.copy.revoked', id);
    });
    return { ok: true };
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
  async waiting(
    @Req() req: SessionRequest,
    @Param('org') org: string,
    @Query('branch') branch?: string,
  ) {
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
