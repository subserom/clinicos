import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import type { Request } from 'express';
import { systemAccess } from './system-access';
import { systemSchema, labSpecialties, type System } from '../../../packages/contracts/src/platform';
import { vetRoles, vetSystem } from '../../../packages/contracts/src/vet';
import { z } from 'zod';
import * as contract from '../../../packages/contracts/src';
import { authenticate, authorize, digest, hashPassword, token, verifyPassword } from './security';
import { database } from './database';
import { DEVELOPER_DEMO_KEY, developerDemoEmail } from './developer-config';

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new BadRequestException({
      code: 'VALIDATION',
      message: 'Invalid input',
      fields: result.error.issues.map((i) => i.path.join('.')),
    });
  return result.data;
}
export function audit(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actorId: string,
  action: string,
  targetId: string,
  context: { branchId?: string; outcome?: 'success' | 'failure' | 'denied' } = {},
) {
  return tx.auditLog.create({
    data: {
      organizationId,
      actorId,
      action,
      targetId,
      branchId: context.branchId,
      outcome: context.outcome || 'success',
    },
  });
}
export async function createOrganization(
  tx: Prisma.TransactionClient,
  userId: string,
  name: string,
  branchName: string,
  actorId: string = userId,
  system: System = 'ClinicOS',
) {
  const organization = await tx.organization.create({ data: { name, system } });
  const organizationId = organization.id;
  const generalPermissions = contract.permissions.filter((p) => !p.startsWith('vet.'));
  const defaultRoles = [
    { name: 'Owner', systemKey: 'owner', permissions: generalPermissions },
    {
      name: 'Administrator',
      systemKey: 'admin',
      permissions: generalPermissions.filter(
        (p) =>
          !p.startsWith('forms.') &&
          !p.startsWith('prescriptions.') &&
          !p.startsWith('orders.') &&
          !p.startsWith('clinical.mental.') &&
          !['roles.manage', 'clinical.manage', 'finance.manage'].includes(p),
      ),
    },
    {
      name: 'Receptionist',
      systemKey: 'receptionist',
      permissions: ['workspace.view', 'patients.manage', 'queue.manage', 'orders.dispatch'],
    },
    {
      name: 'Doctor',
      systemKey: 'doctor',
      permissions: [
        'workspace.view',
        'patients.manage',
        'queue.manage',
        'clinical.manage',
        'forms.view',
        'forms.use',
        'prescriptions.manage',
        'orders.manage',
        'orders.dispatch',
        'finance.manage',
        'settings.manage',
      ],
    },
    { name: 'Auditor', systemKey: 'auditor', permissions: ['workspace.view', 'audit.view'] },
  ];
  for (const role of system === vetSystem ? vetRoles : defaultRoles)
    await tx.role.create({ data: { ...role, organizationId } });
  const owner = await tx.role.findUniqueOrThrow({
    where: { organizationId_systemKey: { organizationId, systemKey: 'owner' } },
  });
  await tx.membership.create({
    data: { organizationId, userId, roleId: owner.id, organizationWide: true },
  });
  await tx.branch.create({ data: { organizationId, name: branchName } });
  await audit(tx, organizationId, actorId, 'organization.created', organizationId);
  return organization;
}

@Injectable()
export class ClinicService {
  readonly db = database();
  async onModuleInit() {
    // Temporary passwordless sessions must never survive an API restart/configuration change.
    await this.db.session.deleteMany({ where: { developerDemo: true } });
  }
  async onModuleDestroy() {
    await this.db.$disconnect();
  }
  async newSession(userId: string) {
    const raw = token();
    await this.db.session.create({
      data: {
        tokenHash: digest(raw),
        userId,
        expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000),
      },
    });
    return raw;
  }
  async changePassword(req: Request, body: unknown) {
    const user = await authenticate(this.db, req);
    if (user.developerDemoKey) throw new ForbiddenException();
    const input = parse(
      z.strictObject({
        currentPassword: contract.passwordSchema,
        newPassword: contract.passwordSchema,
      }),
      body,
    );
    if (!(await verifyPassword(input.currentPassword, user.passwordHash)))
      throw new UnauthorizedException();
    if (input.currentPassword === input.newPassword)
      throw new BadRequestException('Choose a different password');
    const passwordHash = await hashPassword(input.newPassword);
    await this.db.$transaction(async (tx) => {
      const changed = await tx.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash, mustChangePassword: false },
      });
      if (changed.count !== 1) throw new ConflictException();
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.platformEvent.create({
        data: {
          actorId: user.id,
          actorName: user.name,
          action: 'password.changed',
          before: Prisma.JsonNull,
          after: { sessionsRevoked: true },
        },
      });
    });
    return { ok: true };
  }
  async register(body: unknown) {
    const input = parse(contract.registerSchema, body);
    const passwordHash = await hashPassword(input.password);
    const user = await this.db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: input.name, username: input.username, passwordHash },
      });
      await createOrganization(tx, user.id, input.organizationName, input.branchName);
      return user;
    });
    return this.newSession(user.id);
  }
  async developerLogin(body: unknown) {
    const email = developerDemoEmail();
    if (!email) throw new NotFoundException();
    parse(z.strictObject({}), body);
    // Unusable, fresh random password: this account is not accessible through password login.
    const passwordHash = await hashPassword(token());
    return this.db.$transaction(async (tx) => {
      const user = await tx.user.upsert({
        where: { developerDemoKey: DEVELOPER_DEMO_KEY },
        update: {},
        create: {
          email,
          username: 'developer_demo',
          name: 'مطوّر تجريبي',
          passwordHash,
          platformAdmin: true,
          developerDemoKey: DEVELOPER_DEMO_KEY,
        },
      });
      // Never promote an ordinary email collision, rename a different identity or restore revoked admin access.
      if (user.email !== email || !user.platformAdmin) throw new ForbiddenException();
      const raw = token();
      await tx.session.create({
        data: {
          tokenHash: digest(raw),
          userId: user.id,
          developerDemo: true,
          expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000),
        },
      });
      return raw;
    });
  }
  async login(body: unknown) {
    const input = parse(
      contract.loginSchema.extend({
        system: systemSchema.optional(),
        specialty: z.enum(labSpecialties).optional(),
      }),
      body,
    );
    const user = await this.db.user.findUnique({ where: { username: input.username } });
    // Equal-cost dummy scrypt for unknown accounts.
    const valid = await verifyPassword(
      input.password,
      user?.passwordHash || `scrypt$00000000000000000000000000000000$${'00'.repeat(64)}`,
    );
    if (!user || !user.active || !valid || user.developerDemoKey)
      throw new UnauthorizedException('Invalid credentials');
    if (input.system && !user.platformAdmin && !user.mustChangePassword)
      await systemAccess(this.db, user.id, input.system, input.specialty);
    await this.db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return this.newSession(user.id);
  }
  async signup(body: unknown) {
    const input = parse(contract.signupSchema, body);
    const user = await this.db.user.create({
      data: {
        name: input.name,
        username: input.username,
        passwordHash: await hashPassword(input.password),
      },
    });
    return this.newSession(user.id);
  }
  async logout(req: Request) {
    const raw = req.cookies?.clinicos_session;
    if (typeof raw === 'string')
      await this.db.session.deleteMany({ where: { tokenHash: digest(raw) } });
  }
  async me(req: Pick<Request, 'cookies' | 'path' | 'url'>): Promise<contract.Identity> {
    const user = await authenticate(this.db, req);
    const memberships = await this.db.membership.findMany({
      where: { userId: user.id, active: true },
      include: {
        role: true,
        branches: true,
        organization: { include: { branches: { orderBy: { createdAt: 'asc' } } } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return {
      user: {
        id: user.id,
        name: user.name,
        username: user.username || '',
        email: user.email,
        platformAdmin: user.platformAdmin,
        mustChangePassword: user.mustChangePassword,
      },
      workspaces: memberships.map((m) => ({
        id: m.organizationId,
        name: m.organization.name,
        system: m.organization.system,
        ...(m.organization.system === 'LabOS'
          ? {
              labSpecialties: labSpecialties.filter(
                (key) => m.labScopes.includes(key) && m.organization.labSpecialties.includes(key),
              ),
            }
          : {}),
        clinicMode: m.organization.clinicMode as 'comprehensive' | 'separate' | null,
        roleKey: m.role.systemKey,
        timezone: m.organization.timezone,
        currency: m.organization.currency,
        locale: m.organization.locale,
        roleName: m.role.name,
        permissions: m.role.permissions,
        organizationWide: m.organizationWide,
        branches: m.organization.branches
          .filter(
            (b) =>
              b.clinicActive && (m.organizationWide || m.branches.some((g) => g.branchId === b.id)),
          )
          .map((b) => ({ id: b.id, name: b.name, address: b.address })),
      })),
    };
  }
  async organization(req: Request, body: unknown) {
    const user = await authenticate(this.db, req);
    if (!user.platformAdmin) throw new ForbiddenException();
    const input = parse(contract.organizationSchema, body);
    return this.db.$transaction((tx) =>
      createOrganization(tx, user.id, input.name, input.branchName),
    );
  }
  async branches(req: Request, id: string, body?: unknown) {
    const { user, membership } = await authorize(
      this.db,
      req,
      id,
      body === undefined ? 'workspace.view' : 'branches.manage',
    );
    if (body === undefined)
      return this.db.branch.findMany({
        where: {
          organizationId: id,
          ...(!membership.organizationWide
            ? { id: { in: membership.branches.map((b) => b.branchId) } }
            : {}),
        },
        orderBy: { createdAt: 'asc' },
      });
    const organization = await this.db.organization.findUniqueOrThrow({ where: { id } });
    if (organization.system === 'ClinicOS')
      throw new ForbiddenException({
        code: 'USE_CLINIC_SITES',
        message: 'Use clinic location management',
      });
    if (organization.system === vetSystem)
      throw new ForbiddenException({
        code: 'USE_VET_BRANCHES',
        message: 'Use VetOS branch management',
      });
    const input = parse(contract.branchSchema, body);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${id}::uuid FOR UPDATE`;
      if (await tx.branch.findFirst({ where: { organizationId: id, name: input.name } }))
        throw new ConflictException();
      const branch = await tx.branch.create({ data: { ...input, organizationId: id } });
      if ((await tx.organization.findUniqueOrThrow({ where: { id } })).system === 'ClinicOS+')
        await tx.complexDestination.create({
          data: {
            organizationId: id,
            branchId: branch.id,
            name: branch.name,
            kind: 'doctor',
            room: branch.address,
          },
        });
      await audit(tx, id, user.id, 'branch.created', branch.id);
      return branch;
    });
  }
  async dashboard(req: Request, id: string, branch?: string) {
    const { membership } = await authorize(this.db, req, id, 'workspace.view', branch);
    if (branch) {
      parse(z.uuid(), branch);
      if (!(await this.db.branch.findFirst({ where: { organizationId: id, id: branch } })))
        throw new NotFoundException();
    }
    const branchFilter = branch
      ? { id: branch }
      : !membership.organizationWide
        ? { id: { in: membership.branches.map((b) => b.branchId) } }
        : {};
    const branches = await this.db.branch.count({ where: { organizationId: id, ...branchFilter } });
    const members = await this.db.membership.count({
      where: {
        organizationId: id,
        active: true,
        ...(branch
          ? { OR: [{ organizationWide: true }, { branches: { some: { branchId: branch } } }] }
          : !membership.organizationWide
            ? {
                OR: [
                  { organizationWide: true },
                  {
                    branches: {
                      some: { branchId: { in: membership.branches.map((b) => b.branchId) } },
                    },
                  },
                ],
              }
            : {}),
      },
    });
    return { branches, members, clinicalMetricsAvailable: false, financialMetricsAvailable: false };
  }
  async roles(req: Request, id: string, body?: unknown) {
    const { user, membership } = await authorize(
      this.db,
      req,
      id,
      body === undefined ? 'staff.manage' : 'roles.manage',
    );
    if (body === undefined)
      return this.db.role.findMany({ where: { organizationId: id }, orderBy: { name: 'asc' } });
    const input = parse(contract.roleSchema, body);
    if (input.permissions.some((p) => !membership.role.permissions.includes(p)))
      throw new ForbiddenException();
    return this.db.$transaction(async (tx) => {
      const role = await tx.role.create({ data: { ...input, organizationId: id } });
      await audit(tx, id, user.id, 'role.created', role.id);
      return role;
    });
  }
  async members(req: Request, id: string, page: unknown) {
    await authorize(this.db, req, id, 'staff.manage');
    const pagination = parse(contract.pageSchema, { page });
    return this.db.membership.findMany({
      where: { organizationId: id },
      select: {
        id: true,
        active: true,
        organizationWide: true,
        role: { select: { name: true, systemKey: true } },
        user: { select: { name: true, username: true } },
        branches: { select: { branchId: true } },
      },
      skip: (pagination.page - 1) * 50,
      take: 50,
      orderBy: { createdAt: 'asc' },
    });
  }
  async updateMember(req: Request, id: string, memberId: string, body: unknown) {
    const { user, membership } = await authorize(this.db, req, id, 'staff.manage');
    parse(z.uuid(), memberId);
    const input = parse(contract.memberSchema, body);
    return this.db.$transaction(async (tx) => {
      const member = await tx.membership.findFirst({
        where: { id: memberId, organizationId: id },
        include: { role: true },
      });
      if (!member) throw new NotFoundException();
      if (
        member.role.systemKey === 'owner' ||
        member.userId === user.id ||
        member.role.permissions.some((p) => !membership.role.permissions.includes(p))
      )
        throw new ForbiddenException();
      await tx.membership.update({ where: { id: member.id }, data: input });
      await audit(tx, id, user.id, 'membership.updated', member.id);
      return { ok: true };
    });
  }
  async invite(req: Request, id: string, body: unknown) {
    const { user, membership } = await authorize(this.db, req, id, 'staff.manage');
    const input = parse(contract.inviteSchema, body);
    const raw = token();
    await this.db.$transaction(async (tx) => {
      const role = await tx.role.findFirst({ where: { organizationId: id, id: input.roleId } });
      if (
        !role ||
        role.systemKey === 'owner' ||
        role.permissions.some((p) => !membership.role.permissions.includes(p))
      )
        throw new ForbiddenException();
      const ids = [...new Set(input.branchIds)];
      if (
        (await tx.branch.count({ where: { organizationId: id, id: { in: ids } } })) !== ids.length
      )
        throw new ForbiddenException();
      const invitation = await tx.invitation.create({
        data: {
          ...input,
          branchIds: ids,
          organizationId: id,
          tokenHash: digest(raw),
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });
      await audit(tx, id, user.id, 'invitation.created', invitation.id);
    });
    return { token: raw }; // Returned once to the administrator; never persisted or logged in plaintext.
  }
  async accept(req: Request, body: unknown) {
    const user = await authenticate(this.db, req);
    const { token: raw } = parse(contract.acceptSchema, body);
    return this.db.$transaction(async (tx) => {
      const invitation = await tx.invitation.findUnique({ where: { tokenHash: digest(raw) } });
      if (
        !invitation ||
        !(invitation.username
          ? invitation.username === user.username
          : invitation.email && user.email && invitation.email === user.email) ||
        invitation.acceptedAt ||
        invitation.expiresAt <= new Date()
      )
        throw new BadRequestException();
      const consumed = await tx.invitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() },
      });
      if (consumed.count !== 1) throw new ConflictException();
      const member = await tx.membership.create({
        data: {
          userId: user.id,
          organizationId: invitation.organizationId,
          roleId: invitation.roleId,
          organizationWide: invitation.organizationWide,
        },
      });
      for (const branchId of invitation.branchIds)
        await tx.membershipBranch.create({
          data: { organizationId: invitation.organizationId, membershipId: member.id, branchId },
        });
      await audit(tx, invitation.organizationId, user.id, 'invitation.accepted', invitation.id);
      return { ok: true };
    });
  }
  async settings(req: Request, id: string, body: unknown) {
    const { user } = await authorize(this.db, req, id, 'settings.manage');
    const input = parse(contract.settingsSchema, body);
    return this.db.$transaction(async (tx) => {
      const updated = await tx.organization.update({ where: { id }, data: input });
      await audit(tx, id, user.id, 'settings.updated', id);
      return updated;
    });
  }
  async audits(req: Request, id: string, page: unknown) {
    await authorize(this.db, req, id, 'audit.view');
    const pagination = parse(contract.pageSchema, { page });
    return this.db.auditLog.findMany({
      where: { organizationId: id },
      orderBy: { createdAt: 'desc' },
      skip: (pagination.page - 1) * 50,
      take: 50,
    });
  }
  async platform(req: Request, page: unknown) {
    const user = await authenticate(this.db, req);
    if (!user.platformAdmin) throw new ForbiddenException();
    const pagination = parse(contract.pageSchema, { page });
    return this.db.organization.findMany({
      select: {
        id: true,
        name: true,
        createdAt: true,
        _count: { select: { branches: true, memberships: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (pagination.page - 1) * 50,
      take: 50,
    });
  }
  async platformClients(req: Request, page: unknown) {
    const actor = await authenticate(this.db, req);
    if (!actor.platformAdmin) throw new ForbiddenException();
    const pagination = parse(contract.pageSchema, { page });
    return this.db.organization.findMany({
      select: {
        id: true,
        name: true,
        clientType: true,
        specialty: true,
        createdAt: true,
        ownerAccount: { select: { name: true, username: true } },
        _count: { select: { branches: true, memberships: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
      skip: (pagination.page - 1) * 50,
    });
  }
  async provisionClient(req: Request, body: unknown) {
    const actor = await authenticate(this.db, req);
    if (!actor.platformAdmin) throw new ForbiddenException();
    const input = parse(contract.provisionClientSchema, body);
    const passwordHash = await hashPassword(input.password);
    return this.db.$transaction(async (tx) => {
      const owner = await tx.user.create({
        data: {
          name: input.accountName,
          username: input.username,
          passwordHash,
          platformAdmin: false,
        },
      });
      const organization = await createOrganization(
        tx,
        owner.id,
        input.organizationName,
        input.branchName,
        actor.id,
      );
      await tx.organization.update({
        where: { id: organization.id },
        data: {
          system: input.clientType === 'medical_complex' ? 'ClinicOS+' : 'ClinicOS',
          clientType: input.clientType,
          specialty: input.clientType === 'doctor' ? input.specialty : null,
          ownerAccountId: owner.id,
        },
      });
      await audit(tx, organization.id, actor.id, 'client.provisioned', owner.id);
      return {
        id: organization.id,
        name: organization.name,
        clientType: input.clientType,
        specialty: input.clientType === 'doctor' ? input.specialty : null,
        username: owner.username,
      };
    });
  }
}
