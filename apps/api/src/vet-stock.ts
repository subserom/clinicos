import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { addDays, baghdadDay } from '../../../packages/config/src/clinic-time';
import { vetStockCommand, vetStockItemInput } from '../../../packages/contracts/src/vet-stock';
import { vetBranchScope, type VetBranchScope } from './vet-animals';
import { audit, ClinicService, parse } from './service';

type Tx = Prisma.TransactionClient;
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const key = ({ organizationId, branchId }: VetBranchScope) => ({ organizationId, branchId });
const catalogQuery = z.object({
  q: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
const include = {
  allocations: { include: { lot: { select: { lot: true, expiry: true } } } },
} as const;
type Allocation = { lotId: string; delta: Prisma.Decimal };

async function recordVetStock(
  tx: Tx,
  s: VetBranchScope,
  input: {
    itemId: string;
    action: string;
    requestKey: string;
    requestHash: string;
    reason: string;
    sourceKey?: string;
    returnOfId?: string;
    unitCostIqd?: number;
    rows: Allocation[];
  },
) {
  const scope = key(s);
  const { rows, ...data } = input;
  if (!rows.length) throw new BadRequestException();
  for (const row of rows) {
    const changed = await tx.vetStockLot.updateMany({
      where: {
        ...scope,
        itemId: data.itemId,
        id: row.lotId,
        ...(row.delta.lt(0) ? { onHand: { gte: row.delta.negated() } } : {}),
      },
      data: { onHand: { increment: row.delta } },
    });
    if (changed.count !== 1) throw new ConflictException('Insufficient stock');
  }
  const movement = await tx.vetStockMovement.create({
    data: {
      ...scope,
      ...data,
      actorId: s.userId,
      allocations: {
        createMany: { data: rows },
      },
    },
    include,
  });
  await audit(tx, s.organizationId, s.userId, 'vet.stock.' + data.action, movement.id, {
    branchId: s.branchId,
  });
  return movement;
}

export async function dispenseVetStock(
  tx: Tx,
  s: VetBranchScope,
  input: {
    itemId: string;
    requestKey: string;
    requestHash: string;
    quantity: string;
    reason: string;
    sourceKey?: string;
    lot?: string;
    day?: string;
    unit?: string;
    product?: string;
  },
) {
  const scope = key(s),
    day = input.day ?? baghdadDay();
  const item = await tx.vetStockItem.findFirst({ where: { ...scope, id: input.itemId } });
  if (!item) throw new NotFoundException();
  if (
    (input.unit && input.unit !== item.unit) ||
    (input.product && input.product.trim().toLowerCase() !== item.name.toLowerCase())
  )
    throw new ConflictException('Stock product or unit does not match');
  if (
    input.sourceKey &&
    (await tx.vetStockMovement.findFirst({
      where: { ...scope, sourceKey: input.sourceKey },
      select: { id: true },
    }))
  )
    throw new ConflictException('Source has already been dispensed');
  const lots = await tx.vetStockLot.findMany({
    where: {
      ...scope,
      itemId: item.id,
      lot: input.lot,
      onHand: { gt: 0 },
      OR: [{ expiry: null }, { expiry: { gte: day } }],
    },
    select: { id: true, onHand: true },
    orderBy: [{ expiry: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
  });
  let remaining = new Prisma.Decimal(input.quantity);
  const rows: Allocation[] = [];
  for (const lot of lots) {
    if (remaining.lte(0)) break;
    const used = Prisma.Decimal.min(lot.onHand, remaining);
    rows.push({ lotId: lot.id, delta: used.negated() });
    remaining = remaining.sub(used);
  }
  if (remaining.gt(0)) throw new ConflictException('Insufficient stock');
  return recordVetStock(tx, s, {
    itemId: item.id,
    requestKey: input.requestKey,
    requestHash: input.requestHash,
    action: 'dispense',
    reason: input.reason,
    sourceKey: input.sourceKey,
    rows,
  });
}

@Controller('api/vet/:org/branches/:branch/stock')
export class VetStockController {
  constructor(@Inject(ClinicService) private readonly foundation: ClinicService) {}
  private get db() {
    return this.foundation.db;
  }
  private scope(req: Request, org: string, branch: string) {
    return vetBranchScope(this.db, req, org, branch, 'finance.manage');
  }
  private async transaction<T>(s: VetBranchScope, work: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      const found = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Branch"
        WHERE "organizationId"=${s.organizationId}::uuid AND id=${s.branchId}::uuid AND "clinicActive" FOR UPDATE`;
      if (!found.length) throw new NotFoundException();
      return work(tx);
    });
  }
  @Get() async list(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      query = parse(catalogQuery, raw);
    const q = query.q.replace(/[\\%_]/g, '\\$&');
    const text = { contains: q, mode: 'insensitive' as const };
    const where = {
      ...key(s),
      ...(q ? { OR: [{ name: text }, { sku: text }, { barcode: text }] } : {}),
    };
    const [rows, total] = await this.db.$transaction([
      this.db.vetStockItem.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: 15,
        skip: (query.page - 1) * 15,
        include: {
          lots: { orderBy: [{ expiry: { sort: 'asc', nulls: 'last' } }, { lot: 'asc' }] },
        },
      }),
      this.db.vetStockItem.count({ where }),
    ]);
    const today = baghdadDay();
    return {
      rows: rows.map(({ requestHash, requestKey, lots, ...item }) => ({
        ...item,
        lots,
        available: lots.reduce(
          (sum, lot) => (!lot.expiry || lot.expiry >= today ? sum.add(lot.onHand) : sum),
          new Prisma.Decimal(0),
        ),
        expiring: lots.some(
          (lot) =>
            lot.onHand.gt(0) &&
            lot.expiry &&
            lot.expiry >= today &&
            lot.expiry <= addDays(today, 30),
        ),
      })),
      pages: Math.max(1, Math.ceil(total / 15)),
    };
  }

  @Get('options') async options(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
  ) {
    const s = await vetBranchScope(this.db, req, org, branch, 'vet.animals.medical.write');
    return this.db.vetStockItem.findMany({
      where: { ...key(s), category: { in: ['vaccine', 'prevention'] } },
      select: { id: true, name: true, unit: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 150,
    });
  }

  @Get('prescriptions') async prescriptions(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
  ) {
    const s = await this.scope(req, org, branch),
      scope = key(s);
    const approved = await this.db.vetPrescription.findMany({
      where: { ...scope, status: 'approved' },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 50,
      select: {
        id: true,
        version: true,
        revisions: { orderBy: { version: 'desc' }, take: 1, select: { id: true, snapshot: true } },
        visit: {
          select: {
            appointment: {
              select: { animal: { select: { animalName: true, animalNumber: true } } },
            },
          },
        },
      },
    });
    const movements = await this.db.vetStockMovement.findMany({
      where: {
        ...scope,
        OR: approved.map(({ id }) => ({ sourceKey: { startsWith: 'prescription:' + id + ':' } })),
      },
      select: { sourceKey: true },
    });
    const dispensed = new Set(movements.map(({ sourceKey }) => sourceKey));
    return approved.flatMap(({ id, revisions, visit }) => {
      const revision = revisions[0];
      if (!revision) return [];
      const { lines } = revision.snapshot as {
        lines: { drug: string; quantity: string; quantityUnit: string }[];
      };
      return lines.flatMap(({ drug, quantity, quantityUnit }, line) =>
        dispensed.has('prescription:' + id + ':' + line)
          ? []
          : [
              {
                revisionId: revision.id,
                line,
                drug,
                quantity,
                quantityUnit,
                animal: visit.appointment.animal,
              },
            ],
      );
    });
  }

  @Get(':id/movements') async movements(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Query('page') page: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      itemId = parse(z.uuid(), raw),
      q = parse(catalogQuery, { page });
    const rows = await this.db.vetStockMovement.findMany({
      where: { ...key(s), itemId },
      include,
      take: 21,
      skip: (q.page - 1) * 20,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return { rows: rows.slice(0, 20), more: rows.length > 20 };
  }

  @Post('items') async create(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch);
    const { requestKey, ...data } = parse(vetStockItemInput, raw);
    const scope = key(s),
      requestHash = hash(data),
      sku = data.sku.toUpperCase();
    return this.transaction(s, async (tx) => {
      const exists = await tx.vetStockItem.findFirst({ where: { ...scope, requestKey } });
      if (exists) {
        if (exists.requestHash !== requestHash) throw new ConflictException();
        return { id: exists.id };
      }
      if (
        await tx.vetStockItem.count({
          where: {
            ...scope,
            OR: [{ sku }, ...(data.barcode ? [{ barcode: data.barcode }] : [])],
          },
        })
      )
        throw new ConflictException();
      const row = await tx.vetStockItem.create({
        data: { ...scope, ...data, sku, requestKey, requestHash },
        select: { id: true },
      });
      await audit(tx, org, s.userId, 'vet.stock.item_created', row.id, { branchId: branch });
      return row;
    });
  }

  @Post('movements') async movement(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      cmd = parse(vetStockCommand, raw);
    const { requestKey, itemId, action } = cmd,
      scope = key(s),
      requestHash = hash(cmd);
    return this.transaction(s, async (tx) => {
      const existing = await tx.vetStockMovement.findFirst({
        where: { ...scope, requestKey },
        include,
      });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ConflictException();
        return existing;
      }
      if (
        !(await tx.vetStockItem.findFirst({
          where: { ...scope, id: itemId },
          select: { id: true },
        }))
      )
        throw new NotFoundException();
      if (cmd.action === 'dispense') {
        let sourceKey: string | undefined, product: string | undefined, unit: string | undefined;
        if (cmd.prescription) {
          const revision = await tx.vetPrescriptionRevision.findFirst({
            where: {
              ...scope,
              id: cmd.prescription.revisionId,
              prescription: { status: 'approved' },
            },
            include: { prescription: { select: { version: true } } },
          });
          if (!revision || revision.version !== revision.prescription.version)
            throw new ConflictException();
          const snapshot = revision.snapshot as {
            lines: { drug: string; quantity: string; quantityUnit: string }[];
          };
          const line = snapshot.lines[cmd.prescription.line];
          if (!line || !new Prisma.Decimal(line.quantity).eq(cmd.quantity))
            throw new ConflictException();
          product = line.drug;
          unit = line.quantityUnit;
          sourceKey = 'prescription:' + revision.prescriptionId + ':' + cmd.prescription.line;
        }
        return dispenseVetStock(tx, s, {
          requestKey,
          itemId,
          requestHash,
          reason: cmd.reason,
          quantity: cmd.quantity,
          sourceKey,
          product,
          unit,
        });
      }
      if (cmd.action === 'return') {
        const original = await tx.vetStockMovement.findFirst({
          where: { ...scope, id: cmd.movementId, itemId, action: 'dispense' },
          include,
        });
        if (
          !original ||
          (await tx.vetStockMovement.count({ where: { ...scope, returnOfId: cmd.movementId } }))
        )
          throw new ConflictException();
        return recordVetStock(tx, s, {
          requestKey,
          requestHash,
          itemId,
          action,
          reason: cmd.reason,
          returnOfId: original.id,
          rows: original.allocations.map(({ lotId, delta }) => ({ lotId, delta: delta.negated() })),
        });
      }
      if (cmd.action === 'receive') {
        if (
          cmd.manufactureDay &&
          (cmd.manufactureDay > baghdadDay() || (cmd.expiry && cmd.expiry < cmd.manufactureDay))
        )
          throw new BadRequestException();
        const lot = await tx.vetStockLot.upsert({
          where: { organizationId_branchId_itemId_lot: { ...scope, itemId, lot: cmd.lot } },
          create: {
            ...scope,
            itemId,
            lot: cmd.lot,
            onHand: 0,
            expiry: cmd.expiry,
            location: cmd.location,
            manufactureDay: cmd.manufactureDay,
          },
          update: {},
        });
        if (
          lot.expiry !== (cmd.expiry ?? null) ||
          lot.manufactureDay !== (cmd.manufactureDay ?? null) ||
          lot.location !== cmd.location
        )
          throw new ConflictException('Lot metadata differs from the earlier receipt');
        return recordVetStock(tx, s, {
          requestKey,
          requestHash,
          itemId,
          action,
          reason: '',
          unitCostIqd: cmd.unitCostIqd,
          rows: [{ lotId: lot.id, delta: new Prisma.Decimal(cmd.quantity) }],
        });
      }
      const lot = await tx.vetStockLot.findFirst({ where: { ...scope, itemId, id: cmd.lotId } });
      if (!lot) throw new NotFoundException();
      if (cmd.action === 'expired' && (!lot.expiry || lot.expiry >= baghdadDay()))
        throw new ConflictException();
      const quantity = new Prisma.Decimal(cmd.quantity);
      const delta = cmd.action === 'adjust' ? quantity.sub(lot.onHand) : quantity.negated();
      if (delta.isZero()) throw new BadRequestException();
      return recordVetStock(tx, s, {
        requestKey,
        requestHash,
        itemId,
        action,
        reason: cmd.reason,
        rows: [{ lotId: lot.id, delta }],
      });
    });
  }
}
