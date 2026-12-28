import { supportsSurgicalOperations } from './surgical-specialties';
import {
  Controller,
  Get,
  Query,
  Res,
  Post,
  Patch,
  Req,
  Body,
  Param,
  Inject,
  ForbiddenException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ClinicService, parse, audit } from './service';
import { type SessionRequest, authenticate } from './security';
import { tenantAccess } from './system-access';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import {
  addSiteSchema,
  clinicWorkspacePermissions,
  splitSitesSchema,
  siteGrantsSchema,
  type SiteDirectory,
} from '../../../packages/contracts/src/clinic-sites';
import type { Prisma } from '@prisma/client';
import { ClinicalService } from './clinic-service';
import { clinicDashboard } from './clinic-site-dashboard';
@Controller('api/clinic-sites')
export class ClinicSitesController {
  constructor(
    @Inject(ClinicService) readonly foundation: ClinicService,
    @Inject(ClinicalService) readonly clinical: ClinicalService,
  ) {}
  get db() {
    return this.foundation.db;
  }
  async owner(req: Request, id: string) {
    parse(z.uuid(), id);
    const user = await authenticate(this.db, req);
    await tenantAccess(this.db, id);
    const member = await this.db.membership.findUnique({
      where: { organizationId_userId: { organizationId: id, userId: user.id } },
      include: { role: true, organization: true },
    });
    if (
      !member?.active ||
      member.role.systemKey !== 'owner' ||
      member.organization.system !== 'ClinicOS'
    )
      throw new ForbiddenException();
    return user;
  }
  private async memberships(req: SessionRequest) {
    const user = await authenticate(this.db, req),
      members = await this.db.membership.findMany({
        where: { userId: user.id, active: true, organization: { system: 'ClinicOS' } },
        include: {
          role: true,
          branches: true,
          organization: {
            include: {
              branches: {
                where: { clinicActive: true },
                orderBy: { createdAt: 'asc' },
                include: { clinicProfile: { select: { specialty: true } } },
              },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      });
    const allowed = [];
    for (const m of members) {
      try {
        await tenantAccess(this.db, m.organizationId);
      } catch (error) {
        if (error instanceof ForbiddenException) continue;
        throw error;
      }
      if (clinicWorkspacePermissions.some((p) => m.role.permissions.includes(p))) allowed.push(m);
    }
    return allowed;
  }
  @Get('dashboard') async dashboard(
    @Req() req: Request,
    @Query() query: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = await clinicDashboard(this.clinical, req, await this.memberships(req), query);
    if (typeof data === 'string') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="clinicos-clinics.csv"');
    }
    return data;
  }
  @Get() async directory(@Req() req: SessionRequest): Promise<SiteDirectory> {
    const organizations: SiteDirectory['organizations'] = [];
    for (const m of await this.memberships(req)) {
      const canManage = m.role.systemKey === 'owner';
      const sites = await Promise.all(
        m.organization.branches
          .filter((b) => m.organizationWide || m.branches.some((g) => g.branchId === b.id))
          .map(async (b) => {
            let waiting: number | null = null,
              visitors: number | null = null;
            if (m.role.permissions.includes('queue.manage'))
              try {
                waiting = await this.db.queueEntry.count({
                  where: {
                    branchId: b.id,
                    organizationId: m.organizationId,
                    day: baghdadDay(),
                    status: 'arrived',
                  },
                });
              } catch {}
            if (m.role.permissions.includes('queue.manage'))
              try {
                visitors = await this.db.queueEntry.count({
                  where: {
                    branchId: b.id,
                    organizationId: m.organizationId,
                    day: baghdadDay(),
                    status: { notIn: ['cancelled', 'no_show'] },
                  },
                });
              } catch {}
            return {
              id: b.id, name: b.name, address: b.address, waiting, visitors,
              surgicalOperations:
                m.role.permissions.includes('clinical.manage') &&
                supportsSurgicalOperations(
                  b.clinicProfile?.specialty,
                  m.organization.specialty,
                  b.name,
                ),
            };
          }),
      );
      const staff = canManage
        ? await this.db.membership.findMany({
            where: {
              organizationId: m.organizationId,
              OR: [{ role: { systemKey: { not: 'owner' } } }, { role: { systemKey: null } }],
            },
            include: { user: { select: { name: true, username: true } }, branches: true },
          })
        : [];
      organizations.push({
        id: m.organizationId,
        name: m.organization.name,
        mode: m.organization.clinicMode as 'comprehensive' | 'separate' | null,
        version: m.organization.clinicVersion,
        canManage,
        permissions: m.role.permissions,
        sites,
        staff: staff.map((s) => ({
          id: s.id,
          name: s.user.name,
          username: s.user.username,
          branchIds: s.organizationWide
            ? sites.map((b) => b.id)
            : s.branches.map((b) => b.branchId),
        })),
      });
    }
    return { organizations };
  }
  async locked<T>(id: string, version: number, fn: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${id}::uuid FOR UPDATE`;
      const org = await tx.organization.findUniqueOrThrow({ where: { id } });
      if (org.clinicVersion !== version) throw new ConflictException('Refresh site configuration');
      const result = await fn(tx);
      await tx.organization.update({ where: { id }, data: { clinicVersion: { increment: 1 } } });
      return result;
    });
  }
  @Post(':id') async add(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const user = await this.owner(req, id),
      input = parse(addSiteSchema, body);
    return this.locked(id, input.version, async (tx) => {
      const org = await tx.organization.findUniqueOrThrow({ where: { id } }),
        active = await tx.branch.count({ where: { organizationId: id, clinicActive: true } });
      if (active && (org.clinicMode !== 'separate' || input.mode !== 'separate'))
        throw new ConflictException('Split locations from settings first');
      if (active >= 20) throw new ConflictException('Site limit');
      const placeholder = active
        ? null
        : await tx.branch.findFirst({
            where: { organizationId: id, clinicActive: false },
            orderBy: { createdAt: 'asc' },
          });
      const branch = placeholder
        ? await tx.branch.update({
            where: { id: placeholder.id },
            data: { name: input.name, address: input.address, clinicActive: true },
          })
        : await tx.branch.create({
            data: { organizationId: id, name: input.name, address: input.address },
          });
      if (input.specialty) {
        await tx.clinicProfile.upsert({
          where: { branchId: branch.id },
          create: { branchId: branch.id, organizationId: id, specialty: input.specialty, doctorName: user.name },
          update: { specialty: input.specialty, version: { increment: 1 } },
        });
      }
      if (input.mode === 'separate') {
        const previousSites = active
          ? await tx.branch.findMany({
              where: { organizationId: id, clinicActive: true, id: { not: branch.id } },
              select: { id: true },
            })
          : [{ id: branch.id }];
        const wideStaff = await tx.membership.findMany({
          where: { organizationId: id, organizationWide: true },
          include: { role: true },
        });
        for (const member of wideStaff.filter((m) => m.role.systemKey !== 'owner')) {
          await tx.membership.update({
            where: { id: member.id },
            data: { organizationWide: false },
          });
          await tx.membershipBranch.deleteMany({ where: { membershipId: member.id } });
          await tx.membershipBranch.createMany({
            data: previousSites.map((site) => ({
              organizationId: id,
              membershipId: member.id,
              branchId: site.id,
            })),
          });
        }
      }
      await tx.organization.update({ where: { id }, data: { clinicMode: input.mode } });
      await audit(tx, id, user.id, 'clinic.site.created', branch.id, { branchId: branch.id });
      return { id: branch.id, mode: input.mode };
    });
  }
  @Post(':id/split') async split(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const user = await this.owner(req, id),
      input = parse(splitSitesSchema, body);
    return this.locked(id, input.version, async (tx) => {
      const org = await tx.organization.findUniqueOrThrow({ where: { id } }),
        branches = await tx.branch.findMany({ where: { organizationId: id, clinicActive: true } });
      if (
        org.clinicMode !== 'comprehensive' ||
        branches.length !== 1 ||
        branches[0].id !== input.keepBranchId
      )
        throw new ConflictException('Only one comprehensive site can be split');
      const keeper = await tx.branch.update({
          where: { id: input.keepBranchId },
          data: input.keeper,
        }),
        ids = [keeper.id];
      for (const site of input.others) {
        const row = await tx.branch.create({ data: { organizationId: id, ...site } });
        ids.push(row.id);
      }
      const members = await tx.membership.findMany({
        where: { organizationId: id },
        include: { role: true },
      });
      if (
        input.staff.some(
          (s) => !members.some((m) => m.id === s.memberId && m.role.systemKey !== 'owner'),
        )
      )
        throw new ForbiddenException();
      for (const m of members.filter((m) => m.role.systemKey !== 'owner')) {
        const selected = input.staff.find((s) => s.memberId === m.id)?.sites || [0];
        if (selected.some((n) => n >= ids.length)) throw new ForbiddenException();
        await tx.membership.update({ where: { id: m.id }, data: { organizationWide: false } });
        await tx.membershipBranch.deleteMany({ where: { membershipId: m.id } });
        await tx.membershipBranch.createMany({
          data: [...new Set(selected)].map((n) => ({
            organizationId: id,
            membershipId: m.id,
            branchId: ids[n],
          })),
        });
      }
      await tx.organization.update({ where: { id }, data: { clinicMode: 'separate' } });
      await audit(tx, id, user.id, 'clinic.sites.split', keeper.id, { branchId: keeper.id });
      return { keeperId: keeper.id, siteIds: ids };
    });
  }
  @Patch(':id/grants') async grants(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const user = await this.owner(req, id),
      input = parse(siteGrantsSchema, body);
    return this.locked(id, input.version, async (tx) => {
      const branches = await tx.branch.findMany({
        where: { organizationId: id, clinicActive: true },
      });
      for (const grant of input.grants) {
        const m = await tx.membership.findFirst({
          where: { id: grant.memberId, organizationId: id },
          include: { role: true },
        });
        if (
          !m ||
          m.role.systemKey === 'owner' ||
          grant.branchIds.some((b) => !branches.some((s) => s.id === b))
        )
          throw new ForbiddenException();
        const role = grant.roleId
          ? await tx.role.findFirst({ where: { id: grant.roleId, organizationId: id } })
          : m.role;
        if (!role || role.systemKey === 'owner') throw new ForbiddenException();
        await tx.membership.update({
          where: { id: m.id },
          data: { organizationWide: false, roleId: role.id },
        });
        await tx.membershipBranch.deleteMany({ where: { membershipId: m.id } });
        await tx.membershipBranch.createMany({
          data: [...new Set(grant.branchIds)].map((branchId) => ({
            organizationId: id,
            membershipId: m.id,
            branchId,
          })),
        });
      }
      await audit(tx, id, user.id, 'clinic.site.grants.updated', id);
      return { ok: true };
    });
  }
}
