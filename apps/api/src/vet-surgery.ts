import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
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
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import {
  vetAdmissionChange,
  vetAdmissionCreate,
  vetCageChange,
  vetCageCreate,
  vetSurgeryChange,
  vetSurgeryCreate,
  vetSurgeryStates,
} from '../../../packages/contracts/src/vet-surgery';
import { vetBranchScope, type VetBranchScope } from './vet-animals';
import { audit, ClinicService, parse } from './service';

const hash = (input: unknown) => createHash('sha256').update(JSON.stringify(input)).digest('hex');
type Tx = Prisma.TransactionClient;
const key = ({ organizationId, branchId }: VetBranchScope) => ({ organizationId, branchId });
const subject = {
  animal: { select: { animalName: true, animalNumber: true } },
  owner: { select: { fullName: true } },
} as const;
const surgeryStates: Record<(typeof vetSurgeryStates)[number], string[]> = {
  proposed: ['scheduled', 'cancelled'],
  scheduled: ['preparation', 'postponed', 'cancelled'],
  preparation: ['ready', 'postponed', 'cancelled'],
  ready: ['operating', 'postponed', 'cancelled'],
  operating: ['recovery'],
  recovery: ['completed'],
  completed: [],
  postponed: ['scheduled', 'cancelled'],
  cancelled: [],
};
const reservedStates = ['scheduled', 'preparation', 'ready', 'operating', 'recovery'];
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) });
const listQuery = pageSchema.extend({
  status: z.enum(vetSurgeryStates).optional(),
  animalId: z.uuid().optional(),
});

@Controller('api/vet/:org/branches/:branch')
export class VetSurgeryController {
  constructor(@Inject(ClinicService) private readonly foundation: ClinicService) {}
  private get db() {
    return this.foundation.db;
  }
  private scope(
    req: Request,
    org: string,
    branch: string,
    permission = 'vet.animals.medical.read',
  ) {
    return vetBranchScope(this.db, req, org, branch, permission);
  }
  private async locked<T>(s: VetBranchScope, work: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      const branch = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Branch"
        WHERE id=${s.branchId}::uuid AND "organizationId"=${s.organizationId}::uuid AND "clinicActive" FOR UPDATE`;
      if (!branch.length) throw new NotFoundException();
      return work(tx);
    });
  }

  @Get('surgeries') async surgeries(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      { status, animalId, page } = parse(listQuery, raw);
    const rows = await this.db.vetSurgery.findMany({
      where: { ...key(s), status, animalId },
      include: subject,
      skip: (page - 1) * 15,
      take: 16,
      orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
    });
    return { rows: rows.slice(0, 15), more: rows.length > 15 };
  }

  @Get('surgeries/:id') async surgery(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
  ) {
    const s = await this.scope(req, org, branch),
      id = parse(z.uuid(), raw);
    const row = await this.db.vetSurgery.findFirst({
      where: { ...key(s), id },
      include: { ...subject, events: { orderBy: { version: 'desc' }, take: 200 } },
    });
    if (!row) throw new NotFoundException();
    return row;
  }

  @Post('surgeries') async createSurgery(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.medical.write');
    const input = parse(vetSurgeryCreate, raw);
    const {
      requestKey,
      operation,
      room,
      animalId,
      visitId,
      startsAt,
      minutes,
      priority,
      estimatedIqd,
      ...details
    } = input;
    const scope = key(s),
      requestHash = hash(input);
    return this.locked(s, async (tx) => {
      const existing = await tx.vetSurgery.findFirst({ where: { ...scope, requestKey } });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ConflictException();
        return { id: existing.id };
      }
      const animal = await tx.animal.findFirst({
        where: { ...scope, id: animalId, status: 'active' },
        select: { ownerId: true },
      });
      if (
        !animal ||
        (visitId && !(await tx.vetVisit.count({ where: { ...scope, id: visitId, animalId } })))
      )
        throw new NotFoundException();
      const start = new Date(startsAt);
      const row = await tx.vetSurgery.create({
        data: {
          ...scope,
          requestKey,
          requestHash,
          operation,
          room,
          roomKey: room.normalize('NFKC').replace(/\s+/g, ' ').toLowerCase(),
          animalId,
          ownerId: animal.ownerId,
          visitId,
          startsAt: start,
          endsAt: new Date(+start + minutes * 60000),
          priority,
          estimatedIqd,
          details,
          createdBy: s.userId,
        },
        select: { id: true },
      });
      await audit(tx, org, s.userId, 'vet.surgery.proposed', row.id, { branchId: branch });
      return row;
    });
  }

  @Patch('surgeries/:id') async updateSurgery(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.medical.write');
    const id = parse(z.uuid(), rawId),
      input = parse(vetSurgeryChange, body),
      scope = key(s);
    const { requestKey, action, version, ...data } = input,
      requestHash = hash(input);
    return this.locked(s, async (tx) => {
      const row = await tx.vetSurgery.findFirst({ where: { ...scope, id } });
      if (!row) throw new NotFoundException();
      const replay = await tx.vetSurgeryEvent.findFirst({
        where: { ...scope, surgeryId: id, requestKey },
      });
      if (replay) {
        if (replay.requestHash !== requestHash) throw new ConflictException();
        return row;
      }
      if (version !== row.version) throw new ConflictException();
      if (
        !(await tx.animal.count({ where: { ...scope, id: row.animalId, status: 'active' } })) &&
        !(input.action === 'transition' && input.status === 'cancelled')
      )
        throw new ConflictException();
      const prior = (event: string) =>
        tx.vetSurgeryEvent.count({ where: { ...scope, surgeryId: id, action: event } });
      let patch: Prisma.VetSurgeryUpdateInput = {};
      if (input.action === 'transition') {
        const state = parse(z.enum(vetSurgeryStates), row.status);
        if (!surgeryStates[state].includes(input.status)) throw new ConflictException();
        if (input.status === 'ready' && (!(await prior('consent')) || !(await prior('assessment'))))
          throw new ConflictException();
        if (
          input.status === 'completed' &&
          (!(await prior('report')) || !(await prior('recovery')))
        )
          throw new ConflictException();
        if (['postponed', 'cancelled'].includes(input.status) && !input.reason.trim())
          throw new BadRequestException();
        if (input.status === 'scheduled') {
          const startsAt = input.startsAt ? new Date(input.startsAt) : row.startsAt;
          const length = input.minutes ?? (+row.endsAt - +row.startsAt) / 60000;
          const endsAt = new Date(+startsAt + length * 60000);
          if (endsAt <= new Date()) throw new BadRequestException();
          const overlapping = await tx.vetSurgery.count({
            where: {
              ...scope,
              id: { not: id },
              status: { in: reservedStates },
              startsAt: { lt: endsAt },
              endsAt: { gt: startsAt },
              OR: [{ roomKey: row.roomKey }, { animalId: row.animalId }],
            },
          });
          if (overlapping) throw new ConflictException('Room or animal already reserved');
          patch = { startsAt, endsAt };
        }
        patch.status = input.status;
      } else {
        const allowed = {
          consent: ['proposed', 'scheduled', 'preparation', 'ready', 'postponed'],
          assessment: ['scheduled', 'preparation', 'ready'],
          anesthesia: ['ready', 'operating', 'recovery'],
          observation: ['operating', 'recovery'],
          report: ['operating', 'recovery'],
          recovery: ['recovery'],
        };
        if (!allowed[input.action].includes(row.status)) throw new ConflictException();
        if (input.action === 'consent') {
          if (Date.parse(input.signedAt) > Date.now()) throw new BadRequestException();
          if (
            input.signatureAttachment &&
            !(await tx.animalAttachment.count({
              where: {
                ...scope,
                id: input.signatureAttachment,
                animalId: row.animalId,
                removedAt: null,
              },
            }))
          )
            throw new NotFoundException();
        }
        if (
          input.action === 'anesthesia' &&
          input.endsAt &&
          Date.parse(input.endsAt) < Date.parse(input.startsAt)
        )
          throw new BadRequestException();
        if (input.action === 'report' && Date.parse(input.end) < Date.parse(input.start))
          throw new BadRequestException();
      }
      const changed = await tx.vetSurgery.update({
        where: { id },
        data: { ...patch, version: { increment: 1 } },
      });
      await tx.vetSurgeryEvent.create({
        data: {
          ...scope,
          surgeryId: id,
          action,
          version: changed.version,
          requestKey,
          requestHash,
          actorId: s.userId,
          data: { ...data, ...(input.action === 'transition' ? { from: row.status } : {}) },
        },
      });
      await audit(tx, org, s.userId, 'vet.surgery.' + action, id, { branchId: branch });
      return changed;
    });
  }

  @Get('cages') async cages(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
  ) {
    const s = await this.scope(req, org, branch);
    const rows = await this.db.vetCage.findMany({
      where: key(s),
      orderBy: [{ number: 'asc' }, { id: 'asc' }],
      take: 200,
      select: {
        id: true,
        number: true,
        kind: true,
        size: true,
        location: true,
        suitableFor: true,
        priceIqd: true,
        state: true,
        version: true,
        admissions: {
          where: {
            status: { in: ['reserved', 'admitted'] },
            OR: [{ expectedEnd: { gt: new Date() } }, { status: 'admitted' }],
          },
          select: { status: true },
          orderBy: { startsAt: 'asc' },
          take: 20,
        },
      },
    });
    return rows.map(({ admissions, ...row }) => ({
      ...row,
      occupancy: admissions.some((admission) => admission.status === 'admitted')
        ? 'occupied'
        : admissions.length
          ? 'reserved'
          : null,
    }));
  }

  @Post('cages') async createCage(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'settings.manage'),
      input = parse(vetCageCreate, raw),
      scope = key(s);
    return this.locked(s, async (tx) => {
      if (await tx.vetCage.count({ where: { ...scope, number: input.number } }))
        throw new ConflictException();
      const row = await tx.vetCage.create({ data: { ...scope, ...input } });
      await audit(tx, org, s.userId, 'vet.cage.created', row.id, { branchId: branch });
      return row;
    });
  }

  @Patch('cages/:id') async changeCage(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'settings.manage'),
      id = parse(z.uuid(), rawId);
    const input = parse(vetCageChange, raw),
      scope = key(s);
    return this.locked(s, async (tx) => {
      if (
        input.state !== 'available' &&
        (await tx.vetAdmission.count({
          where: {
            ...scope,
            cageId: id,
            OR: [{ status: 'admitted' }, { status: 'reserved', expectedEnd: { gt: new Date() } }],
          },
        }))
      )
        throw new ConflictException();
      const row = await tx.vetCage.updateMany({
        where: { ...scope, id, version: input.version },
        data: { state: input.state, version: { increment: 1 } },
      });
      if (!row.count) throw new ConflictException();
      await audit(tx, org, s.userId, 'vet.cage.' + input.state, id, { branchId: branch });
      return { id };
    });
  }

  @Get('admissions') async admissions(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      { page } = parse(pageSchema, raw);
    const rows = await this.db.vetAdmission.findMany({
      where: key(s),
      include: { ...subject, cage: { select: { number: true } } },
      orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * 15,
      take: 16,
    });
    return { rows: rows.slice(0, 15), more: rows.length > 15 };
  }

  @Get('admissions/:id') async admission(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
  ) {
    const s = await this.scope(req, org, branch),
      id = parse(z.uuid(), raw);
    const row = await this.db.vetAdmission.findFirst({
      where: { ...key(s), id },
      include: {
        ...subject,
        cage: { select: { number: true } },
        events: { orderBy: { version: 'desc' }, take: 250 },
      },
    });
    if (!row) throw new NotFoundException();
    return row;
  }

  @Post('admissions') async createAdmission(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.medical.write'),
      input = parse(vetAdmissionCreate, raw);
    const scope = key(s),
      requestHash = hash(input);
    return this.locked(s, async (tx) => {
      const previous = await tx.vetAdmission.findFirst({
        where: { ...scope, requestKey: input.requestKey },
      });
      if (previous) {
        if (previous.requestHash !== requestHash) throw new ConflictException();
        return { id: previous.id };
      }
      const [animal, cage] = await Promise.all([
        tx.animal.findFirst({
          where: { ...scope, id: input.animalId, status: 'active' },
          select: { ownerId: true },
        }),
        tx.vetCage.findFirst({ where: { ...scope, id: input.cageId } }),
      ]);
      if (!animal || !cage) throw new NotFoundException();
      if (cage.state !== 'available' && cage.state !== 'isolation') throw new ConflictException();
      const startsAt = new Date(input.startsAt),
        expectedEnd = new Date(input.expectedEnd);
      if (expectedEnd <= startsAt || expectedEnd <= new Date()) throw new BadRequestException();
      if (
        await tx.vetAdmission.count({
          where: {
            ...scope,
            status: { in: ['reserved', 'admitted'] },
            startsAt: { lt: expectedEnd },
            expectedEnd: { gt: startsAt },
            OR: [{ cageId: input.cageId }, { animalId: input.animalId }],
          },
        })
      )
        throw new ConflictException('Overlapping admission');
      const row = await tx.vetAdmission.create({
        data: {
          ...scope,
          ...input,
          startsAt,
          expectedEnd,
          dailyIqd: cage.priceIqd,
          requestHash,
          ownerId: animal.ownerId,
          doctorId: s.userId,
        },
        select: { id: true },
      });
      await audit(tx, org, s.userId, 'vet.admission.reserved', row.id, { branchId: branch });
      return row;
    });
  }

  @Patch('admissions/:id') async changeAdmission(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.medical.write'),
      id = parse(z.uuid(), rawId);
    const input = parse(vetAdmissionChange, raw),
      scope = key(s),
      requestHash = hash(input);
    const { action, version, requestKey, ...data } = input;
    return this.locked(s, async (tx) => {
      const row = await tx.vetAdmission.findFirst({
        where: { ...scope, id },
        include: { cage: true },
      });
      if (!row) throw new NotFoundException();
      const replay = await tx.vetAdmissionEvent.findFirst({
        where: { ...scope, admissionId: id, requestKey },
      });
      if (replay) {
        if (replay.requestHash !== requestHash) throw new ConflictException();
        return row;
      }
      if (row.version !== version) throw new ConflictException();
      const now = new Date();
      let patch: Prisma.VetAdmissionUpdateInput = {};
      if (action === 'admit') {
        if (
          row.status !== 'reserved' ||
          row.expectedEnd <= now ||
          !['available', 'isolation'].includes(row.cage.state)
        )
          throw new ConflictException();
        if (!(await tx.animal.count({ where: { ...scope, id: row.animalId, status: 'active' } })))
          throw new ConflictException();
        if (
          await tx.vetAdmission.count({
            where: {
              ...scope,
              id: { not: id },
              AND: [
                { OR: [{ cageId: row.cageId }, { animalId: row.animalId }] },
                {
                  OR: [
                    { status: 'admitted' },
                    {
                      status: 'reserved',
                      startsAt: { lt: row.expectedEnd },
                      expectedEnd: { gt: now },
                    },
                  ],
                },
              ],
            },
          })
        )
          throw new ConflictException('Overlapping admission');
        patch = { status: 'admitted' };
      } else if (action === 'cancel') {
        if (row.status !== 'reserved') throw new ConflictException();
        patch = { status: 'cancelled' };
      } else {
        if (row.status !== 'admitted') throw new ConflictException();
        if (input.action === 'done') {
          if (
            Date.parse(input.doneAt) > +now ||
            !(await tx.vetAdmissionEvent.count({
              where: { ...scope, admissionId: id, id: input.taskId, action: 'task' },
            }))
          )
            throw new BadRequestException();
          if (
            await tx.vetAdmissionEvent.count({
              where: {
                ...scope,
                admissionId: id,
                action: 'done',
                data: { path: ['taskId'], equals: input.taskId },
              },
            })
          )
            throw new ConflictException();
        }
        if (input.action === 'discharge') {
          const admitted = await tx.vetAdmissionEvent.findFirst({
            where: { ...scope, admissionId: id, action: 'admit' },
          });
          if (!admitted) throw new ConflictException();
          const days = Math.max(1, Math.ceil((+now - +admitted.createdAt) / 86400000));
          const finalIqd = days * row.dailyIqd;
          if (finalIqd > 2_147_483_647) throw new BadRequestException();
          patch = { status: 'discharged', dischargedAt: now, finalIqd };
          await tx.vetCage.update({
            where: { id: row.cageId },
            data: { state: 'cleaning', version: { increment: 1 } },
          });
        }
      }
      const changed = await tx.vetAdmission.update({
        where: { id },
        data: { ...patch, version: { increment: 1 } },
      });
      await tx.vetAdmissionEvent.create({
        data: {
          ...scope,
          admissionId: id,
          action,
          version: changed.version,
          requestKey,
          requestHash,
          data,
          actorId: s.userId,
        },
      });
      await audit(tx, org, s.userId, 'vet.admission.' + action, id, { branchId: branch });
      return changed;
    });
  }
}
