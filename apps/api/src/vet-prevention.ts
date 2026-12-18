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
import { randomUUID, createHash } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { addDays, baghdadDay } from '../../../packages/config/src/clinic-time';
import {
  vetPreventionChange,
  vetPreventionProgram,
  vetPreventionQuery,
  vetPreventionRecord,
  vetReminderDays,
  vetPreventionState,
} from '../../../packages/contracts/src/vet-prevention';
import { vetBranchScope, type VetBranchScope } from './vet-animals';
import { audit, ClinicService, parse } from './service';
import { dispenseVetStock } from './vet-stock';

type Tx = Prisma.TransactionClient;
type Event = Prisma.VetPreventionEventGetPayload<{ include: typeof eventInclude }>;
type PreventionSource = z.output<typeof vetPreventionRecord>['source'];
const eventInclude = {
  animal: { select: { animalName: true, animalNumber: true } },
  owner: { select: { fullName: true } },
  doctor: { select: { name: true } },
} satisfies Prisma.VetPreventionEventInclude;
const fingerprint = (payload: unknown) =>
  createHash('sha256').update(JSON.stringify(payload)).digest('hex');
const certificateIssue = z.strictObject({
  requestKey: z.uuid(),
  reason: z.string().trim().max(500).default(''),
});

function key({ organizationId, branchId }: VetBranchScope) {
  return { organizationId, branchId };
}
function publicEvent(event: Event, today: string) {
  const { requestHash, requestKey, organizationId, branchId, details, ...rest } = event;
  return {
    ...rest,
    ...(details as Prisma.JsonObject),
    state:
      event.source === 'scheduled' && !event.voided && event.changeReason && event.day > today
        ? 'postponed'
        : vetPreventionState(
            event.source as PreventionSource,
            event.day,
            today,
            event.voided as 'postponed' | 'cancelled' | 'fulfilled' | null,
          ),
  };
}
async function cancelReminders(tx: Tx, s: VetBranchScope, eventId: string) {
  await tx.vetPreventionReminder.updateMany({
    where: { ...key(s), eventId, status: 'pending_configuration' },
    data: { status: 'cancelled' },
  });
}
async function putReminders(
  tx: Tx,
  s: VetBranchScope,
  event: { id: string; day: string; version: number },
  today: string,
) {
  await tx.vetPreventionReminder.createMany({
    data: vetReminderDays(event.day, today).map((reminder) => ({
      ...key(s),
      eventId: event.id,
      eventVersion: event.version,
      offset: reminder.offset,
      day: reminder.day,
      status: 'pending_configuration',
    })),
    skipDuplicates: true,
  });
}

@Controller('api/vet')
export class VetPreventionController {
  constructor(@Inject(ClinicService) private readonly foundation: ClinicService) {}
  private get db() {
    return this.foundation.db;
  }
  private scope(req: Request, org: string, branch: string, mode: 'read' | 'write' | 'settings') {
    return vetBranchScope(
      this.db,
      req,
      org,
      branch,
      {
        read: 'vet.animals.medical.read',
        write: 'vet.animals.medical.write',
        settings: 'settings.manage',
      }[mode],
    );
  }
  private async locked<T>(s: VetBranchScope, task: (tx: Tx, timezone: string) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ timezone: string }[]>`
        SELECT p."timezone" FROM "VetClinicProfile" p
        JOIN "Branch" b ON b.id=p."branchId" AND b."organizationId"=p."organizationId"
        WHERE b.id=${s.branchId}::uuid AND b."organizationId"=${s.organizationId}::uuid AND b."clinicActive"
        FOR UPDATE OF b`;
      if (!rows.length) throw new NotFoundException();
      return task(tx, rows[0].timezone);
    });
  }

  @Get(':org/branches/:branch/prevention') async list(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'read');
    const query = parse(vetPreventionQuery, raw);
    const { timezone } = await this.db.vetClinicProfile.findUniqueOrThrow({
      where: { branchId: branch },
      select: { timezone: true },
    });
    const today = branchDay(timezone);
    const scope = key(s);
    const active = { ...scope, source: 'scheduled', voided: null };
    const filters: Record<NonNullable<typeof query.state>, Prisma.VetPreventionEventWhereInput> = {
      scheduled: { source: 'scheduled', voided: null, day: { gt: today }, changeReason: null },
      due: { source: 'scheduled', voided: null, day: today },
      overdue: { source: 'scheduled', voided: null, day: { lt: today } },
      administered: { source: 'administered' },
      external: { source: 'external' },
      postponed: {
        source: 'scheduled',
        voided: null,
        changeReason: { not: null },
        day: { gt: today },
      },
      cancelled: { voided: 'cancelled' },
    };
    const where: Prisma.VetPreventionEventWhereInput = {
      ...scope,
      animalId: query.animalId,
      kind: query.kind,
      ...(query.upcoming
        ? { source: 'scheduled', voided: null }
        : query.state
        ? filters[query.state]
        : { OR: [{ voided: null }, { voided: { not: 'fulfilled' } }] }),
    };
    const [rows, count, due, soon, overdue, given] = await this.db.$transaction([
      this.db.vetPreventionEvent.findMany({
        where,
        include: eventInclude,
        take: 15,
        skip: (query.page - 1) * 15,
        orderBy: [{ day: query.upcoming ? 'asc' : 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.db.vetPreventionEvent.count({ where }),
      this.db.vetPreventionEvent.count({ where: { ...active, day: today } }),
      this.db.vetPreventionEvent.count({
        where: { ...active, day: { gt: today, lte: addDays(today, 7) } },
      }),
      this.db.vetPreventionEvent.count({ where: { ...active, day: { lt: today } } }),
      this.db.vetPreventionEvent.count({
        where: { ...scope, source: 'administered', day: { gte: addDays(today, -29), lte: today } },
      }),
    ]);
    return {
      rows: rows.map((row) => publicEvent(row, today)),
      pages: Math.max(1, Math.ceil(count / 15)),
      totals: { due, soon, overdue, given },
    };
  }

  @Post(':org/branches/:branch/prevention') async record(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'write');
    const input = parse(vetPreventionRecord, raw);
    const scope = key(s);
    const requestHash = fingerprint(input);
    return this.locked(s, async (tx, timezone) => {
      const today = branchDay(timezone);
      const previous = await tx.vetPreventionEvent.findFirst({
        where: { ...scope, requestKey: input.requestKey },
        include: eventInclude,
      });
      if (previous) {
        if (previous.requestHash !== requestHash) throw new ConflictException();
        return publicEvent(previous, today);
      }
      const {
        requestKey,
        animalId,
        visitId,
        supersedesId,
        kind,
        source,
        day,
        product,
        ...details
      } = input;
      if ((source === 'scheduled' && day < today) || (source !== 'scheduled' && day > today))
        throw new BadRequestException();
      const animal = await tx.animal.findFirst({
        where: { ...scope, id: animalId },
        select: { status: true, ownerId: true },
      });
      if (!animal) throw new NotFoundException();
      if (animal.status !== 'active' && source !== 'external') throw new ConflictException();
      if (
        visitId &&
        !(await tx.vetVisit.findFirst({
          where: {
            ...scope,
            id: visitId,
            animalId,
            OR: [
              { doctorId: s.userId },
              ...(s.permissions.includes('settings.manage') ? [{}] : []),
            ],
          },
          select: { id: true },
        }))
      )
        throw new NotFoundException();
      if (supersedesId) {
        const changed = await tx.vetPreventionEvent.updateMany({
          where: { ...scope, id: supersedesId, animalId, kind, source: 'scheduled', voided: null },
          data: { voided: 'fulfilled', version: { increment: 1 }, changedBy: s.userId },
        });
        if (!changed.count || source !== 'administered') throw new ConflictException();
        await cancelReminders(tx, s, supersedesId);
      }
      const event = await tx.vetPreventionEvent.create({
        data: {
          ...scope,
          requestKey,
          requestHash,
          animalId,
          ownerId: animal.ownerId,
          visitId,
          supersedesId,
          doctorId: s.userId,
          kind,
          source,
          day,
          product,
          details,
        },
        include: eventInclude,
      });
      if (details.stockItemId && details.amount) {
        await dispenseVetStock(tx, s, {
          itemId: details.stockItemId, quantity: details.amount, day, lot: details.lot,
          product, unit: details.unit, requestHash,
          requestKey, sourceKey: 'prevention:' + event.id, reason: 'vet.prevention.administered',
        });
      }
      if (source === 'scheduled') await putReminders(tx, s, event, today);
      if (source === 'administered' && details.nextDay && details.nextDay >= today) {
        const schedule = await tx.vetPreventionEvent.create({
          data: {
            ...scope,
            requestKey: randomUUID(),
            requestHash,
            animalId,
            ownerId: animal.ownerId,
            supersedesId: event.id,
            doctorId: s.userId,
            kind,
            source: 'scheduled',
            day: details.nextDay,
            product,
            details: { targets: details.targets },
          },
          select: { id: true, day: true, version: true },
        });
        await putReminders(tx, s, schedule, today);
      }
      await audit(tx, org, s.userId, 'vet.prevention.' + source, event.id, { branchId: branch });
      return publicEvent(event, today);
    });
  }

  @Patch(':org/branches/:branch/prevention/:id') async change(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'write');
    const id = parse(z.uuid(), rawId),
      input = parse(vetPreventionChange, raw);
    const requestHash = fingerprint(input);
    const scope = key(s);
    return this.locked(s, async (tx, timezone) => {
      const today = branchDay(timezone);
      const event = await tx.vetPreventionEvent.findFirst({
        where: { ...scope, id },
        include: eventInclude,
      });
      if (!event) throw new NotFoundException();
      const existing = await tx.vetPreventionChange.findFirst({
        where: { ...scope, eventId: id, requestKey: input.requestKey },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ConflictException();
        return publicEvent(event, today);
      }
      if (event.version !== input.version || event.source !== 'scheduled' || event.voided)
        throw new ConflictException();
      if (input.action === 'postpone' && input.day <= today) throw new BadRequestException();
      await cancelReminders(tx, s, id);
      const changed = await tx.vetPreventionEvent.update({
        where: { id },
        data: {
          changeReason: input.reason,
          changedBy: s.userId,
          version: { increment: 1 },
          voided: input.action === 'cancel' ? 'cancelled' : null,
          ...(input.action === 'postpone' ? { day: input.day } : {}),
        },
        include: eventInclude,
      });
      if (input.action === 'postpone') await putReminders(tx, s, changed, today);
      await tx.vetPreventionChange.create({
        data: {
          ...scope,
          eventId: id,
          version: changed.version,
          action: input.action,
          requestKey: input.requestKey,
          requestHash,
          actorId: s.userId,
          snapshot: {
            previousDay: event.day,
            newDay: changed.day,
            reason: input.reason,
            previousState: event.voided,
          },
        },
      });
      await audit(tx, org, s.userId, 'vet.prevention.' + input.action, id, { branchId: branch });
      return publicEvent(changed, today);
    });
  }

  @Get(':org/branches/:branch/prevention-programs') async programs(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
  ) {
    const s = await this.scope(req, org, branch, 'read');
    return this.db.vetPreventionProgram.findMany({
      where: key(s),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
      select: { id: true, definition: true, createdAt: true, doctorId: true },
    });
  }

  @Post(':org/branches/:branch/prevention-programs') async addProgram(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'settings');
    if (!s.permissions.includes('vet.animals.medical.write')) throw new BadRequestException();
    const { requestKey, ...definition } = parse(vetPreventionProgram, raw);
    const requestHash = fingerprint(definition);
    return this.locked(s, async (tx, timezone) => {
      if (definition.reviewedOn > branchDay(timezone)) throw new BadRequestException();
      const existing = await tx.vetPreventionProgram.findFirst({
        where: { ...key(s), requestKey },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ConflictException();
        return existing;
      }
      const row = await tx.vetPreventionProgram.create({
        data: { ...key(s), requestHash, requestKey, definition, doctorId: s.userId },
      });
      await audit(tx, org, s.userId, 'vet.prevention.program_saved', row.id, { branchId: branch });
      return row;
    });
  }

  @Post(':org/branches/:branch/prevention/:id/certificates') async issueCertificate(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'write');
    const id = parse(z.uuid(), rawId),
      input = parse(certificateIssue, raw);
    const scope = key(s);
    return this.locked(s, async (tx) => {
      const event = await tx.vetPreventionEvent.findFirst({
        where: { ...scope, id, kind: 'vaccine', source: 'administered' },
        include: { ...eventInclude, profile: { include: { branch: { select: { name: true } } } } },
      });
      if (!event) throw new NotFoundException();
      const existing = await tx.vetPreventionCertificate.findFirst({
        where: { ...scope, eventId: id, requestKey: input.requestKey },
      });
      if (existing) return existing;
      const previous = await tx.vetPreventionCertificate.findFirst({
        where: { ...scope, eventId: id },
        orderBy: { revision: 'desc' },
      });
      if (previous && !input.reason.trim()) {
        if (previous.revokedAt) throw new ConflictException();
        return previous;
      }
      if (previous && !previous.revokedAt)
        await tx.vetPreventionCertificate.update({
          where: { id: previous.id },
          data: { revokedAt: new Date(), revokedBy: s.userId, reason: input.reason },
        });
      const row = await tx.vetPreventionCertificate.create({
        data: {
          ...scope,
          eventId: id,
          requestKey: input.requestKey,
          issuedBy: s.userId,
          serial: previous?.serial ?? 'VET-' + randomUUID(),
          revision: (previous?.revision ?? 0) + 1,
          verificationToken: randomUUID(),
          snapshot: { clinic: event.profile.branch.name, record: publicEvent(event, event.day) },
        },
      });
      await audit(tx, org, s.userId, 'vet.prevention.certificate_issued', row.id, {
        branchId: branch,
      });
      return row;
    });
  }

  @Patch(':org/branches/:branch/prevention/certificates/:id') async revoke(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, 'write');
    const id = parse(z.uuid(), rawId),
      { reason } = parse(z.strictObject({ reason: z.string().trim().min(3).max(500) }), raw);
    return this.locked(s, async (tx) => {
      const previous = await tx.vetPreventionCertificate.findFirst({ where: { ...key(s), id } });
      if (!previous) throw new NotFoundException();
      if (!previous.revokedAt) {
        await tx.vetPreventionCertificate.update({
          where: { id },
          data: { revokedAt: new Date(), revokedBy: s.userId, reason },
        });
        await audit(tx, org, s.userId, 'vet.prevention.certificate_revoked', id, {
          branchId: branch,
        });
      }
      return { id, status: 'revoked' };
    });
  }

  @Get('certificates/:token') async verify(@Param('token') raw: string) {
    const verificationToken = parse(z.uuid(), raw);
    const row = await this.db.vetPreventionCertificate.findUnique({
      where: { verificationToken },
      select: { serial: true, revision: true, issuedAt: true, revokedAt: true, snapshot: true },
    });
    if (!row) throw new NotFoundException();
    return {
      clinic: (row.snapshot as { clinic: string }).clinic,
      serial: row.serial,
      revision: row.revision,
      issuedAt: row.issuedAt,
      valid: !row.revokedAt,
    };
  }
}

function branchDay(timeZone: string) {
  if (timeZone === 'Asia/Baghdad') return baghdadDay();
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
