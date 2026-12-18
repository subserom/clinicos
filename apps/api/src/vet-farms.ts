import {
  BadRequestException,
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
  Query,
  Req,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID, createHash } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import { vetAnimalInput } from '../../../packages/contracts/src/vet-animals';
import { daySchema } from '../../../packages/contracts/src/platform';
import {
  farmClinicTypes,
  vetFarmInput,
  vetHerdInput,
  vetFarmMotion,
  vetFarmEventInput,
  vetReproductionCreate,
  vetReproductionUpdate,
} from '../../../packages/contracts/src/vet-farms';
import { registerVetAnimalForOwner, vetBranchScope, type VetBranchScope } from './vet-animals';
import { dispenseVetStock } from './vet-stock';
import { audit, ClinicService, parse } from './service';

type Tx = Prisma.TransactionClient;
const key = ({ organizationId, branchId }: VetBranchScope) => ({ organizationId, branchId });
const hash = (payload: unknown) =>
  createHash('sha256').update(JSON.stringify(payload)).digest('hex');
const paging = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) });
const filter = paging.extend({
  herdId: z.uuid().optional(),
  from: daySchema.optional(),
  to: daySchema.optional(),
  action: z
    .enum([
      'visit',
      'production',
      'group_care',
      'isolation_review',
      'add',
      'purchase',
      'sale',
      'birth',
      'death',
      'transfer',
      'isolate',
      'return',
    ])
    .optional(),
});
function pages<T>(rows: T[]) {
  return { rows: rows.slice(0, 15), more: rows.length > 15 };
}

@Controller('api/vet/:org/branches/:branch')
export class VetFarmsController {
  constructor(@Inject(ClinicService) private readonly foundation: ClinicService) {}
  private get db() {
    return this.foundation.db;
  }
  private async scope(req: Request, org: string, branch: string, write = false) {
    const scope = await vetBranchScope(
      this.db,
      req,
      org,
      branch,
      write ? 'vet.animals.medical.write' : 'vet.animals.medical.read',
    );
    const profile = await this.db.vetClinicProfile.findUniqueOrThrow({
      where: { organizationId_branchId: key(scope) },
      select: { farmsEnabled: true, clinicType: true },
    });
    if (!(
      profile.farmsEnabled ?? (farmClinicTypes as readonly string[]).includes(profile.clinicType)
    ))
      throw new ForbiddenException();
    return scope;
  }
  private async locked<T>(s: VetBranchScope, work: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      const found = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "Branch" WHERE "organizationId"=${s.organizationId}::uuid AND id=${s.branchId}::uuid AND "clinicActive" FOR UPDATE`;
      if (!found.length) throw new NotFoundException();
      return work(tx);
    });
  }

  @Get('farms') async list(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      q = parse(paging, raw);
    return pages(
      await this.db.vetFarm.findMany({
        where: key(s),
        include: {
          owner: { select: { fullName: true, ownerNumber: true } },
          _count: { select: { herds: true } },
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (q.page - 1) * 15,
        take: 16,
      }),
    );
  }
  @Get('farms/:id/herds') async herds(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Query() query: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      farmId = parse(z.uuid(), raw),
      { page } = parse(paging, query);
    return pages(
      await this.db.vetHerd.findMany({
        where: { ...key(s), farmId },
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * 15,
        take: 16,
      }),
    );
  }
  @Get('herds/:id/members') async members(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Query() query: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      herdId = parse(z.uuid(), raw),
      { page } = parse(paging, query);
    return pages(
      await this.db.vetHerdMember.findMany({
        where: { ...key(s), herdId },
        include: { animal: { select: { animalName: true, animalNumber: true, status: true } } },
        orderBy: { animalId: 'asc' },
        skip: (page - 1) * 15,
        take: 16,
      }),
    );
  }
  @Post('farms') async createFarm(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, true),
      input = parse(vetFarmInput, raw),
      scope = key(s),
      requestHash = hash(input);
    return this.locked(s, async (tx) => {
      const previous = await tx.vetFarm.findFirst({
        where: { ...scope, requestKey: input.requestKey },
      });
      if (previous) {
        if (previous.requestHash !== requestHash) throw new ConflictException();
        return previous;
      }
      if (
        !(await tx.animalOwner.count({ where: { ...scope, id: input.ownerId, status: 'active' } }))
      )
        throw new NotFoundException();
      if (await tx.vetFarm.count({ where: { ...scope, number: input.number } }))
        throw new ConflictException();
      const row = await tx.vetFarm.create({ data: { ...scope, ...input, requestHash } });
      await audit(tx, org, s.userId, 'vet.farm.created', row.id, { branchId: branch });
      return row;
    });
  }
  @Post('herds') async createHerd(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, true),
      input = parse(vetHerdInput, raw),
      scope = key(s),
      requestHash = hash(input);
    return this.locked(s, async (tx) => {
      const previous = await tx.vetHerd.findFirst({
        where: { ...scope, requestKey: input.requestKey },
      });
      if (previous) {
        if (previous.requestHash !== requestHash) throw new ConflictException();
        return previous;
      }
      if (!(await tx.vetFarm.count({ where: { ...scope, id: input.farmId, active: true } })))
        throw new NotFoundException();
      if (await tx.vetHerd.count({ where: { ...scope, farmId: input.farmId, code: input.code } }))
        throw new ConflictException();
      const row = await tx.vetHerd.create({ data: { ...scope, ...input, requestHash } });
      await audit(tx, org, s.userId, 'vet.herd.created', row.id, { branchId: branch });
      return row;
    });
  }
  @Post('herds/movements') async motion(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, true),
      input = parse(vetFarmMotion, raw),
      scope = key(s),
      requestHash = hash(input);
    return this.locked(s, async (tx) => {
      const existing = await tx.vetFarmEvent.findFirst({
        where: { ...scope, requestKey: input.requestKey },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ConflictException();
        return existing;
      }
      const herd = await tx.vetHerd.findFirst({
        where: { ...scope, id: input.herdId, farmId: input.farmId, farm: { active: true } },
        include: { farm: { select: { ownerId: true } } },
      });
      if (!herd) throw new NotFoundException();
      if (herd.version !== input.version || input.day > baghdadDay()) throw new ConflictException();
      const added = ['add', 'purchase', 'birth'].includes(input.action),
        removed = ['sale', 'death', 'transfer'].includes(input.action);
      const target = input.targetHerdId
        ? await tx.vetHerd.findFirst({
            where: { ...scope, id: input.targetHerdId, farm: { active: true } },
            include: { farm: { select: { ownerId: true } } },
          })
        : null;
      if (
        input.targetHerdId &&
        (!target ||
          target.id === herd.id ||
          target.mode !== herd.mode ||
          target.species !== herd.species ||
          (herd.mode === 'individual' && target.farm.ownerId !== herd.farm.ownerId))
      )
        throw new ConflictException();
      const { count, animals } = input;
      let headDelta = added ? count : removed ? -count : 0,
        isolationDelta =
          input.action === 'isolate' ? count : input.action === 'return' ? -count : 0;
      if (herd.mode === 'individual') {
        if (animals.length !== count || new Set(animals).size !== count)
          throw new BadRequestException();
        if (added) {
          const eligible = await tx.animal.count({
            where: {
              ...scope,
              id: { in: animals },
              ownerId: herd.farm.ownerId,
              species: herd.species,
              status: 'active',
              herdMembership: null,
            },
          });
          if (eligible !== count) throw new ConflictException();
          await tx.vetHerdMember.createMany({
            data: animals.map((animalId) => ({ ...scope, animalId, herdId: herd.id })),
          });
        } else {
          const where = { ...scope, animalId: { in: animals }, herdId: herd.id };
          const members = await tx.vetHerdMember.findMany({ where, select: { isolated: true } });
          if (members.length !== count) throw new ConflictException();
          const isolated = members.filter((row) => row.isolated).length;
          if (
            (input.action === 'isolate' && isolated !== 0) ||
            (input.action === 'return' && isolated !== count) ||
            (target && isolated)
          )
            throw new ConflictException();
          if (removed) {
            isolationDelta = -isolated;
            if (target) await tx.vetHerdMember.updateMany({ where, data: { herdId: target.id } });
            else await tx.vetHerdMember.deleteMany({ where });
          } else
            await tx.vetHerdMember.updateMany({
              where,
              data: { isolated: input.action === 'isolate' },
            });
        }
      } else if (animals.length) throw new BadRequestException();
      const headcount = herd.headcount + headDelta,
        isolated = herd.isolated + isolationDelta;
      if (
        headcount < 0 ||
        isolated < 0 ||
        isolated > headcount ||
        headcount > 1_000_000 ||
        (target && target.headcount + count > 1_000_000)
      )
        throw new ConflictException();
      await tx.vetHerd.update({
        where: { id: herd.id },
        data: { headcount, isolated, version: { increment: 1 } },
      });
      if (target)
        await tx.vetHerd.update({
          where: { id: target.id },
          data: { headcount: { increment: count }, version: { increment: 1 } },
        });
      const row = await tx.vetFarmEvent.create({
        data: {
          ...scope,
          farmId: herd.farmId,
          herdId: herd.id,
          action: input.action,
          day: input.day,
          count,
          actorId: s.userId,
          requestKey: input.requestKey,
          requestHash,
          details: {
            reason: input.reason,
            party: input.party,
            animals,
            headcount,
            isolated,
            ...(target ? { targetHerdId: target.id, targetFarmId: target.farmId } : {}),
          },
        },
      });
      await audit(tx, org, s.userId, 'vet.herd.' + input.action, row.id, { branchId: branch });
      return row;
    });
  }
  @Get('farms/:id/events') async events(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Query() query: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      farmId = parse(z.uuid(), raw),
      q = parse(filter, query);
    return pages(
      await this.db.vetFarmEvent.findMany({
        where: {
          ...key(s),
          farmId,
          herdId: q.herdId,
          action: q.action,
          day: { gte: q.from, lte: q.to },
        },
        orderBy: [{ day: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip: (q.page - 1) * 15,
        take: 16,
      }),
    );
  }
  @Post('farm-events') async event(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, true),
      input = parse(vetFarmEventInput, raw),
      scope = key(s),
      requestHash = hash(input);
    return this.locked(s, async (tx) => {
      const { requestKey, farmId, herdId, action, day, ...details } = input;
      const replay = await tx.vetFarmEvent.findFirst({ where: { ...scope, requestKey } });
      if (replay) {
        if (replay.requestHash !== requestHash) throw new ConflictException();
        return replay;
      }
      const farm = await tx.vetFarm.findFirst({ where: { ...scope, id: farmId, active: true } });
      const herd = herdId
        ? await tx.vetHerd.findFirst({ where: { ...scope, id: herdId, farmId } })
        : null;
      if (!farm || (herdId && !herd)) throw new NotFoundException();
      if (action !== 'visit' && day > baghdadDay()) throw new BadRequestException();
      if (input.action === 'group_care') {
        if (
          !herd ||
          input.targeted > herd.headcount ||
          (input.enrolled.length && input.enrolled.length !== input.treated) ||
          (input.withdrawalUntil && input.withdrawalUntil < day) ||
          (input.stockItemId && !input.lot)
        )
          throw new ConflictException();
        if (
          input.enrolled.length &&
          (await tx.vetHerdMember.count({
            where: { ...scope, herdId, animalId: { in: input.enrolled } },
          })) !== input.enrolled.length
        )
          throw new ConflictException();
      }
      const row = await tx.vetFarmEvent.create({
        data: {
          ...scope,
          farmId,
          herdId,
          action,
          day,
          requestKey,
          requestHash,
          details,
          actorId: s.userId,
          count:
            input.action === 'visit'
              ? input.examined
              : input.action === 'group_care'
                ? input.treated
                : undefined,
          feeIqd: input.action === 'visit' ? input.feeIqd : undefined,
          transportIqd: input.action === 'visit' ? input.transportIqd : undefined,
        },
      });
      if (input.action === 'group_care' && input.stockItemId)
        await dispenseVetStock(tx, s, {
          itemId: input.stockItemId,
          lot: input.lot,
          day,
          product: input.product,
          quantity: input.quantity,
          unit: input.unit,
          requestKey,
          requestHash,
          sourceKey: 'group_care:' + row.id,
          reason: 'vet.farm.group_care',
        });
      await audit(tx, org, s.userId, 'vet.farm.' + action, row.id, { branchId: branch });
      return row;
    });
  }
  @Get('reproduction') async reproduction(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() query: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      q = parse(paging.extend({ animalId: z.uuid().optional() }), query);
    return pages(
      await this.db.vetReproductionCase.findMany({
        where: { ...key(s), animalId: q.animalId },
        include: {
          animal: { select: { animalName: true, animalNumber: true } },
          entries: { orderBy: { createdAt: 'desc' }, take: 30 },
        },
        take: 16,
        skip: (q.page - 1) * 15,
        orderBy: [{ day: 'desc' }, { id: 'asc' }],
      }),
    );
  }
  @Post('reproduction') async createCase(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, true),
      input = parse(vetReproductionCreate, raw),
      scope = key(s),
      requestHash = hash(input);
    return this.locked(s, async (tx) => {
      const {
        requestKey,
        animalId,
        sireId,
        event,
        day,
        reference,
        expectedFrom,
        expectedTo,
        ...details
      } = input;
      const prior = await tx.vetReproductionCase.findFirst({ where: { ...scope, requestKey } });
      if (prior) {
        if (prior.requestHash !== requestHash) throw new ConflictException();
        return prior;
      }
      if (day > baghdadDay()) throw new BadRequestException();
      const animal = await tx.animal.findFirst({
        where: { ...scope, id: animalId, status: 'active', sex: 'female' },
        select: { species: true },
      });
      if (
        !animal ||
        (sireId &&
          !(await tx.animal.count({
            where: { ...scope, id: sireId, species: animal.species, sex: 'male' },
          })))
      )
        throw new NotFoundException();
      const row = await tx.vetReproductionCase.create({
        data: {
          ...scope,
          requestKey,
          requestHash,
          animalId,
          sireId,
          day,
          reference,
          expectedFrom,
          expectedTo,
          details: { ...details, event },
          createdBy: s.userId,
          status: event === 'pregnancy' ? 'pregnant' : 'recorded',
        },
      });
      await audit(tx, org, s.userId, 'vet.reproduction.created', row.id, { branchId: branch });
      return row;
    });
  }
  @Patch('reproduction/:id') async updateCase(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, true),
      id = parse(z.uuid(), rawId),
      input = parse(vetReproductionUpdate, raw),
      scope = key(s),
      requestHash = hash(input);
    return this.locked(s, async (tx) => {
      const row = await tx.vetReproductionCase.findFirst({
        where: { ...scope, id },
        include: {
          animal: { select: { ownerId: true, species: true, customSpecies: true, status: true } },
        },
      });
      if (!row) throw new NotFoundException();
      const { requestKey, version, action, day, ...data } = input;
      let eventDetails: Prisma.InputJsonObject = data;
      const replay = await tx.vetReproductionEntry.findFirst({
        where: { ...scope, caseId: id, requestKey },
      });
      if (replay) {
        if (replay.requestHash !== requestHash) throw new ConflictException();
        return row;
      }
      if (
        row.version !== version ||
        row.status === 'delivered' ||
        row.animal.status !== 'active' ||
        day < row.day ||
        day > baghdadDay()
      )
        throw new ConflictException();
      let patch: Prisma.VetReproductionCaseUpdateInput = {};
      if (input.action === 'pregnancy_exam')
        patch.status =
          input.result === 'positive'
            ? 'pregnant'
            : input.result === 'negative'
              ? 'not_pregnant'
              : 'uncertain';
      if (input.action === 'estimate')
        patch = {
          expectedFrom: input.expectedFrom,
          expectedTo: input.expectedTo,
          reference: input.reference,
        };
      if (input.action === 'birth') {
        patch.status = 'delivered';
        if (
          input.offspringIds.includes(row.animalId) ||
          (input.offspringIds.length &&
            (await tx.animal.count({
              where: {
                ...scope,
                id: { in: input.offspringIds },
                ownerId: row.animal.ownerId,
                species: row.animal.species,
              },
            })) !== input.offspringIds.length)
        )
          throw new ConflictException();
        if (input.createOffspring) {
          if (input.herdId || input.offspringIds.length || input.live > 100)
            throw new BadRequestException();
          if (
            !(await tx.animalOwner.count({
              where: { ...scope, id: row.animal.ownerId, status: 'active' },
            }))
          )
            throw new ConflictException();
          const offspringIds: string[] = [];
          const profile = parse(vetAnimalInput, {
            species: row.animal.species,
            customSpecies: row.animal.customSpecies,
            dateOfBirth: day,
          });
          for (let index = 0; index < input.live; index++) {
            const identity = randomUUID();
            const offspring = await registerVetAnimalForOwner(
              tx,
              s,
              row.animal.ownerId,
              profile,
              identity,
              hash({ id, index }),
              day,
            );
            offspringIds.push(offspring.id);
          }
          eventDetails = { ...data, offspringIds };
        }
        if (input.herdId) {
          const herd = await tx.vetHerd.findFirst({
            where: {
              ...scope,
              id: input.herdId,
              species: row.animal.species,
              mode: 'counted',
              farm: { ownerId: row.animal.ownerId, active: true },
            },
          });
          if (!herd || herd.headcount + input.live > 1_000_000) throw new ConflictException();
          await tx.vetHerd.update({
            where: { id: herd.id },
            data: { headcount: { increment: input.live }, version: { increment: 1 } },
          });
          await tx.vetFarmEvent.create({
            data: {
              ...scope,
              farmId: herd.farmId,
              herdId: herd.id,
              action: 'birth',
              day,
              count: input.live,
              requestKey,
              requestHash,
              actorId: s.userId,
              details: { caseId: id, dead: input.dead },
            },
          });
        }
      }
      await tx.vetReproductionEntry.create({
        data: {
          ...scope,
          caseId: id,
          requestKey,
          requestHash,
          action,
          day,
          data: eventDetails,
          actorId: s.userId,
        },
      });
      const changed = await tx.vetReproductionCase.update({
        where: { id },
        data: { ...patch, version: { increment: 1 } },
      });
      await audit(tx, org, s.userId, 'vet.reproduction.' + action, id, { branchId: branch });
      return changed;
    });
  }
}
