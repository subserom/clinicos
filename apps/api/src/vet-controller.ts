import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { z } from 'zod';
import {
  vetBranchSchema,
  vetEntryPermissions,
  vetSettingsSchema,
  vetSystem,
  type VetClinic,
  type VetClinicOption,
  type VetClinicSettings,
} from '../../../packages/contracts/src/vet';
import {
  defaultVetTemplateSettings,
  vetTemplateSettingsSchema,
  type VetTemplateSettings,
} from '../../../packages/contracts/src/vet-visit-templates';
import { subscriptionState } from '../../../packages/contracts/src/platform';
import { type SessionRequest, authenticate, authorize } from './security';
import { audit, ClinicService, parse } from './service';
import { effectivePeriods, tenantAccess } from './system-access';

const vetRole = { permissions: { hasEvery: [...vetEntryPermissions] } };
const clinicSelect = { id: true, name: true, address: true, vetProfile: true } as const;

function clinicSettings(
  branch: Prisma.BranchGetPayload<{ select: typeof clinicSelect }>,
): VetClinicSettings {
  if (!branch.vetProfile) throw new NotFoundException();
  const { branchId, organizationId, ...profile } = branch.vetProfile;
  return vetSettingsSchema.parse({ ...profile, name: branch.name, address: branch.address });
}

export async function templateSettings(
  db: Prisma.TransactionClient,
  organizationId: string,
  branchId: string,
): Promise<VetTemplateSettings> {
  const profile = await db.vetClinicProfile.findFirst({
    where: { organizationId, branchId, branch: { clinicActive: true } },
    select: {
      visitTemplateRevisions: {
        orderBy: { version: 'desc' },
        take: 1,
        select: { version: true, configuration: true },
      },
    },
  });
  if (!profile) throw new NotFoundException();
  const revision = profile.visitTemplateRevisions[0];
  return revision
    ? vetTemplateSettingsSchema.parse({ ...(revision.configuration as object), version: revision.version })
    : defaultVetTemplateSettings;
}

@Controller('api/vet')
export class VetController {
  constructor(@Inject(ClinicService) private readonly foundation: ClinicService) {}

  private get db() {
    return this.foundation.db;
  }

  private async scope(req: SessionRequest, org: string, branch: string, write = false) {
    parse(z.uuid(), branch);
    const actor = await authorize(this.db, req, org, 'workspace.view', branch);
    if (
      actor.user.platformAdmin ||
      actor.organization.system !== vetSystem ||
      !actor.membership.role.permissions.includes('vet.access') ||
      (write && !actor.membership.role.permissions.includes('settings.manage'))
    )
      throw new ForbiddenException();
    return actor;
  }

  @Get('clinics') async clinics(@Req() req: SessionRequest): Promise<VetClinicOption[]> {
    const user = await authenticate(this.db, req);
    if (user.platformAdmin) throw new ForbiddenException();
    const memberships = await this.db.membership.findMany({
      where: { userId: user.id, active: true, role: vetRole, organization: { system: vetSystem } },
      select: {
        organizationId: true,
        organizationWide: true,
        branches: { select: { branchId: true } },
        organization: {
          select: {
            name: true,
            branches: {
              where: { clinicActive: true, vetProfile: { isNot: null } },
              select: { id: true, name: true },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const result: VetClinicOption[] = [];
    for (const membership of memberships) {
      try {
        await tenantAccess(this.db, membership.organizationId);
      } catch (error) {
        if (error instanceof ForbiddenException) continue;
        throw error;
      }
      for (const branch of membership.organization.branches) {
        if (
          !membership.organizationWide &&
          !membership.branches.some((b) => b.branchId === branch.id)
        )
          continue;
        result.push({
          organizationId: membership.organizationId,
          organizationName: membership.organization.name,
          branchId: branch.id,
          branchName: branch.name,
        });
      }
    }
    return result;
  }

  @Get(':org/branches/:branch') async get(
    @Req() req: SessionRequest,
    @Param('org') org: string,
    @Param('branch') branchId: string,
  ): Promise<VetClinic> {
    const actor = await this.scope(req, org, branchId);
    const branch = await this.db.branch.findFirst({
      where: { id: branchId, organizationId: org, clinicActive: true },
      select: clinicSelect,
    });
    if (!branch) throw new NotFoundException();
    const settings = clinicSettings(branch);
    const [members, periods] = await Promise.all([
      this.db.membership.count({
        where: {
          organizationId: org,
          active: true,
          user: { active: true },
          role: vetRole,
          OR: [{ organizationWide: true }, { branches: { some: { branchId } } }],
        },
      }),
      this.db.platformPeriod.findMany({ where: { organizationId: org } }),
    ]);
    return {
      settings,
      subscription: subscriptionState(await effectivePeriods(this.db, periods)),
      members,
      permissions: actor.membership.role.permissions,
      organizationWide: actor.membership.organizationWide,
    };
  }

  @Patch(':org/branches/:branch/settings') async save(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branchId: string,
    @Body() body: unknown,
  ): Promise<VetClinicSettings> {
    const { user } = await this.scope(req, org, branchId, true);
    const { name, address, version, ...profile } = parse(vetSettingsSchema, body);

    return this.db.$transaction(async (tx) => {
      const changed = await tx.vetClinicProfile.updateMany({
        where: { branchId, organizationId: org, version, branch: { clinicActive: true } },
        data: { ...profile, version: { increment: 1 } },
      });
      if (!changed.count) {
        const exists = await tx.vetClinicProfile.findFirst({
          where: { branchId, organizationId: org, branch: { clinicActive: true } },
          select: { branchId: true },
        });
        if (!exists) throw new NotFoundException();
        throw new ConflictException();
      }
      const branch = await tx.branch.update({
        where: { organizationId_id: { organizationId: org, id: branchId } },
        data: { name, address },
        select: clinicSelect,
      });
      await audit(tx, org, user.id, 'vet.settings.updated', branchId, { branchId });
      return clinicSettings(branch);
    });
  }

  @Get(':org/branches/:branch/visit-templates') async getVisitTemplates(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branchId: string,
  ): Promise<VetTemplateSettings> {
    await this.scope(req, org, branchId, true);
    return templateSettings(this.db, org, branchId);
  }

  @Patch(':org/branches/:branch/visit-templates') async saveVisitTemplates(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branchId: string,
    @Body() body: unknown,
  ): Promise<VetTemplateSettings> {
    const { user } = await this.scope(req, org, branchId, true);
    const { version, ...configuration } = parse(vetTemplateSettingsSchema, body);

    return this.db.$transaction(async (tx) => {
      const current = await templateSettings(tx, org, branchId);
      const sameConfiguration =
        current.defaultAddons.length === configuration.defaultAddons.length &&
        current.defaultAddons.every((id) => configuration.defaultAddons.includes(id)) &&
        current.customFields.length === configuration.customFields.length &&
        current.customFields.every(({ id, ar, en }, index) => {
          const field = configuration.customFields[index];
          return field.id === id && field.ar === ar && field.en === en;
        });
      if (sameConfiguration && (current.version === version || current.version === version + 1))
        return current;
      if (current.version !== version) throw new ConflictException();

      const saved = await tx.vetVisitTemplateRevision.createMany({
        data: { organizationId: org, branchId, version: version + 1, configuration, createdBy: user.id },
        skipDuplicates: true,
      });
      if (!saved.count) throw new ConflictException();
      await audit(tx, org, user.id, 'vet.visitTemplates.updated', branchId, { branchId });
      return { version: version + 1, ...configuration };
    });
  }

  @Post(':org/branches') async createBranch(
    @Req() req: Request,
    @Param('org') org: string,
    @Body() body: unknown,
  ) {
    const actor = await authorize(this.db, req, org, 'branches.manage');
    if (
      actor.user.platformAdmin ||
      actor.organization.system !== vetSystem ||
      !vetEntryPermissions.every((p) => actor.membership.role.permissions.includes(p))
    )
      throw new ForbiddenException();
    const { name, address, ...profile } = parse(vetBranchSchema, body);
    return this.db.$transaction(async (tx) => {
      const branch = await tx.branch.create({
        data: {
          organizationId: org,
          name,
          address,
          vetProfile: { create: profile },
        },
        select: { id: true },
      });
      await audit(tx, org, actor.user.id, 'branch.created', branch.id, { branchId: branch.id });
      return branch;
    });
  }
}
