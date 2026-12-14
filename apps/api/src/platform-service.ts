import { effectivePeriods } from './system-access';
import {
  Injectable,
  Inject,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { ClinicService, createOrganization, parse } from './service';
import { authenticate, hashPassword, digest } from './security';
import * as p from '../../../packages/contracts/src/platform';
import { vetPermissions, vetSystem } from '../../../packages/contracts/src/vet';
import { baghdadDay, addDays } from '../../../packages/config/src/clinic-time';
type Tx = Prisma.TransactionClient;
@Injectable()
export class PlatformService {
  constructor(@Inject(ClinicService) readonly foundation: ClinicService) {}
  get db() {
    return this.foundation.db;
  }
  async owner(req: Request) {
    const actor = await authenticate(this.db, req);
    if (!actor.platformAdmin) throw new ForbiddenException();
    return actor;
  }
  async event(
    tx: Tx,
    actor: { id: string; name: string },
    action: string,
    organizationId: string | null,
    before: unknown,
    after: unknown,
  ) {
    return tx.platformEvent.create({
      data: {
        actorId: actor.id,
        actorName: actor.name,
        action,
        organizationId,
        before: before === null ? Prisma.JsonNull : (before as Prisma.InputJsonValue),
        after: after === null ? Prisma.JsonNull : (after as Prisma.InputJsonValue),
      },
    });
  }
  async config(req: Request) {
    await this.owner(req);
    const row = await this.db.platformConfig.findUnique({ where: { id: 'platform' } });
    if (!row) return p.defaultConfig;
    const config = row.value as typeof p.defaultConfig;
    const plans = config.plans.some((plan) => plan.system === vetSystem)
      ? config.plans
      : [...config.plans, ...p.defaultConfig.plans.filter((plan) => plan.system === vetSystem)];
    return { ...config, plans, version: row.version };
  }
  async updateConfig(req: Request, body: unknown) {
    const actor = await this.owner(req),
      input = parse(p.platformConfigSchema, body);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('platform-config'))`;
      const before = await tx.platformConfig.findUnique({ where: { id: 'platform' } });
      if ((before?.version || 0) !== input.version) throw new ConflictException();
      const { version, ...value } = input;
      await tx.platformConfig.upsert({
        where: { id: 'platform' },
        create: { value, version: 1 },
        update: { value, version: { increment: 1 } },
      });
      await this.event(
        tx,
        actor,
        'settings.updated',
        null,
        before?.value || p.defaultConfig,
        value,
      );
      return { ...value, version: version + 1 };
    });
  }
  async entities(req: Request, query: Record<string, unknown>) {
    await this.owner(req);
    const q = parse(
      z.object({
        search: z.string().max(120).default(''),
        system: p.systemSchema.optional(),
        status: z.enum(['active', 'trial', 'expired', 'scheduled', 'none']).optional(),
        page: z.coerce.number().int().min(1).max(10000).default(1),
      }),
      query,
    );
    const where = {
      ...(q.system ? { system: q.system } : {}),
      ...(q.search
        ? {
            OR: [
              { name: { contains: q.search, mode: 'insensitive' as const } },
              { phone: { contains: q.search } },
            ],
          }
        : {}),
    };
    // Filter period state before pagination; only administrative metadata is selected.
    const rows = await this.db.organization.findMany({
      where,
      select: {
        id: true,
        name: true,
        system: true,
        phone: true,
        governorate: true,
        accessEnabled: true,
        labSpecialties: true,
        specialty: true,
        createdAt: true,
        ownerAccount: { select: { id: true, name: true, username: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const periods = await effectivePeriods(
      this.db,
      await this.db.platformPeriod.findMany({
        where: { organizationId: { in: rows.map((r) => r.id) } },
        orderBy: { startsOn: 'desc' },
      }),
    );
    const receipts = await this.db.platformReceipt.findMany({
      where: { organizationId: { in: rows.map((r) => r.id) } },
      orderBy: { receivedOn: 'desc' },
    });
    const mapped = rows
      .map((row) => {
        const own = periods.filter((v) => v.organizationId === row.id);
        return {
          ...row,
          state: p.subscriptionState(own),
          periods: own.map((v) => {
            const paid = receipts
              .filter((r) => r.periodId === v.id)
              .reduce((a, r) => a + r.amount, 0);
            return { ...v, paid, remaining: v.price - paid };
          }),
          receipts: receipts.filter((r) => r.organizationId === row.id),
          suggestedStart: p.suggestedStart(own),
        };
      })
      .filter((v) => !q.status || v.state === q.status);
    return {
      items: mapped.slice((q.page - 1) * 50, q.page * 50),
      total: mapped.length,
      page: q.page,
    };
  }
  async overview(req: Request) {
    await this.owner(req);
    const entities = await this.entities(req, {});
    const all = await this.db.organization.findMany({
        select: { id: true, system: true, accessEnabled: true },
      }),
      periods = await effectivePeriods(this.db, await this.db.platformPeriod.findMany()),
      today = baghdadDay();
    const config = await this.config(req);
    const receipts = await this.db.platformReceipt.aggregate({
      where: { receivedOn: { gte: today.slice(0, 7) + '-01', lte: today } },
      _sum: { amount: true },
    });
    const counts = Object.fromEntries(
      p.systems.map((system) => [
        system,
        all.filter(
          (o) =>
            o.system === system &&
            o.accessEnabled &&
            ['active', 'trial'].includes(
              p.subscriptionState(periods.filter((v) => v.organizationId === o.id)),
            ),
        ).length,
      ]),
    );
    const expiring = periods.filter(
      (v) => v.endsOn && v.endsOn >= today && v.endsOn <= addDays(today, config.expiryWarningDays),
    );
    return {
      counts,
      trials: all.filter(
        (o) => p.subscriptionState(periods.filter((v) => v.organizationId === o.id)) === 'trial',
      ).length,
      expiring: expiring.length,
      collected: receipts._sum.amount || 0,
      followUp: entities.items
        .filter(
          (o) =>
            o.state === 'expired' ||
            o.periods.some((v) => v.endsOn && v.endsOn <= addDays(today, config.expiryWarningDays)),
        )
        .slice(0, 15),
    };
  }
  async insertPeriod(
    tx: Tx,
    actor: { id: string; name: string },
    orgId: string,
    input: z.infer<typeof p.periodSchema>,
  ) {
    const end = p.periodEnd(input);
    if (input.endsOn !== undefined && input.kind !== 'free' && input.endsOn !== end)
      throw new BadRequestException('Invalid period end');
    if (input.paid && (input.receivedOn || baghdadDay()) > baghdadDay())
      throw new BadRequestException();
    const existing = await tx.platformPeriod.findUnique({
      where: { requestKey: input.requestKey },
    });
    if (existing) {
      if (
        existing.organizationId !== orgId ||
        existing.price !== input.price ||
        existing.startsOn !== input.startsOn ||
        existing.endsOn !== end ||
        existing.kind !== input.kind ||
        existing.trial !== input.trial ||
        existing.planName !== input.planName
      )
        throw new ConflictException('Request key reused');
      const receipt = await tx.platformReceipt.findUnique({
        where: { requestKey: input.requestKey },
      });
      if (
        (receipt?.amount || 0) !== input.paid ||
        (receipt &&
          (receipt.method !== input.method ||
            receipt.receivedOn !== (input.receivedOn || baghdadDay())))
      )
        throw new ConflictException('Request key reused');
      return existing;
    }
    const previous = await effectivePeriods(
      tx,
      await tx.platformPeriod.findMany({ where: { organizationId: orgId } }),
    );
    for (const period of previous) {
      if (
        period.startsOn > (end || '9999-12-31') ||
        (period.endsOn && period.endsOn < input.startsOn)
      )
        continue;
      if (period.kind === 'free' && !period.endsOn && input.startsOn > period.startsOn) {
        const endsOn = addDays(input.startsOn, -1);
        await tx.platformPeriodEnd.create({ data: { periodId: period.id, endsOn } });
        await this.event(
          tx,
          actor,
          'subscription.closed',
          orgId,
          { startsOn: period.startsOn, endsOn: null, price: period.price },
          { endsOn },
        );
      } else throw new ConflictException('Subscription periods overlap');
    }
    const row = await tx.platformPeriod.create({
      data: {
        organizationId: orgId,
        planName: input.planName,
        kind: input.kind,
        trial: input.trial,
        startsOn: input.startsOn,
        endsOn: end,
        price: input.price,
        requestKey: input.requestKey,
      },
    });
    await this.event(
      tx,
      actor,
      previous.length ? 'subscription.renewed' : 'subscription.created',
      orgId,
      null,
      row,
    );
    if (input.paid)
      await this.insertReceipt(tx, actor, orgId, {
        periodId: row.id,
        amount: input.paid,
        receivedOn: input.receivedOn || baghdadDay(),
        method: input.method,
        requestKey: input.requestKey,
      });
    return row;
  }
  async insertReceipt(
    tx: Tx,
    actor: { id: string; name: string },
    orgId: string,
    input: z.infer<typeof p.receiptSchema>,
  ) {
    const existing = await tx.platformReceipt.findUnique({
      where: { requestKey: input.requestKey },
    });
    if (existing) {
      if (
        existing.organizationId !== orgId ||
        existing.periodId !== input.periodId ||
        existing.amount !== input.amount ||
        existing.receivedOn !== input.receivedOn ||
        existing.method !== input.method
      )
        throw new ConflictException('Request key reused');
      return existing;
    }
    const period = await tx.platformPeriod.findFirst({
      where: { id: input.periodId, organizationId: orgId },
    });
    if (!period) throw new NotFoundException();
    const paid = await tx.platformReceipt.aggregate({
      where: { periodId: period.id },
      _sum: { amount: true },
    });
    if ((paid._sum.amount || 0) + input.amount > period.price)
      throw new ConflictException('Payment exceeds balance');
    const receipt = await tx.platformReceipt.create({ data: { ...input, organizationId: orgId } });
    await this.event(tx, actor, 'payment.recorded', orgId, null, receipt);
    return receipt;
  }
  async locked<T>(orgId: string, fn: (tx: Tx) => Promise<T>) {
    parse(z.uuid(), orgId);
    return this.db.$transaction(async (tx) => {
      const row = await tx.$queryRaw<
        unknown[]
      >`SELECT id FROM "Organization" WHERE id=${orgId}::uuid FOR UPDATE`;
      if (!row.length) throw new NotFoundException();
      return fn(tx);
    });
  }
  async period(req: Request, orgId: string, body: unknown) {
    const actor = await this.owner(req),
      input = parse(p.periodSchema, body);
    return this.locked(orgId, (tx) => this.insertPeriod(tx, actor, orgId, input));
  }
  async receipt(req: Request, orgId: string, body: unknown) {
    const actor = await this.owner(req),
      input = parse(p.receiptSchema, body);
    return this.locked(orgId, (tx) => this.insertReceipt(tx, actor, orgId, input));
  }
  async createEntity(req: Request, body: unknown) {
    const actor = await this.owner(req),
      input = parse(p.entitySchema, body),
      temporary = !input.password,
      password = input.password || randomBytes(6).toString('hex'),
      passwordHash = await hashPassword(password);
    return this.db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: input.accountName,
          username: input.username,
          passwordHash,
          mustChangePassword: temporary,
        },
      });
      const org = await createOrganization(
        tx,
        user.id,
        input.name,
        input.system === vetSystem ? input.name : 'الفرع الرئيسي',
        actor.id,
        input.system,
      );
      const updated = await tx.organization.update({
        where: { id: org.id },
        data: {
          ...(input.system === 'ClinicOS' ? { clinicMode: null, specialty: input.specialty } : {}),
          phone: input.phone,
          governorate: input.governorate,
          labSpecialties: input.labSpecialties,
          ownerAccountId: user.id,
          clientType:
            input.system === 'ClinicOS+'
              ? 'medical_complex'
              : input.system === 'ClinicOS'
                ? 'doctor'
                : null,
        },
      });
      if (input.vet) {
        const branch = await tx.branch.findFirstOrThrow({ where: { organizationId: org.id } });
        const { address, ...profile } = input.vet;
        await tx.branch.update({
          where: { id: branch.id },
          data: {
            address,
            vetProfile: {
              create: {
                ...profile,
                doctorName: input.accountName,
                phone: input.phone,
                governorate: input.governorate,
              },
            },
          },
        });
      }
      if (input.system === 'ClinicOS')
        await tx.branch.updateMany({
          where: { organizationId: org.id },
          data: { clinicActive: false },
        });
      await tx.membership.update({
        where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
        data: { labScopes: input.labSpecialties },
      });
      await this.event(tx, actor, 'entity.created', org.id, null, {
        name: org.name,
        system: input.system,
        username: user.username,
      });
      await this.insertPeriod(tx, actor, org.id, input.period);
      return { id: updated.id, temporaryPassword: temporary ? password : undefined };
    });
  }
  async updateEntity(req: Request, orgId: string, body: unknown) {
    const actor = await this.owner(req),
      input = parse(p.entityUpdateSchema, body);
    return this.locked(orgId, async (tx) => {
      const before = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
      if (input.labSpecialties && before.system !== 'LabOS') throw new BadRequestException();
      if (input.specialty !== undefined && before.system !== 'ClinicOS') throw new BadRequestException();
      const after = await tx.organization.update({ where: { id: orgId }, data: input });
      if (input.labSpecialties) {
        const members = await tx.membership.findMany({ where: { organizationId: orgId } });
        for (const m of members)
          await tx.membership.update({
            where: { id: m.id },
            data: {
              labScopes: m.labScopes.filter((s) =>
                input.labSpecialties!.includes(s as (typeof p.labSpecialties)[number]),
              ),
            },
          });
      }
      await this.event(
        tx,
        actor,
        input.accessEnabled === undefined ? 'entity.updated' : 'access.updated',
        orgId,
        {
          name: before.name,
          phone: before.phone,
          governorate: before.governorate,
          accessEnabled: before.accessEnabled,
          labSpecialties: before.labSpecialties,
        },
        { ...input },
      );
      return { ok: true };
    });
  }
  async accounts(req: Request, query: Record<string, unknown>) {
    await this.owner(req);
    const q = parse(
      z.object({
        search: z.string().max(120).default(''),
        system: p.systemSchema.optional(),
        active: z.enum(['true', 'false']).optional(),
        page: z.coerce.number().int().min(1).default(1),
      }),
      query,
    );
    const rows = await this.db.membership.findMany({
      where: {
        ...(q.system ? { organization: { system: q.system } } : {}),
        user: {
          platformAdmin: false,
          ...(q.active ? { active: q.active === 'true' } : {}),
          ...(q.search
            ? {
                OR: [
                  { name: { contains: q.search, mode: 'insensitive' } },
                  { username: { contains: q.search, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            active: true,
            lastLoginAt: true,
            mustChangePassword: true,
          },
        },
        organization: { select: { id: true, name: true, system: true, labSpecialties: true } },
        role: { select: { permissions: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      skip: (q.page - 1) * 50,
    });
    return rows;
  }
  async createAccount(req: Request, body: unknown) {
    const actor = await this.owner(req),
      input = parse(p.accountSchema, body),
      password = input.password || randomBytes(6).toString('hex'),
      passwordHash = await hashPassword(password);
    return this.locked(input.organizationId, async (tx) => {
      const org = await tx.organization.findUniqueOrThrow({ where: { id: input.organizationId } });
      if (input.labScopes.some((s) => !org.labSpecialties.includes(s)))
        throw new BadRequestException();
      if (org.system === vetSystem && input.permissions.some((p) => !vetPermissions.includes(p)))
        throw new BadRequestException();
      const user = await tx.user.create({
        data: {
          name: input.name,
          username: input.username,
          passwordHash,
          mustChangePassword: !input.password,
        },
      });
      const role = await tx.role.create({
        data: { organizationId: org.id, name: 'مسؤول ' + user.id, permissions: input.permissions },
      });
      const membership = await tx.membership.create({
        data: {
          organizationId: org.id,
          userId: user.id,
          roleId: role.id,
          organizationWide: !(org.system === 'ClinicOS' && org.clinicMode === 'separate'),
          labScopes: input.labScopes,
        },
      });
      if (org.system === 'ClinicOS' && org.clinicMode === 'separate') {
        const first = await tx.branch.findFirst({
          where: { organizationId: org.id, clinicActive: true },
          orderBy: { createdAt: 'asc' },
        });
        if (first)
          await tx.membershipBranch.create({
            data: { membershipId: membership.id, organizationId: org.id, branchId: first.id },
          });
      }
      await this.event(tx, actor, 'account.created', org.id, null, {
        username: user.username,
        permissions: input.permissions,
        labScopes: input.labScopes,
      });
      return { id: user.id, temporaryPassword: !input.password ? password : undefined };
    });
  }
  async updateAccount(req: Request, id: string, body: unknown) {
    const actor = await this.owner(req),
      input = parse(p.accountUpdateSchema, body);
    parse(z.uuid(), id);
    return this.db.$transaction(async (tx) => {
      const member = await tx.membership.findUnique({
        where: { id },
        include: { organization: true, user: true, role: true },
      });
      if (!member || member.user.platformAdmin) throw new ForbiddenException();
      if (input.labScopes?.some((s) => !member.organization.labSpecialties.includes(s)))
        throw new BadRequestException();
      if (
        member.organization.system === vetSystem &&
        input.permissions?.some((p) => !vetPermissions.includes(p))
      )
        throw new BadRequestException();
      const before = {
        name: member.user.name,
        active: member.user.active,
        permissions: member.role.permissions,
        labScopes: member.labScopes,
      };
      if (input.active !== undefined || input.name)
        await tx.user.update({
          where: { id: member.userId },
          data: { active: input.active, name: input.name },
        });
      if (input.active === false) await tx.session.deleteMany({ where: { userId: member.userId } });
      if (input.permissions) {
        const role = await tx.role.create({
          data: {
            organizationId: member.organizationId,
            name: 'صلاحيات ' + randomBytes(12).toString('hex'),
            permissions: input.permissions,
          },
        });
        await tx.membership.update({ where: { id }, data: { roleId: role.id } });
      }
      if (input.labScopes)
        await tx.membership.update({ where: { id }, data: { labScopes: input.labScopes } });
      await this.event(tx, actor, 'permissions.updated', member.organizationId, before, input);
      return { ok: true };
    });
  }
  async reset(req: Request, id: string) {
    const actor = await this.owner(req);
    parse(z.uuid(), id);
    const password = randomBytes(6).toString('hex'),
      passwordHash = await hashPassword(password);
    return this.db.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id } });
      if (!user || user.platformAdmin) throw new ForbiddenException();
      await tx.user.update({ where: { id }, data: { passwordHash, mustChangePassword: true } });
      await tx.session.deleteMany({ where: { userId: id } });
      const org = await tx.membership.findFirst({ where: { userId: id } });
      await this.event(tx, actor, 'password.reset', org?.organizationId || null, null, {
        userId: id,
      });
      return { temporaryPassword: password };
    });
  }
  async events(req: Request, query: Record<string, unknown>) {
    await this.owner(req);
    const q = parse(
      z.object({
        search: z.string().max(120).default(''),
        organizationId: z.uuid().optional(),
        action: z.string().max(100).optional(),
        from: p.daySchema.optional(),
        page: z.coerce.number().int().min(1).default(1),
      }),
      query,
    );
    const matched = q.search
      ? await this.db.organization.findMany({
          where: { name: { contains: q.search, mode: 'insensitive' } },
          select: { id: true },
        })
      : [];
    const events = await this.db.platformEvent.findMany({
      where: {
        ...(q.organizationId ? { organizationId: q.organizationId } : {}),
        ...(q.action ? { action: q.action } : {}),
        ...(q.from ? { createdAt: { gte: new Date(q.from + 'T00:00:00+03:00') } } : {}),
        ...(q.search
          ? {
              OR: [
                { actorName: { contains: q.search, mode: 'insensitive' } },
                { action: { contains: q.search, mode: 'insensitive' } },
                { organizationId: { in: matched.map((v) => v.id) } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      skip: (q.page - 1) * 50,
    });
    const orgs = await this.db.organization.findMany({
      where: { id: { in: events.map((e) => e.organizationId).filter((v): v is string => !!v) } },
      select: { id: true, name: true },
    });
    return events.map((e) => ({
      ...e,
      organizationName: orgs.find((o) => o.id === e.organizationId)?.name || null,
    }));
  }
  async sessions(req: Request) {
    const actor = await this.owner(req);
    const rows = await this.db.session.findMany({
      where: { userId: actor.id, expiresAt: { gt: new Date() } },
      select: { createdAt: true, expiresAt: true, tokenHash: true },
      orderBy: { createdAt: 'desc' },
    });
    const current = digest(req.cookies.clinicos_session);
    return rows.map((r) => ({
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
      current: r.tokenHash === current,
    }));
  }
  async revokeOthers(req: Request) {
    const actor = await this.owner(req);
    return this.db.$transaction(async (tx) => {
      await tx.session.deleteMany({
        where: { userId: actor.id, tokenHash: { not: digest(req.cookies.clinicos_session) } },
      });
      await this.event(tx, actor, 'sessions.revoked', null, null, { otherSessions: true });
      return { ok: true };
    });
  }
}
