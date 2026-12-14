import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import { attachmentSchema } from '../../../packages/contracts/src/clinic';
import { daySchema } from '../../../packages/contracts/src/platform';
import {
  digits,
  normalizeVetPhone,
  reproductiveSpecies,
  species,
  vetAnimalInput,
  vetAnimalStatus,
  vetAttachmentKinds,
  vetCreate,
  vetMedical,
  vetOwnerInput,
  vetStatusInput,
  vetTransfer,
  vetWeight,
} from '../../../packages/contracts/src/vet-animals';
import { attachmentBytes } from './clinic-attachments';
import { authorize } from './security';
import { audit, ClinicService, parse } from './service';
import { attachmentStorage } from './storage';

type Tx = Prisma.TransactionClient;
type Scope = { organizationId: string; branchId: string; userId: string; permissions: string[] };
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const version = z.number().int().nonnegative();
const pageSize = 20;
const querySchema = z.object({
  q: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  status: vetAnimalStatus.optional(),
  ownerId: z.uuid().optional(),
  day: daySchema.optional(),
  species: z.enum(species).optional(),
  breed: z.string().max(120).optional(),
  sex: z.enum(['male', 'female', 'unknown']).optional(),
  sort: z.enum(['name', 'recent', 'number']).default('recent'),
});
const ownerSelect = {
  id: true,
  fullName: true,
  ownerNumber: true,
  phone: true,
  status: true,
} as const;
const weightSelect = {
  id: true,
  weight: true,
  grams: true,
  unit: true,
  measurementDate: true,
  createdAt: true,
  notes: true,
  recordedBy: true,
  correctionOfId: true,
} as const;
const fileSelect = {
  id: true,
  filename: true,
  kind: true,
  mime: true,
  documentDate: true,
  createdAt: true,
  uploadedBy: true,
  notes: true,
} as const;
function where(s: Scope) {
  return { organizationId: s.organizationId, branchId: s.branchId };
}
function requirePermission(s: Scope, permission: string) {
  if (!s.permissions.includes(permission)) throw new ForbiddenException();
}
function searchText(q: string) {
  return q.replace(/[\\%_]/g, '\\$&');
}
function numericSearch(q: string) {
  const phone = normalizeVetPhone(q);
  return /^\d+$/.test(phone) ? phone : null;
}
function animalSelect(s: Scope) {
  return {
    id: true,
    ownerId: true,
    animalNumber: true,
    animalName: true,
    species: true,
    customSpecies: true,
    breed: true,
    customBreed: true,
    sex: true,
    dateOfBirth: true,
    estimatedAge: true,
    estimatedAgeUnit: true,
    ageReferenceDate: true,
    color: true,
    distinguishingMarks: true,
    microchipNumber: true,
    tagNumber: true,
    passportNumber: true,
    status: true,
    restoredStatus: true,
    version: true,
    archivedAt: true,
    createdAt: true,
    updatedAt: true,
    deathDate: true,
    profileImageId: true,
    ...(s.permissions.includes('vet.animals.medical.read')
      ? { deathCause: true, deathNotes: true, deathRecordedBy: true }
      : {}),
    owner: { select: ownerSelect },
    ...(s.permissions.includes('vet.animals.weights.read')
      ? {
          weights: {
            where: { correctedBy: null },
            orderBy: [
              { measurementDate: 'desc' as const },
              { createdAt: 'desc' as const },
              { id: 'desc' as const },
            ],
            take: 2,
            select: weightSelect,
          },
        }
      : {}),
  } as const;
}
class DuplicateOwner extends ConflictException {
  constructor(matches: unknown) {
    super({ code: 'DUPLICATE_PHONE', matches });
  }
}

@Controller('api/vet/:org/branches/:branch/records')
export class VetAnimalsController {
  constructor(@Inject(ClinicService) private readonly foundation: ClinicService) {}
  private get db() {
    return this.foundation.db;
  }

  private async scope(
    req: Request,
    org: string,
    branch: string,
    permission: string,
  ): Promise<Scope> {
    parse(z.uuid(), branch);
    const actor = await authorize(this.db, req, org, 'workspace.view', branch);
    if (actor.user.platformAdmin || actor.organization.system !== 'VetOS')
      throw new ForbiddenException();
    const scope = {
      organizationId: org,
      branchId: branch,
      userId: actor.user.id,
      permissions: actor.membership.role.permissions,
    };
    requirePermission(scope, 'vet.access');
    requirePermission(scope, permission);
    if (
      !(await this.db.branch.findFirst({
        where: { id: branch, organizationId: org, clinicActive: true, vetProfile: { isNot: null } },
        select: { id: true },
      }))
    )
      throw new NotFoundException();
    return scope;
  }
  private async locked<T>(s: Scope, task: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Branch" WHERE id=${s.branchId}::uuid AND "organizationId"=${s.organizationId}::uuid FOR UPDATE`;
      return task(tx);
    });
  }
  private async log(tx: Tx, s: Scope, action: string, id: string) {
    await audit(tx, s.organizationId, s.userId, 'vet.' + action, id, { branchId: s.branchId });
  }
  private async number(tx: Tx, s: Scope, kind: 'owner' | 'animal') {
    const { value } = await tx.animalFileCounter.upsert({
      where: { branchId_kind: { branchId: s.branchId, kind } },
      create: { ...where(s), kind, value: 1 },
      update: { value: { increment: 1 } },
      select: { value: true },
    });
    return (kind === 'animal' ? 'V-' : 'M-') + String(value).padStart(6, '0');
  }
  private async ownerIn(tx: Tx, s: Scope, id: string, active = false) {
    const row = await tx.animalOwner.findFirst({
      where: { ...where(s), id, ...(active ? { status: 'active' } : {}) },
      select: { id: true, status: true },
    });
    if (!row) throw new NotFoundException();
    return row;
  }
  private async staffNames(ids: string[]) {
    const users = await this.db.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, name: true },
    });
    return new Map(users.map(({ id, name }) => [id, name]));
  }
  private async animalIn(tx: Tx, s: Scope, id: string) {
    const row = await tx.animal.findFirst({
      where: { ...where(s), id },
      select: {
        id: true,
        ownerId: true,
        status: true,
        restoredStatus: true,
        version: true,
        species: true,
        sex: true,
      },
    });
    if (!row) throw new NotFoundException();
    return row;
  }
  private async createOwner(
    tx: Tx,
    s: Scope,
    data: z.output<typeof vetOwnerInput>,
    requestKey?: string,
    requestHash?: string,
  ) {
    requirePermission(s, 'vet.owners.create');
    const { confirmDuplicate, ...input } = data;
    if (!confirmDuplicate) {
      const matches = await tx.animalOwner.findMany({
        where: {
          ...where(s),
          OR: [
            { phone: input.phone },
            { alternatePhone: input.phone },
            { whatsappNumber: input.phone },
          ],
        },
        select: ownerSelect,
        take: 8,
      });
      if (matches.length) throw new DuplicateOwner(matches);
    }
    const row = await tx.animalOwner.create({
      data: {
        ...where(s),
        ...input,
        ownerNumber: await this.number(tx, s, 'owner'),
        createdBy: s.userId,
        updatedBy: s.userId,
        requestKey,
        requestHash,
      },
    });
    await this.log(tx, s, 'owner.created', row.id);
    return row;
  }

  @Get('owners') async owners(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() query: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.owners.read');
    const q = parse(querySchema, query);
    const name = searchText(q.q),
      phone = numericSearch(q.q);
    const filter: Prisma.AnimalOwnerWhereInput = {
      ...where(s),
      status: q.status || 'active',
      ...(q.day
        ? {
            createdAt: {
              gte: new Date(q.day + 'T00:00:00+03:00'),
              lt: new Date(+new Date(q.day + 'T00:00:00+03:00') + 86400000),
            },
          }
        : {}),
      ...(q.q
        ? {
            OR: [
              { fullName: { contains: name, mode: 'insensitive' } },
              { ownerNumber: { contains: searchText(digits(q.q)), mode: 'insensitive' } },
              ...(phone
                ? [
                    { phone: { contains: phone } },
                    { alternatePhone: { contains: phone } },
                    { whatsappNumber: { contains: phone } },
                  ]
                : []),
            ],
          }
        : {}),
    };
    const rows = await this.db.animalOwner.findMany({
      where: filter,
      select: {
        ...ownerSelect,
        address: true,
        city: true,
        governorate: true,
        createdAt: true,
        version: true,
        _count: { select: { animals: true } },
      },
      orderBy: [
        q.sort === 'name'
          ? { fullName: 'asc' }
          : q.sort === 'number'
            ? { ownerNumber: 'asc' }
            : { createdAt: 'desc' },
        { id: 'asc' },
      ],
      skip: (q.page - 1) * pageSize,
      take: pageSize + 1,
    });
    return { rows: rows.slice(0, pageSize), more: rows.length > pageSize };
  }

  @Get('owners/:id') async owner(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') id: string,
    @Query('page') page: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.owners.read');
    const p = parse(querySchema, { page });
    const row = await this.db.animalOwner.findFirst({
      where: { ...where(s), id: parse(z.uuid(), id) },
      omit: { requestHash: true, requestKey: true },
      include: { _count: { select: { animals: true } } },
    });
    if (!row) throw new NotFoundException();
    const animals = s.permissions.includes('vet.animals.read')
      ? await this.db.animal.findMany({
          where: { ...where(s), ownerId: id },
          select: animalSelect(s),
          orderBy: [{ animalNumber: 'asc' }, { id: 'asc' }],
          skip: (p.page - 1) * pageSize,
          take: pageSize + 1,
        })
      : [];
    return { ...row, animals: animals.slice(0, pageSize), more: animals.length > pageSize };
  }

  @Post('owners') async addOwner(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.owners.create');
    const { requestKey, data } = parse(
      z.strictObject({ requestKey: z.uuid(), data: vetOwnerInput }),
      body,
    );
    const requestHash = hash(JSON.stringify({ ...data, confirmDuplicate: false }));
    return this.locked(s, async (tx) => {
      const existing = await tx.animalOwner.findFirst({ where: { ...where(s), requestKey } });
      if (existing && existing.requestHash !== requestHash) throw new ConflictException();
      const row = existing || (await this.createOwner(tx, s, data, requestKey, requestHash));
      return { id: row.id, ownerNumber: row.ownerNumber };
    });
  }

  @Patch('owners/:id') async updateOwner(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const statusOnly = typeof body === 'object' && body !== null && 'archived' in body;
    const s = await this.scope(
      req,
      org,
      branch,
      statusOnly ? 'vet.owners.archive' : 'vet.owners.update',
    );
    const id = parse(z.uuid(), raw);
    const change = parse(
      z.union([
        z.strictObject({ version, archived: z.boolean() }),
        z.strictObject({ version, data: vetOwnerInput }),
      ]),
      body,
    );
    return this.locked(s, async (tx) => {
      const owner = await this.ownerIn(tx, s, id);
      if ('data' in change && owner.status !== 'active') throw new ConflictException();
      let data: Prisma.AnimalOwnerUpdateManyMutationInput;
      if ('archived' in change)
        data = {
          status: change.archived ? 'archived' : 'active',
          archivedAt: change.archived ? new Date() : null,
        };
      else {
        const { confirmDuplicate, ...fields } = change.data;
        const previous = await tx.animalOwner.findUniqueOrThrow({
          where: { id },
          select: { phone: true },
        });
        if (!confirmDuplicate && fields.phone !== previous.phone) {
          const matches = await tx.animalOwner.findMany({
            where: {
              ...where(s),
              id: { not: id },
              OR: [
                { phone: fields.phone },
                { alternatePhone: fields.phone },
                { whatsappNumber: fields.phone },
              ],
            },
            select: ownerSelect,
            take: 8,
          });
          if (matches.length) throw new DuplicateOwner(matches);
        }
        data = fields;
      }
      if (
        !(
          await tx.animalOwner.updateMany({
            where: { ...where(s), id, version: change.version },
            data: { ...data, updatedBy: s.userId, version: { increment: 1 } },
          })
        ).count
      )
        throw new ConflictException();
      await this.log(
        tx,
        s,
        'archived' in change
          ? change.archived
            ? 'owner.archived'
            : 'owner.restored'
          : 'owner.updated',
        id,
      );
      return { id };
    });
  }

  @Get('animals') async animals(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() query: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.read');
    const q = parse(querySchema, query);
    const term = searchText(q.q),
      normalized = searchText(digits(q.q)),
      phone = numericSearch(q.q);
    const text = { contains: normalized, mode: 'insensitive' as const };
    const rows = await this.db.animal.findMany({
      where: {
        ...where(s),
        status: q.status || { not: 'archived' },
        ownerId: q.ownerId,
        species: q.species,
        sex: q.sex,
        ...(q.breed
          ? {
              OR: [
                { breed: q.breed },
                { customBreed: { contains: searchText(q.breed), mode: 'insensitive' } },
              ],
            }
          : {}),
        ...(q.day
          ? {
              createdAt: {
                gte: new Date(q.day + 'T00:00:00+03:00'),
                lt: new Date(+new Date(q.day + 'T00:00:00+03:00') + 86400000),
              },
            }
          : {}),
        ...(q.q
          ? {
              AND: [
                {
                  OR: [
                    { animalName: { contains: term, mode: 'insensitive' } },
                    { animalNumber: text },
                    { microchipNumber: text },
                    { tagNumber: text },
                    { owner: { fullName: { contains: term, mode: 'insensitive' } } },
                    ...(phone
                      ? [
                          { owner: { phone: { contains: phone } } },
                          { owner: { alternatePhone: { contains: phone } } },
                          { owner: { whatsappNumber: { contains: phone } } },
                        ]
                      : []),
                  ],
                },
              ],
            }
          : {}),
      },
      select: animalSelect(s),
      orderBy: [
        q.sort === 'name'
          ? { animalName: 'asc' }
          : q.sort === 'number'
            ? { animalNumber: 'asc' }
            : { createdAt: 'desc' },
        { id: 'asc' },
      ],
      skip: (q.page - 1) * pageSize,
      take: pageSize + 1,
    });
    return { rows: rows.slice(0, pageSize), more: rows.length > pageSize };
  }

  @Get('animals/:id') async animal(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.read');
    const id = parse(z.uuid(), raw);
    const row = await this.db.animal.findFirst({
      where: { ...where(s), id },
      select: {
        ...animalSelect(s),
        ...(s.permissions.includes('vet.animals.medical.read') ? { medical: true } : {}),
      },
    });
    if (!row) throw new NotFoundException();
    return row;
  }

  @Post('animals') async addAnimal(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.create');
    const data = parse(vetCreate, body);
    const requestHash = hash(
      JSON.stringify({
        ...data,
        owner:
          typeof data.owner === 'string' ? data.owner : { ...data.owner, confirmDuplicate: false },
      }),
    );
    return this.locked(s, async (tx) => {
      const existing = await tx.animal.findFirst({
        where: { ...where(s), requestKey: data.requestKey },
        select: { id: true, requestHash: true, animalNumber: true },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ConflictException();
        return { id: existing.id, animalNumber: existing.animalNumber };
      }
      const owner =
        typeof data.owner === 'string'
          ? await this.ownerIn(tx, s, data.owner, true)
          : await this.createOwner(tx, s, data.owner);
      const animal = await tx.animal.create({
        data: {
          ...where(s),
          ...data.animal,
          ownerId: owner.id,
          animalNumber: await this.number(tx, s, 'animal'),
          requestKey: data.requestKey,
          requestHash,
        },
        select: { id: true, animalNumber: true },
      });
      await tx.animalOwnershipHistory.create({
        data: {
          ...where(s),
          animalId: animal.id,
          newOwnerId: owner.id,
          transferDate: baghdadDay(),
          recordedBy: s.userId,
          reason: '',
          notes: '',
        },
      });
      await this.log(tx, s, 'animal.created', animal.id);
      return animal;
    });
  }

  @Patch('animals/:id') async updateAnimal(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.update');
    const id = parse(z.uuid(), raw),
      input = parse(z.strictObject({ version, data: vetAnimalInput }), body);
    return this.locked(s, async (tx) => {
      const row = await this.animalIn(tx, s, id);
      if (row.status === 'archived') throw new ConflictException();
      const keepReproductive =
        input.data.sex === 'female' && reproductiveSpecies.includes(input.data.species);
      if (
        !(
          await tx.animal.updateMany({
            where: { ...where(s), id, version: input.version },
            data: { ...input.data, version: { increment: 1 } },
          })
        ).count
      )
        throw new ConflictException();
      if (!keepReproductive && row.sex === 'female' && reproductiveSpecies.includes(row.species)) {
        await tx.$executeRaw`UPDATE "Animal" SET medical = medical - 'reproductiveStatus' WHERE id = ${id}::uuid AND "branchId" = ${branch}::uuid`;
      }
      await this.log(tx, s, 'animal.updated', id);
      return { id };
    });
  }

  @Patch('animals/:id/status') async status(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.archive');
    const id = parse(z.uuid(), raw),
      input = parse(vetStatusInput, body);
    return this.locked(s, async (tx) => {
      const row = await this.animalIn(tx, s, id);
      const status =
        row.status === 'archived' && input.status === 'active' ? row.restoredStatus : input.status;
      const deceased = status === 'deceased' && row.status !== 'archived';
      if (
        !(
          await tx.animal.updateMany({
            where: { ...where(s), id, version: input.version },
            data: {
              status,
              archivedAt: status === 'archived' ? new Date() : null,
              version: { increment: 1 },
              ...(status === 'archived' && row.status !== 'archived'
                ? { restoredStatus: row.status }
                : {}),
              ...(deceased
                ? {
                    deathDate: input.deathDate,
                    deathCause: input.deathCause,
                    deathNotes: input.deathNotes,
                    deathRecordedBy: s.userId,
                  }
                : {}),
              ...(status === 'active' || status === 'missing'
                ? { deathDate: null, deathCause: '', deathNotes: '', deathRecordedBy: null }
                : {}),
            },
          })
        ).count
      )
        throw new ConflictException();
      await this.log(tx, s, 'animal.status.' + status, id);
      return { id, status };
    });
  }

  @Patch('animals/:id/medical') async medical(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.medical.write');
    const id = parse(z.uuid(), raw),
      input = parse(z.strictObject({ version, data: vetMedical }), body);
    return this.locked(s, async (tx) => {
      const row = await this.animalIn(tx, s, id);
      if (row.status === 'archived') throw new ConflictException();
      if (
        input.data.reproductiveStatus !== 'unknown' &&
        (row.sex !== 'female' || !reproductiveSpecies.includes(row.species))
      )
        throw new BadRequestException();
      if (
        !(
          await tx.animal.updateMany({
            where: { ...where(s), id, version: input.version },
            data: { medical: input.data, version: { increment: 1 } },
          })
        ).count
      )
        throw new ConflictException();
      await this.log(tx, s, 'animal.medical.updated', id);
      return { id };
    });
  }

  @Get('animals/:id/ownership') async ownership(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Query('page') page: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.transferOwnership');
    const id = parse(z.uuid(), raw),
      p = parse(querySchema, { page });
    await this.animalIn(this.db, s, id);
    const rows = await this.db.animalOwnershipHistory.findMany({
      where: { ...where(s), animalId: id },
      select: {
        id: true,
        transferDate: true,
        recordedBy: true,
        reason: true,
        notes: true,
        createdAt: true,
        previousOwner: { select: { id: true, ownerNumber: true, fullName: true } },
        newOwner: { select: { id: true, ownerNumber: true, fullName: true } },
      },
      orderBy: [{ transferDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      skip: (p.page - 1) * pageSize,
      take: pageSize + 1,
    });
    const shown = rows.slice(0, pageSize);
    const names = await this.staffNames(shown.map((row) => row.recordedBy));
    return {
      rows: shown.map((row) => ({ ...row, recordedByName: names.get(row.recordedBy) })),
      more: rows.length > pageSize,
    };
  }

  @Post('animals/:id/ownership') async transfer(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.transferOwnership');
    const id = parse(z.uuid(), raw),
      input = parse(vetTransfer, body);
    return this.locked(s, async (tx) => {
      const row = await this.animalIn(tx, s, id);
      if (row.version !== input.version || row.status === 'archived') throw new ConflictException();
      const last = await tx.animalOwnershipHistory.findFirst({
        where: { ...where(s), animalId: id, previousOwnerId: { not: null } },
        orderBy: { transferDate: 'desc' },
        select: { transferDate: true },
      });
      if (last && input.transferDate < last.transferDate) throw new BadRequestException();
      const owner =
        typeof input.owner === 'string'
          ? await this.ownerIn(tx, s, input.owner, true)
          : await this.createOwner(tx, s, input.owner);
      if (owner.id === row.ownerId) throw new BadRequestException();
      await tx.animal.update({
        where: { id },
        data: { ownerId: owner.id, version: { increment: 1 } },
      });
      await tx.animalOwnershipHistory.create({
        data: {
          ...where(s),
          animalId: id,
          previousOwnerId: row.ownerId,
          newOwnerId: owner.id,
          transferDate: input.transferDate,
          reason: input.reason,
          notes: input.notes,
          recordedBy: s.userId,
        },
      });
      await this.log(tx, s, 'animal.ownership.transferred', id);
      return { id, ownerId: owner.id };
    });
  }

  @Get('animals/:id/weights') async weights(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Query('page') page: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.weights.read');
    const id = parse(z.uuid(), raw),
      p = parse(querySchema, { page });
    await this.animalIn(this.db, s, id);
    const rows = await this.db.animalWeightRecord.findMany({
      where: { ...where(s), animalId: id, correctedBy: null },
      select: weightSelect,
      orderBy: [{ measurementDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      skip: (p.page - 1) * pageSize,
      take: pageSize + 1,
    });
    return { rows: rows.slice(0, pageSize), more: rows.length > pageSize };
  }

  @Post('animals/:id/weights') async weigh(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.weights.write');
    const id = parse(z.uuid(), raw),
      input = parse(vetWeight, body);
    return this.locked(s, async (tx) => {
      if ((await this.animalIn(tx, s, id)).status === 'archived') throw new ConflictException();
      if (
        input.correctionOfId &&
        !(await tx.animalWeightRecord.findFirst({
          where: { ...where(s), animalId: id, id: input.correctionOfId, correctedBy: null },
          select: { id: true },
        }))
      )
        throw new ConflictException();
      const weight = new Prisma.Decimal(input.weight);
      const row = await tx.animalWeightRecord.create({
        data: {
          ...where(s),
          animalId: id,
          ...input,
          weight,
          grams: weight.mul(input.unit === 'kg' ? 1000 : 1),
          recordedBy: s.userId,
        },
        select: weightSelect,
      });
      await this.log(
        tx,
        s,
        input.correctionOfId ? 'animal.weight.corrected' : 'animal.weight.recorded',
        row.id,
      );
      return row;
    });
  }

  @Get('animals/:id/attachments') async files(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Query('page') page: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.attachments.read');
    const id = parse(z.uuid(), raw),
      p = parse(querySchema, { page });
    await this.animalIn(this.db, s, id);
    const rows = await this.db.animalAttachment.findMany({
      where: { ...where(s), animalId: id, removedAt: null },
      select: fileSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (p.page - 1) * pageSize,
      take: pageSize + 1,
    });
    const shown = rows.slice(0, pageSize);
    const names = await this.staffNames(shown.map((row) => row.uploadedBy));
    return {
      rows: shown.map((row) => ({ ...row, uploadedByName: names.get(row.uploadedBy) })),
      more: rows.length > pageSize,
    };
  }

  @Post('animals/:id/attachments') async upload(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.attachments.write');
    const id = parse(z.uuid(), raw);
    const { file, avatar, kind, documentDate, notes } = parse(
      z.strictObject({
        file: attachmentSchema.pick({ filename: true, mime: true, contentBase64: true }),
        avatar: z.boolean().default(false),
        kind: z.enum(vetAttachmentKinds),
        documentDate: daySchema.nullable().default(null),
        notes: z.string().trim().max(2000).default(''),
      }),
      body,
    );
    if ((avatar || kind === 'photo') && !file.mime.startsWith('image/'))
      throw new BadRequestException();
    if (avatar && kind !== 'photo') throw new BadRequestException();
    if ((await this.animalIn(this.db, s, id)).status === 'archived') throw new ConflictException();
    const bytes = attachmentBytes(file),
      storageKey = [org, branch, id, randomUUID()].join('/');
    const storage = attachmentStorage();
    const checksum = hash(bytes);
    try {
      await storage.put(storageKey, bytes, file.mime);
      const verified = await storage.get(storageKey);
      if (verified.length !== bytes.length || hash(verified) !== checksum)
        throw new ServiceUnavailableException();
      return await this.locked(s, async (tx) => {
        if ((await this.animalIn(tx, s, id)).status === 'archived') throw new ConflictException();
        const row = await tx.animalAttachment.create({
          data: {
            ...where(s),
            animalId: id,
            filename: file.filename,
            mime: file.mime,
            kind,
            documentDate,
            notes,
            uploadedBy: s.userId,
            storageKey,
            storageKind: storage.kind,
            byteSize: bytes.length,
            sha256: checksum,
          },
          select: fileSelect,
        });
        if (avatar) await tx.animal.update({ where: { id }, data: { profileImageId: row.id } });
        await this.log(tx, s, 'animal.attachment.created', row.id);
        return row;
      });
    } catch (error) {
      // A lost commit acknowledgement must not delete a file referenced by a durable row.
      const saved = await this.db.animalAttachment
        .findUnique({ where: { storageKey }, select: fileSelect })
        .catch(() => undefined);
      if (saved) return saved;
      if (saved === null) await storage.remove(storageKey).catch(() => undefined);
      await audit(this.db, org, s.userId, 'vet.animal.attachment.upload.failed', id, {
        branchId: branch,
        outcome: 'failure',
      }).catch(() => undefined);
      if (error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException();
    }
  }

  @Get('animals/:id/attachments/:file') async download(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Param('file') file: string,
    @Query('avatar') avatar: string,
    @Res() res: Response,
  ) {
    const s = await this.scope(
      req,
      org,
      branch,
      avatar === '1' ? 'vet.animals.read' : 'vet.animals.attachments.read',
    );
    const id = parse(z.uuid(), raw);
    const row = await this.db.animalAttachment.findFirst({
      where: {
        ...where(s),
        animalId: id,
        id: parse(z.uuid(), file),
        removedAt: null,
        ...(avatar === '1' ? { kind: 'photo', avatarOf: { id } } : {}),
      },
    });
    if (!row) throw new NotFoundException();
    let bytes: Buffer;
    try {
      bytes = await attachmentStorage(row.storageKind).get(row.storageKey);
      if (bytes.length !== row.byteSize || hash(bytes) !== row.sha256)
        throw new Error('Storage integrity');
    } catch {
      throw new ServiceUnavailableException();
    }
    if (avatar !== '1') await this.log(this.db, s, 'animal.attachment.downloaded', row.id);
    res.setHeader('Content-Type', row.mime);
    res.setHeader('Cache-Control', 'private, no-store');
    if (avatar !== '1') res.attachment(row.filename);
    res.send(bytes);
  }

  @Delete('animals/:id/avatar') async unassign(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.attachments.write');
    const id = parse(z.uuid(), raw);
    return this.locked(s, async (tx) => {
      await this.animalIn(tx, s, id);
      await tx.animal.update({ where: { id }, data: { profileImageId: null } });
      await this.log(tx, s, 'animal.avatar.removed', id);
      return { id };
    });
  }

  @Delete('animals/:id/attachments/:file') async remove(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Param('file') file: string,
  ) {
    const s = await this.scope(req, org, branch, 'vet.animals.attachments.write');
    const id = parse(z.uuid(), raw);
    const row = await this.locked(s, async (tx) => {
      const row = await tx.animalAttachment.findFirst({
        where: { ...where(s), animalId: id, id: parse(z.uuid(), file) },
      });
      if (!row) throw new NotFoundException();
      if (!row.removedAt) {
        await tx.animal.updateMany({
          where: { ...where(s), id, profileImageId: row.id },
          data: { profileImageId: null },
        });
        await tx.animalAttachment.update({
          where: { id: row.id },
          data: { removedAt: new Date() },
        });
        await this.log(tx, s, 'animal.attachment.removed', row.id);
      }
      return row;
    });
    try {
      await attachmentStorage(row.storageKind).remove(row.storageKey);
    } catch {
      throw new ServiceUnavailableException();
    }
    return { id: row.id };
  }
}
