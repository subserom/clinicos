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
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { baghdadDay, addDays, dayStart } from '../../../packages/config/src/clinic-time';
import { daySchema } from '../../../packages/contracts/src/platform';
import {
  vetExpenseInput,
  vetInvoiceChange,
  vetInvoiceInput,
  vetInvoiceStatuses,
  vetShiftClose,
  vetShiftCorrection,
  vetShiftOpen,
} from '../../../packages/contracts/src/vet-finance';
import { vetBranchScope, type VetBranchScope } from './vet-animals';
import { audit, ClinicService, parse } from './service';

type Tx = Prisma.TransactionClient;
type Line = z.output<typeof vetInvoiceInput>['lines'][number];
type Source = NonNullable<Line['source']>;
type Owner = { id: string; farmId?: string };
const key = ({ organizationId, branchId }: VetBranchScope) => ({ organizationId, branchId });
const hash = (input: unknown) => createHash('sha256').update(JSON.stringify(input)).digest('hex');
const paging = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) });
const invoiceQuery = paging.extend({
  ownerId: z.uuid().optional(),
  animalId: z.uuid().optional(),
  status: z.enum(vetInvoiceStatuses).optional(),
});
export const vetReportQuery = z.strictObject({
  from: daySchema.optional(),
  to: daySchema.optional(),
  compare: z.literal('1').optional(),
});
const invoiceInclude = {
  lines: { orderBy: { sort: 'asc' } },
  ledger: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.VetInvoiceInclude;
const subject = {
  id: true,
  ownerId: true,
  animalId: true,
  animal: { select: { animalName: true, animalNumber: true } },
} as const;
const title = (animal: { animalName: string; animalNumber: string }) =>
  animal.animalName || animal.animalNumber;

async function sourceLine(tx: Tx, s: VetBranchScope, owner: Owner, source: Source) {
  const scope = key(s),
    id = source.id;
  switch (source.kind) {
    case 'appointment': {
      const appt = await tx.vetAppointment.findFirst({
        where: { ...scope, id, ownerId: owner.id, status: 'completed' },
        select: { ...subject, fee: true },
      });
      if (appt)
        return { animalId: appt.animalId, animalName: title(appt.animal), amount: appt.fee };
      break;
    }
    case 'surgery': {
      const row = await tx.vetSurgery.findFirst({
        where: { ...scope, id, ownerId: owner.id, status: 'completed' },
        select: subject,
      });
      if (row) return { animalId: row.animalId, animalName: title(row.animal) };
      break;
    }
    case 'admission': {
      const row = await tx.vetAdmission.findFirst({
        where: { ...scope, id, ownerId: owner.id, status: 'discharged' },
        select: { ...subject, finalIqd: true },
      });
      if (row?.finalIqd != null)
        return { animalId: row.animalId, animalName: title(row.animal), amount: row.finalIqd };
      break;
    }
    case 'farm_visit':
    case 'farm_transport': {
      const row = await tx.vetFarmEvent.findFirst({
        where: { ...scope, id, farmId: owner.farmId, action: 'visit', farm: { ownerId: owner.id } },
        select: { feeIqd: true, transportIqd: true },
      });
      if (row)
        return {
          amount: source.kind === 'farm_visit' ? (row.feeIqd ?? 0) : (row.transportIqd ?? 0),
        };
      break;
    }
    case 'vaccine': {
      const row = await tx.vetPreventionEvent.findFirst({
        where: { ...scope, id, ownerId: owner.id, source: 'administered' },
        select: subject,
      });
      if (row) return { animalId: row.animalId, animalName: title(row.animal) };
      break;
    }
    case 'exam': {
      const row = await tx.vetExam.findFirst({
        where: {
          ...scope,
          id,
          status: { in: ['received', 'reviewed'] },
          batch: { visit: { ownerId: owner.id } },
        },
        select: { batch: { select: { visit: { select: { appointment: { select: subject } } } } } },
      });
      if (row) {
        const { appointment } = row.batch.visit;
        return { animalId: appointment.animalId, animalName: title(appointment.animal) };
      }
      break;
    }
    case 'stock': {
      const movement = await tx.vetStockMovement.findFirst({
        where: { ...scope, id, action: 'dispense' },
        select: { sourceKey: true },
      });
      const prescriptionId = movement?.sourceKey?.match(/^prescription:([0-9a-f-]{36}):\d+$/i)?.[1];
      if (!prescriptionId) break;
      const row = await tx.vetPrescription.findFirst({
        where: { ...scope, id: prescriptionId, visit: { ownerId: owner.id } },
        select: { visit: { select: { appointment: { select: subject } } } },
      });
      if (row) {
        const { appointment } = row.visit;
        return { animalId: appointment.animalId, animalName: title(appointment.animal) };
      }
    }
  }
  throw new NotFoundException();
}
function resultShape<
  T extends {
    expectedCashIqd: bigint | null;
    actualCashIqd: bigint | null;
    differenceIqd: bigint | null;
  },
>(shift: T) {
  return {
    ...shift,
    expectedCashIqd: shift.expectedCashIqd?.toString() ?? null,
    actualCashIqd: shift.actualCashIqd?.toString() ?? null,
    differenceIqd: shift.differenceIqd?.toString() ?? null,
  };
}

@Controller('api/vet/:org/branches/:branch')
export class VetFinanceController {
  constructor(@Inject(ClinicService) private readonly foundation: ClinicService) {}
  private get db() {
    return this.foundation.db;
  }
  private scope(req: Request, org: string, branch: string, permission = 'finance.manage') {
    return vetBranchScope(this.db, req, org, branch, permission);
  }
  private async locked<T>(s: VetBranchScope, work: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      const active = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "Branch" WHERE "organizationId"=${s.organizationId}::uuid AND id=${s.branchId}::uuid AND "clinicActive" FOR UPDATE`;
      if (!active.length) throw new NotFoundException();
      return work(tx);
    });
  }
  private async openShift(tx: Tx, s: VetBranchScope) {
    const row = await tx.vetCashShift.findFirst({ where: { ...key(s), closedAt: null } });
    if (!row) throw new ConflictException('Open a cash shift first');
    return row;
  }
  @Get('invoices') async invoices(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      { page, ownerId, animalId, status } = parse(invoiceQuery, raw);
    const where = {
      ...key(s),
      ownerId,
      status,
      ...(animalId ? { lines: { some: { animalId } } } : {}),
    };
    const sums = this.db.vetInvoice.aggregate({
      where: { ...where, status: 'issued' },
      _sum: { totalIqd: true, paidIqd: true },
    });
    const [rows, totals] = await this.db.$transaction([
      this.db.vetInvoice.findMany({
        where,
        select: {
          id: true,
          serial: true,
          ownerId: true,
          ownerName: true,
          day: true,
          status: true,
          version: true,
          totalIqd: true,
          paidIqd: true,
        },
        orderBy: [{ day: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * 15,
        take: 16,
      }),
      sums,
    ]);
    return { rows: rows.slice(0, 15), more: rows.length > 15, totals: totals._sum };
  }
  @Get('invoices/:id') async invoice(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
  ) {
    const s = await this.scope(req, org, branch),
      id = parse(z.uuid(), raw);
    const row = await this.db.vetInvoice.findFirst({
      where: { ...key(s), id },
      include: invoiceInclude,
    });
    if (!row) throw new NotFoundException();
    const ids = row.lines.flatMap((line) =>
      line.sourceRef?.startsWith('appointment:') ? [line.sourceRef.slice(12)] : [],
    );
    const [profile, appointments] = await Promise.all([
      this.db.vetClinicProfile.findFirst({ where: key(s), select: { logo: true } }),
      this.db.vetAppointment.findMany({
        where: { ...key(s), ownerId: row.ownerId, id: { in: ids } },
        select: { id: true, day: true, time: true, number: true },
        orderBy: { day: 'asc' },
      }),
    ]);
    return { ...row, logo: profile?.logo, appointments };
  }
  @Get('invoice-sources') async sources(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query('ownerId') raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      ownerId = parse(z.uuid(), raw),
      scope = key(s),
      recent = { take: 35, orderBy: { id: 'desc' as const } };
    if (!(await this.db.animalOwner.count({ where: { ...scope, id: ownerId } })))
      throw new NotFoundException();
    const [appointments, admissions, surgeries, visits, prevention, exams, farms] =
      await this.db.$transaction([
        this.db.vetAppointment.findMany({
          where: { ...scope, ownerId, status: 'completed', fee: { gt: 0 } },
          select: { ...subject, fee: true },
          ...recent,
        }),
        this.db.vetAdmission.findMany({
          where: { ...scope, ownerId, status: 'discharged', finalIqd: { gt: 0 } },
          select: { ...subject, finalIqd: true },
          ...recent,
        }),
        this.db.vetSurgery.findMany({
          where: { ...scope, ownerId, status: 'completed' },
          select: { ...subject, operation: true, estimatedIqd: true },
          ...recent,
        }),
        this.db.vetFarmEvent.findMany({
          where: { ...scope, action: 'visit', farm: { ownerId } },
          select: { id: true, farmId: true, feeIqd: true, transportIqd: true },
          ...recent,
        }),
        this.db.vetPreventionEvent.findMany({
          where: { ...scope, ownerId, source: 'administered' },
          select: { ...subject, product: true },
          ...recent,
        }),
        this.db.vetExam.findMany({
          where: {
            ...scope,
            status: { in: ['received', 'reviewed'] },
            batch: { visit: { ownerId } },
          },
          select: {
            id: true,
            test: true,
            batch: { select: { visit: { select: { appointment: { select: subject } } } } },
          },
          ...recent,
        }),
        this.db.vetFarm.findMany({
          where: { ...scope, ownerId },
          select: { id: true, name: true },
          take: 50,
          orderBy: { name: 'asc' },
        }),
      ]);
    const candidates = [
      ...appointments.map((row) => ({
        kind: 'appointment',
        id: row.id,
        animalId: row.animalId,
        label: title(row.animal),
        amount: row.fee,
        category: 'consultation',
        fixed: true,
      })),
      ...admissions.map((row) => ({
        kind: 'admission',
        id: row.id,
        animalId: row.animalId,
        label: title(row.animal),
        amount: row.finalIqd,
        category: 'admission',
        fixed: true,
      })),
      ...surgeries.map((row) => ({
        kind: 'surgery',
        id: row.id,
        animalId: row.animalId,
        label: row.operation,
        amount: row.estimatedIqd,
        category: 'surgery',
      })),
      ...visits.flatMap((row) => [
        ...(row.feeIqd
          ? [
              {
                kind: 'farm_visit',
                id: row.id,
                farmId: row.farmId,
                amount: row.feeIqd,
                category: 'field',
                fixed: true,
              },
            ]
          : []),
        ...(row.transportIqd
          ? [
              {
                kind: 'farm_transport',
                id: row.id,
                farmId: row.farmId,
                amount: row.transportIqd,
                category: 'transport',
                fixed: true,
              },
            ]
          : []),
      ]),
      ...prevention.map((row) => ({
        kind: 'vaccine',
        id: row.id,
        animalId: row.animalId,
        label: row.product,
        category: 'prevention',
      })),
      ...exams.map((row) => ({
        kind: 'exam',
        id: row.id,
        animalId: row.batch.visit.appointment.animalId,
        label: row.test,
        category: 'exams',
      })),
    ];
    const reserved = await this.db.vetInvoiceLine.findMany({
      where: { ...scope, reservedSource: { in: candidates.map((row) => row.kind + ':' + row.id) } },
      select: { reservedSource: true },
    });
    const blocked = new Set(reserved.map((row) => row.reservedSource));
    return { candidates: candidates.filter((row) => !blocked.has(row.kind + ':' + row.id)), farms };
  }
  @Post('invoices') async create(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      input = parse(vetInvoiceInput, raw),
      scope = key(s),
      requestHash = hash(input);
    if (input.discountIqd || input.lines.some((line) => line.discountIqd)) {
      if (!s.permissions.includes('settings.manage')) throw new ForbiddenException();
    }
    return this.locked(s, async (tx) => {
      const prior = await tx.vetInvoice.findFirst({
        where: { ...scope, requestKey: input.requestKey },
      });
      if (prior) {
        if (prior.requestHash !== requestHash) throw new ConflictException();
        return prior;
      }
      if (input.day > baghdadDay()) throw new BadRequestException();
      const owner = await tx.animalOwner.findFirst({
        where: { ...scope, id: input.ownerId },
        select: { id: true, fullName: true },
      });
      if (
        !owner ||
        (input.farmId &&
          !(await tx.vetFarm.count({ where: { ...scope, id: input.farmId, ownerId: owner.id } })))
      )
        throw new NotFoundException();
      const clinic = await tx.branch.findFirstOrThrow({
        where: { organizationId: org, id: branch },
        select: { name: true },
      });
      const lines: Prisma.VetInvoiceLineCreateManyInvoiceInput[] = [];
      const pending = new Set<string>();
      let subtotal = 0;
      for (const [sort, line] of input.lines.entries()) {
        const { source, animalId, ...amounts } = line;
        let animal = { animalId, animalName: undefined as string | undefined };
        let sourceRef: string | undefined;
        if (source) {
          sourceRef = source.kind + ':' + source.id;
          if (
            pending.has(sourceRef) ||
            (await tx.vetInvoiceLine.count({ where: { ...scope, reservedSource: sourceRef } }))
          )
            throw new ConflictException();
          pending.add(sourceRef);
          const item = await sourceLine(tx, s, { id: owner.id, farmId: input.farmId }, source);
          if (animalId && animalId !== item.animalId) throw new ConflictException();
          if (
            item.amount !== undefined &&
            (!new Prisma.Decimal(line.quantity).eq(1) || line.unitPriceIqd !== item.amount)
          )
            throw new ConflictException();
          animal = { animalId: item.animalId, animalName: item.animalName };
        } else if (animalId) {
          const existing = await tx.animal.findFirst({
            where: { ...scope, id: animalId, ownerId: owner.id },
            select: { animalName: true, animalNumber: true },
          });
          if (!existing) throw new NotFoundException();
          animal.animalName = title(existing);
        }
        const gross = new Prisma.Decimal(line.quantity)
          .mul(line.unitPriceIqd)
          .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP)
          .toNumber();
        if (gross > 1_000_000_000 || line.discountIqd > gross) throw new BadRequestException();
        const lineTotalIqd = gross - line.discountIqd;
        subtotal += lineTotalIqd;
        lines.push({
          ...animal,
          ...amounts,
          sort,
          sourceRef,
          reservedSource: sourceRef,
          lineTotalIqd,
        });
      }
      if (subtotal > 1_000_000_000 || input.discountIqd > subtotal) throw new BadRequestException();
      const row = await tx.vetInvoice.create({
        data: {
          ...scope,
          ownerId: owner.id,
          farmId: input.farmId,
          ownerName: owner.fullName,
          clinicName: clinic.name,
          serial: 'V-I-' + randomUUID(),
          day: input.day,
          subtotalIqd: subtotal,
          discountIqd: input.discountIqd,
          totalIqd: subtotal - input.discountIqd,
          notes: input.notes,
          createdBy: s.userId,
          requestKey: input.requestKey,
          requestHash,
          lines: { createMany: { data: lines } },
        },
      });
      await audit(tx, org, s.userId, 'vet.invoice.created', row.id, { branchId: branch });
      return row;
    });
  }
  @Patch('invoices/:id') async invoiceChange(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      id = parse(z.uuid(), rawId),
      input = parse(vetInvoiceChange, raw),
      scope = key(s),
      requestHash = hash(input);
    return this.locked(s, async (tx) => {
      const row = await tx.vetInvoice.findFirst({ where: { ...scope, id } });
      if (!row) throw new NotFoundException();
      const replay = await tx.vetInvoiceEvent.findFirst({
        where: { ...scope, invoiceId: id, requestKey: input.requestKey },
      });
      if (replay) {
        if (replay.requestHash !== requestHash) throw new ConflictException();
        return row;
      }
      if (row.version !== input.version || row.status === 'cancelled')
        throw new ConflictException();
      let status = row.status,
        paidIqd = row.paidIqd,
        reason = '';
      if (input.action === 'issue') {
        if (row.status !== 'draft') throw new ConflictException();
        status = 'issued';
      } else if (input.action === 'cancel') {
        if (row.paidIqd !== 0) throw new ConflictException();
        status = 'cancelled';
        reason = input.reason;
        await tx.vetInvoiceLine.updateMany({
          where: { ...scope, invoiceId: id },
          data: { reservedSource: null },
        });
      } else {
        if (row.status !== 'issued') throw new ConflictException();
        paidIqd += input.action === 'pay' ? input.amountIqd : -input.amountIqd;
        reason = input.notes;
        if (paidIqd < 0 || paidIqd > row.totalIqd) throw new ConflictException();
        const shift = await this.openShift(tx, s);
        await tx.vetInvoiceEntry.create({
          data: {
            ...scope,
            invoiceId: id,
            cashShiftId: shift.id,
            kind: input.action,
            method: input.method,
            amountIqd: input.amountIqd,
            day: baghdadDay(),
            notes: input.notes,
            actorId: s.userId,
          },
        });
      }
      const changed = await tx.vetInvoice.update({
        where: { id },
        data: { status, paidIqd, version: { increment: 1 } },
      });
      await tx.vetInvoiceEvent.create({
        data: {
          ...scope,
          invoiceId: id,
          version: changed.version,
          action: input.action,
          reason,
          actorId: s.userId,
          requestKey: input.requestKey,
          requestHash,
        },
      });
      await audit(tx, org, s.userId, 'vet.invoice.' + input.action, id, { branchId: branch });
      return changed;
    });
  }

  @Get('expenses') async expenses(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      { page } = parse(paging, raw);
    const rows = await this.db.vetExpense.findMany({
      where: key(s),
      orderBy: [{ day: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: 16,
      skip: (page - 1) * 15,
    });
    return { rows: rows.slice(0, 15), more: rows.length > 15 };
  }
  @Post('expenses') async expense(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      input = parse(vetExpenseInput, raw),
      scope = key(s),
      requestHash = hash(input);
    return this.locked(s, async (tx) => {
      const previous = await tx.vetExpense.findFirst({
        where: { ...scope, requestKey: input.requestKey },
      });
      if (previous) {
        if (previous.requestHash !== requestHash) throw new ConflictException();
        return previous;
      }
      const shift = await this.openShift(tx, s);
      const row = await tx.vetExpense.create({
        data: {
          ...scope,
          ...input,
          cashShiftId: shift.id,
          day: baghdadDay(),
          actorId: s.userId,
          requestHash,
        },
      });
      await audit(tx, org, s.userId, 'vet.expense.recorded', row.id, { branchId: branch });
      return row;
    });
  }
  @Get('cash-shifts') async shifts(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      { page } = parse(paging, raw);
    const rows = await this.db.vetCashShift.findMany({
      where: key(s),
      orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
      take: 16,
      skip: (page - 1) * 15,
    });
    return { rows: rows.slice(0, 15).map(resultShape), more: rows.length > 15 };
  }
  @Post('cash-shifts') async open(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      input = parse(vetShiftOpen, raw),
      scope = key(s),
      requestHash = hash(input);
    return this.locked(s, async (tx) => {
      const previous = await tx.vetCashShift.findFirst({
        where: { ...scope, requestKey: input.requestKey },
      });
      if (previous) {
        if (previous.requestHash !== requestHash) throw new ConflictException();
        return resultShape(previous);
      }
      if (await tx.vetCashShift.count({ where: { ...scope, closedAt: null } }))
        throw new ConflictException();
      const row = await tx.vetCashShift.create({
        data: { ...scope, ...input, requestHash, openedBy: s.userId },
      });
      await audit(tx, org, s.userId, 'vet.cash_shift.opened', row.id, { branchId: branch });
      return resultShape(row);
    });
  }
  @Post('cash-shifts/:id/close') async close(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch),
      input = parse(vetShiftClose, raw);
    return this.closeOrCorrect(s, parse(z.uuid(), rawId), input);
  }
  @Post('cash-shifts/:id/correct') async correct(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'settings.manage'),
      input = parse(vetShiftCorrection, raw);
    if (!s.permissions.includes('finance.manage')) throw new ForbiddenException();
    return this.closeOrCorrect(s, parse(z.uuid(), rawId), input);
  }
  private async closeOrCorrect(
    s: VetBranchScope,
    id: string,
    input: z.output<typeof vetShiftClose> & { reason?: string },
  ) {
    const scope = key(s),
      requestHash = hash(input),
      correcting = !!input.reason;
    return this.locked(s, async (tx) => {
      const shift = await tx.vetCashShift.findFirst({ where: { ...scope, id } });
      if (!shift) throw new NotFoundException();
      const previous = await tx.vetShiftCorrection.findFirst({
        where: { ...scope, shiftId: id, requestKey: input.requestKey },
      });
      if (previous) {
        if (previous.requestHash !== requestHash) throw new ConflictException();
        return resultShape(shift);
      }
      if (shift.version !== input.version || !!shift.closedAt !== correcting)
        throw new ConflictException();
      const actual = BigInt(input.actualCashIqd);
      let expected = shift.expectedCashIqd ?? BigInt(shift.openingIqd),
        closing: Prisma.InputJsonObject | undefined;
      if (!correcting) {
        const entries = await tx.$queryRaw<{ kind: string; method: string; amount: bigint }[]>`
          SELECT kind,method,SUM("amountIqd")::bigint AS amount FROM "VetInvoiceEntry"
          WHERE "organizationId"=${s.organizationId}::uuid AND "branchId"=${s.branchId}::uuid AND "cashShiftId"=${id}::uuid GROUP BY kind,method`;
        const expenses = await tx.$queryRaw<{ method: string; amount: bigint }[]>`
          SELECT method,SUM("amountIqd")::bigint AS amount FROM "VetExpense"
          WHERE "organizationId"=${s.organizationId}::uuid AND "branchId"=${s.branchId}::uuid AND "cashShiftId"=${id}::uuid GROUP BY method`;
        for (const entry of entries)
          if (entry.method === 'cash')
            expected += entry.kind === 'pay' ? entry.amount : -entry.amount;
        expected -= expenses.find((row) => row.method === 'cash')?.amount ?? 0n;
        closing = {
          entries: entries.map((row) => ({ ...row, amount: row.amount.toString() })),
          expenses: expenses.map((row) => ({ ...row, amount: row.amount.toString() })),
        };
      }
      const row = await tx.vetCashShift.update({
        where: { id },
        data: {
          expectedCashIqd: expected,
          actualCashIqd: actual,
          differenceIqd: actual - expected,
          version: { increment: 1 },
          ...(correcting ? {} : { closedBy: s.userId, closedAt: new Date(), closing }),
        },
      });
      await tx.vetShiftCorrection.create({
        data: {
          ...scope,
          shiftId: id,
          version: row.version,
          actualCashIqd: actual,
          expectedCashIqd: expected,
          reason: input.reason ?? '',
          actorId: s.userId,
          requestKey: input.requestKey,
          requestHash,
        },
      });
      await audit(
        tx,
        s.organizationId,
        s.userId,
        correcting ? 'vet.cash_shift.corrected' : 'vet.cash_shift.closed',
        id,
        { branchId: s.branchId },
      );
      return resultShape(row);
    });
  }
}

@Controller('api/vet/:org/branches/:branch/reports')
export class VetReportsController {
  constructor(@Inject(ClinicService) private readonly foundation: ClinicService) {}
  private get db() {
    return this.foundation.db;
  }

  @Get() async report(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() raw: unknown,
  ) {
    const s = await vetBranchScope(this.db, req, org, branch, 'vet.reports.view');
    const query = parse(vetReportQuery, raw),
      to = query.to ?? baghdadDay(),
      from = query.from ?? addDays(to, -6);
    if (from > to || from < addDays(to, -366) || to > baghdadDay()) throw new BadRequestException();
    const scope = key(s),
      finance = s.permissions.includes('finance.manage');
    const membership = query.compare
      ? await this.db.membership.findUniqueOrThrow({
          where: { organizationId_userId: { organizationId: org, userId: s.userId } },
          select: { organizationWide: true, branches: { select: { branchId: true } } },
        })
      : undefined;
    const branches = await this.db.branch.findMany({
      where: {
        organizationId: org,
        clinicActive: true,
        vetProfile: { isNot: null },
        id: !membership
          ? branch
          : membership.organizationWide
            ? undefined
            : { in: membership.branches.map((row) => row.branchId) },
      },
      select: { id: true, name: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 30,
    });
    const result = await Promise.all(
      branches.map(async (site) => {
        const branchId = site.id,
          start = dayStart(from),
          last = dayStart(addDays(to, 1));
        const counts = await this.db.$queryRaw<{ summary: Record<string, unknown> }[]>`
        WITH p AS (
          SELECT ${org}::uuid AS org,${branchId}::uuid AS branch,${from}::text AS start,${to}::text AS last,
                 ${start}::timestamp AS start_ts,${last}::timestamp AS end_ts
        ), owners AS (
          SELECT COUNT(*) AS total,COUNT(*) FILTER(WHERE "createdAt">=p.start_ts AND "createdAt"<p.end_ts) AS new
          FROM "AnimalOwner",p WHERE "organizationId"=p.org AND "branchId"=p.branch
        ), animals AS (
          SELECT COUNT(*) AS total,COUNT(*) FILTER(WHERE "createdAt">=p.start_ts AND "createdAt"<p.end_ts) AS new
          FROM "Animal",p WHERE "organizationId"=p.org AND "branchId"=p.branch
        ), appointment AS (
          SELECT a.* FROM "VetAppointment" a,p WHERE a."organizationId"=p.org AND a."branchId"=p.branch AND a.day BETWEEN p.start AND p.last
        ), completed AS (
          SELECT v."animalId",v."startedAt",v."completedAt",a."visitType",a.day
          FROM "VetVisit" v JOIN appointment a ON v."appointmentId"=a.id
          WHERE v."completedAt" IS NOT NULL
        ), duration AS (
          SELECT AVG(EXTRACT(EPOCH FROM "completedAt"-"startedAt")/60) AS minutes FROM completed
        ), waiting AS (
          SELECT AVG(EXTRACT(EPOCH FROM v."startedAt"-e."createdAt")/60) AS minutes
          FROM appointment a JOIN "VetVisit" v ON a.id=v."appointmentId"
          JOIN "VetAppointmentEvent" e ON e."appointmentId"=a.id AND e.action='arrive'
          WHERE v."startedAt">=e."createdAt"
        ), prevention AS (
          SELECT e.* FROM "VetPreventionEvent" e,p WHERE e."organizationId"=p.org AND e."branchId"=p.branch AND e.day BETWEEN p.start AND p.last
        ), operations AS (
          SELECT COUNT(*) AS total,COUNT(*) FILTER(WHERE status='completed') AS complete
          FROM "VetSurgery" s,p WHERE s."organizationId"=p.org AND s."branchId"=p.branch AND s."startsAt">=p.start_ts AND s."startsAt"<p.end_ts
        ), admissions AS (
          SELECT COUNT(*) AS total,COUNT(*) FILTER(WHERE status='discharged') AS discharged
          FROM "VetAdmission" a,p WHERE a."organizationId"=p.org AND a."branchId"=p.branch AND a."startsAt">=p.start_ts AND a."startsAt"<p.end_ts
        )
        SELECT jsonb_build_object(
          'owners',(SELECT total FROM owners),'newOwners',(SELECT new FROM owners),
          'animals',(SELECT total FROM animals),'newAnimals',(SELECT new FROM animals),
          'species',(SELECT COALESCE(jsonb_object_agg(species,total),'{}') FROM (
            SELECT species,COUNT(*) AS total FROM "Animal",p WHERE "organizationId"=p.org AND "branchId"=p.branch GROUP BY species
          ) s),
          'breeds',(SELECT COALESCE(jsonb_object_agg(breed,total),'{}') FROM (
            SELECT breed,COUNT(*) AS total FROM "Animal",p WHERE "organizationId"=p.org AND "branchId"=p.branch GROUP BY breed ORDER BY total DESC LIMIT 40
          ) b),
          'bookings',(SELECT COUNT(*) FROM appointment),
          'visitTypes',(SELECT COALESCE(jsonb_object_agg("visitType",total),'{}') FROM (
            SELECT "visitType",COUNT(*) AS total FROM appointment GROUP BY "visitType"
          ) v),'emergencies',(SELECT COUNT(*) FROM appointment WHERE "priorityRank"=2),
          'cancellations',(SELECT COUNT(*) FROM appointment WHERE status='cancelled'),
          'noShows',(SELECT COUNT(*) FROM appointment WHERE status='no_show'),
          'completedVisits',(SELECT COUNT(*) FROM completed),
          'returningAnimals',(SELECT COUNT(DISTINCT c."animalId") FROM completed c,p WHERE EXISTS (
            SELECT 1 FROM "VetVisit" v WHERE v."organizationId"=p.org AND v."branchId"=p.branch AND v."animalId"=c."animalId" AND v."completedAt"<p.start_ts
          )),
          'waitMinutes',(SELECT ROUND(minutes,1) FROM waiting),'visitMinutes',(SELECT ROUND(minutes,1) FROM duration),
          'vaccines',(SELECT COUNT(*) FROM prevention WHERE kind='vaccine' AND source='administered'),
          'vaccineLots',(SELECT COALESCE(jsonb_object_agg(lot,total),'{}') FROM (
            SELECT details->>'lot' AS lot,COUNT(*) AS total FROM prevention
            WHERE kind='vaccine' AND source='administered' AND COALESCE(details->>'lot','')<>'' GROUP BY details->>'lot' ORDER BY total DESC LIMIT 40
          ) lots),
          'surgeries',(SELECT total FROM operations),'completedSurgeries',(SELECT complete FROM operations),
          'admissions',(SELECT total FROM admissions),'discharges',(SELECT discharged FROM admissions),
          'occupiedCages',(SELECT COUNT(*) FROM "VetAdmission" a,p WHERE a."organizationId"=p.org AND a."branchId"=p.branch AND a.status='admitted'),
          'fieldVisits',(SELECT COUNT(*) FROM "VetFarmEvent" e,p WHERE e."organizationId"=p.org AND e."branchId"=p.branch AND e.action='visit' AND e.day BETWEEN p.start AND p.last),
          'farmBirths',(SELECT COALESCE(SUM(e.count),0) FROM "VetFarmEvent" e,p WHERE e."organizationId"=p.org AND e."branchId"=p.branch AND e.action='birth' AND e.day BETWEEN p.start AND p.last),
          'farmDeaths',(SELECT COALESCE(SUM(e.count),0) FROM "VetFarmEvent" e,p WHERE e."organizationId"=p.org AND e."branchId"=p.branch AND e.action='death' AND e.day BETWEEN p.start AND p.last)
        ) AS summary`;
        const financial = finance
          ? await this.db.$queryRaw<{ summary: Record<string, unknown> }[]>`
        WITH p AS (SELECT ${org}::uuid AS org,${branchId}::uuid AS branch,${from}::text AS start,${to}::text AS last,
                         ${baghdadDay()}::text AS today,${start}::timestamp AS start_ts,${last}::timestamp AS end_ts),
        paid AS (SELECT COALESCE(SUM("amountIqd") FILTER(WHERE kind='pay'),0) AS received,
                        COALESCE(SUM("amountIqd") FILTER(WHERE kind='refund'),0) AS refunded
                 FROM "VetInvoiceEntry" e,p WHERE e."organizationId"=p.org AND e."branchId"=p.branch AND e.day BETWEEN p.start AND p.last),
        spend AS (SELECT COALESCE(SUM("amountIqd"),0) AS spent FROM "VetExpense" e,p
                  WHERE e."organizationId"=p.org AND e."branchId"=p.branch AND e.day BETWEEN p.start AND p.last),
        billed AS (SELECT COALESCE(SUM("totalIqd"),0) AS invoiced,COALESCE(SUM("totalIqd"-"paidIqd"),0) AS outstanding FROM "VetInvoice" i,p
                   WHERE i."organizationId"=p.org AND i."branchId"=p.branch AND i.status='issued' AND i.day BETWEEN p.start AND p.last)
        SELECT jsonb_build_object('received',(SELECT received FROM paid),'refunded',(SELECT refunded FROM paid),
          'expenses',(SELECT spent FROM spend),'netCash',(SELECT paid.received-paid.refunded-spend.spent FROM paid,spend),
          'invoiced',(SELECT invoiced FROM billed),'outstanding',(SELECT outstanding FROM billed),
          'stockMovements',(SELECT COALESCE(jsonb_object_agg(action,total),'{}') FROM (
            SELECT action,COUNT(*) AS total FROM "VetStockMovement",p WHERE "organizationId"=p.org AND "branchId"=p.branch
              AND "createdAt">=p.start_ts AND "createdAt"<p.end_ts GROUP BY action
          ) x),
          'expiredLots',(SELECT COUNT(*) FROM "VetStockLot",p WHERE "organizationId"=p.org AND "branchId"=p.branch AND expiry<p.today AND "onHand">0)
        ) AS summary`
          : null;
        return {
          branchId,
          name: site.name,
          summary: counts[0].summary,
          financial: financial?.[0].summary ?? null,
        };
      }),
    );
    return { from, to, branches: result };
  }
}
