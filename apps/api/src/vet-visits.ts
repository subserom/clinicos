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
import type { Request } from 'express';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import { valuesSchema } from '../../../packages/contracts/src/medical-forms';
import { daySchema } from '../../../packages/contracts/src/platform';
import { vetVisitTypes } from '../../../packages/contracts/src/vet-appointments';
import { vetWeight } from '../../../packages/contracts/src/vet-animals';
import {
  composeVetVisitTemplate,
  type VetTemplateSettings,
} from '../../../packages/contracts/src/vet-visit-templates';
import {
  vetVisitAddonsChange,
  vetVisitCorrect,
  vetVisitDefinition,
  vetVisitFinish,
  vetVisitSave,
  type VetVisitDefinition,
} from '../../../packages/contracts/src/vet-visits';
import { vetBranchScope, type VetBranchScope } from './vet-animals';
import {
  vetAppointmentEvent,
  vetAppointmentInclude,
  vetAppointmentSearch,
} from './vet-appointment-data';
import { templateSettings } from './vet-controller';
import { audit, ClinicService, parse } from './service';

const historyQuery = z.strictObject({
  animalId: z.uuid().optional(),
  ownerId: z.uuid().optional(),
  day: daySchema.optional(),
  visitType: z.enum(vetVisitTypes).optional(),
  q: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
type Tx = Prisma.TransactionClient;
function scopeOf({ organizationId, branchId }: VetBranchScope) {
  return { organizationId, branchId };
}
function snapshot(
  species: VetVisitDefinition['species'],
  settings: VetTemplateSettings,
  addons: VetVisitDefinition['addons'] = [],
): VetVisitDefinition {
  const ar = composeVetVisitTemplate({ species, settings, addons, language: 'ar' });
  const en = composeVetVisitTemplate({ species, settings, addons, language: 'en' });
  return {
    species,
    settings,
    addons: ar.addons,
    catalogVersion: ar.catalogVersion,
    forms: { ar: ar.definition, en: en.definition },
  };
}

async function validateAnswers(
  tx: Tx,
  visit: {
    organizationId: string;
    branchId: string;
    animalId: string;
    definition: Prisma.JsonValue;
  },
  payload: unknown,
  complete = false,
) {
  const definition = vetVisitDefinition.parse(visit.definition).forms.en;
  const answers = parse(valuesSchema(definition, complete), payload);
  const photoIds = new Set<string>();
  for (const field of definition.fields) {
    if (field.type !== 'image_pair') continue;
    const pair = answers[field.id] as { beforeId?: string; afterId?: string } | undefined;
    if (pair?.beforeId) photoIds.add(pair.beforeId);
    if (pair?.afterId) photoIds.add(pair.afterId);
  }
  if (
    photoIds.size &&
    (await tx.animalAttachment.count({
      where: {
        id: { in: [...photoIds] },
        organizationId: visit.organizationId,
        branchId: visit.branchId,
        animalId: visit.animalId,
        removedAt: null,
        mime: { startsWith: 'image/' },
      },
    })) !== photoIds.size
  )
    throw new BadRequestException();

  if (answers.vet_weight) {
    const weight = answers.vet_weight as { value: number; unit: string };
    parse(vetWeight, {
      weight: String(weight.value),
      unit: weight.unit,
      measurementDate: baghdadDay(),
    });
  }
  return answers as Prisma.InputJsonObject;
}

@Controller('api/vet/:org/branches/:branch')
export class VetVisitsController {
  constructor(@Inject(ClinicService) private readonly foundation: ClinicService) {}
  private get db() {
    return this.foundation.db;
  }

  private scope(req: Request, org: string, branch: string, write = false) {
    return vetBranchScope(
      this.db,
      req,
      org,
      branch,
      write ? 'vet.animals.medical.write' : 'vet.animals.medical.read',
    );
  }
  private locked<T>(scope: VetBranchScope, task: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      const found = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Branch"
        WHERE id=${scope.branchId}::uuid AND "organizationId"=${scope.organizationId}::uuid AND "clinicActive" FOR UPDATE`;
      if (!found.length) throw new NotFoundException();
      return task(tx);
    });
  }
  private async editable(tx: Tx, s: VetBranchScope, id: string) {
    const visit = await tx.vetVisit.findFirst({
      where: { ...scopeOf(s), id },
      include: { appointment: true },
    });
    if (!visit) throw new NotFoundException();
    if (visit.doctorId !== s.userId && !s.permissions.includes('settings.manage'))
      throw new ForbiddenException();
    return visit;
  }

  @Get('work-queue') async queue(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
  ) {
    const s = await this.scope(req, org, branch, true);
    return this.db.vetAppointment.findMany({
      where: {
        ...scopeOf(s),
        OR: [
          { day: baghdadDay(), status: { in: ['arrived', 'called'] } },
          { status: 'in_progress' },
        ],
        ...(!s.permissions.includes('settings.manage')
          ? { AND: [{ OR: [{ doctorId: null }, { doctorId: s.userId }] }] }
          : {}),
      },
      orderBy: [{ day: 'asc' }, { priorityRank: 'desc' }, { number: 'asc' }],
      include: { ...vetAppointmentInclude, visit: { select: { id: true } } },
      take: 250,
    });
  }

  @Post('appointments/:entry/visit') async open(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('entry') raw: string,
  ) {
    const s = await this.scope(req, org, branch, true);
    const id = parse(z.uuid(), raw);
    return this.locked(s, async (tx) => {
      const appointment = await tx.vetAppointment.findFirst({
        where: { ...scopeOf(s), id },
        include: { visit: true, animal: { select: { species: true, status: true } } },
      });
      if (!appointment) throw new NotFoundException();
      if (
        appointment.doctorId &&
        appointment.doctorId !== s.userId &&
        !s.permissions.includes('settings.manage')
      )
        throw new ForbiddenException();
      if (appointment.visit) return appointment.visit;
      if (
        !['arrived', 'called'].includes(appointment.status) ||
        appointment.day !== baghdadDay() ||
        appointment.animal.status !== 'active'
      )
        throw new ConflictException();

      const settings = await templateSettings(tx, org, branch);
      const kind = parse(vetVisitDefinition.shape.species, appointment.animal.species);
      const visitType = appointment.visitType;
      const addons = vetVisitDefinition.shape.addons.parse(
        visitType === 'pregnancy'
          ? ['reproduction']
          : visitType === 'postoperative'
            ? ['surgery']
            : visitType === 'vaccination' || visitType === 'routine'
              ? ['prevention']
              : visitType === 'surgery' || visitType === 'emergency'
                ? [visitType]
                : [],
      );
      const doctorId = appointment.doctorId ?? s.userId;
      const visit = await tx.vetVisit.create({
        data: {
          ...scopeOf(s),
          appointmentId: id,
          animalId: appointment.animalId,
          ownerId: appointment.ownerId,
          doctorId,
          definition: snapshot(kind, settings, addons),
        },
      });
      const changed = await tx.vetAppointment.update({
        where: { id },
        data: { doctorId, status: 'in_progress', version: { increment: 1 } },
      });
      await vetAppointmentEvent(tx, s, changed, 'visit_started');
      return visit;
    });
  }

  @Get('visits') async history(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch);
    const query = parse(historyQuery, raw);
    const where: Prisma.VetVisitWhereInput = {
      ...scopeOf(s),
      completedAt: { not: null },
      animalId: query.animalId,
      ownerId: query.ownerId,
      appointment: {
        day: query.day,
        visitType: query.visitType,
        ...(query.q ? vetAppointmentSearch(query.q) : {}),
      },
    };
    const pageSize = 15;
    const [rows, total] = await this.db.$transaction([
      this.db.vetVisit.findMany({
        where,
        skip: (query.page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          animalId: true,
          doctorId: true,
          completedAt: true,
          appointment: {
            select: {
              visitType: true,
              day: true,
              number: true,
              animal: vetAppointmentInclude.animal,
              owner: vetAppointmentInclude.owner,
            },
          },
          doctor: { select: { name: true } },
        },
      }),
      this.db.vetVisit.count({ where }),
    ]);
    return { rows, total, pages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  @Get('visits/:id') async get(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
  ) {
    const s = await this.scope(req, org, branch);
    const id = parse(z.uuid(), raw);
    const row = await this.db.vetVisit.findFirst({ where: { ...scopeOf(s), id } });
    if (!row) throw new NotFoundException();
    if (!row.completedAt && row.doctorId !== s.userId && !s.permissions.includes('settings.manage'))
      throw new ForbiddenException();
    return row;
  }

  @Patch('visits/:id') async save(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, true);
    const id = parse(z.uuid(), raw),
      input = parse(vetVisitSave, body);
    return this.locked(s, async (tx) => {
      const visit = await this.editable(tx, s, id);
      if (visit.completedAt) throw new ConflictException();
      const answers = await validateAnswers(tx, visit, input.answers);
      if (visit.lastSaveKey === input.requestKey && isDeepStrictEqual(visit.answers, answers))
        return { version: visit.version };
      if (visit.version !== input.version) throw new ConflictException();
      return tx.vetVisit.update({
        where: { id },
        data: { answers, lastSaveKey: input.requestKey, version: { increment: 1 } },
        select: { version: true },
      });
    });
  }

  @Patch('visits/:id/addons') async addons(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, true);
    const id = parse(z.uuid(), raw),
      input = parse(vetVisitAddonsChange, body);
    return this.locked(s, async (tx) => {
      const visit = await this.editable(tx, s, id);
      if (visit.completedAt || visit.version !== input.version) throw new ConflictException();
      const original = vetVisitDefinition.parse(visit.definition);
      if (input.addons.every((addon) => original.addons.includes(addon))) return visit;
      const definition = snapshot(original.species, original.settings, [
        ...original.addons,
        ...input.addons,
      ]);
      for (const language of ['ar', 'en'] as const) {
        const upgrade = definition.forms[language];
        const existing = new Map(original.forms[language].fields.map((field) => [field.id, field]));
        upgrade.fields = upgrade.fields.map((field) => existing.get(field.id) ?? field);
        const kept = new Set(upgrade.fields.map((field) => field.id));
        upgrade.fields.push(
          ...original.forms[language].fields.filter((field) => !kept.has(field.id)),
        );
      }
      return tx.vetVisit.update({
        where: { id },
        data: { definition: vetVisitDefinition.parse(definition), version: { increment: 1 } },
      });
    });
  }

  @Post('visits/:id/complete') async complete(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, true);
    const id = parse(z.uuid(), raw),
      input = parse(vetVisitFinish, body);
    return this.locked(s, async (tx) => {
      const visit = await this.editable(tx, s, id);
      if (visit.completedAt && visit.completionKey === input.requestKey) return visit;
      if (
        visit.completedAt ||
        visit.version !== input.version ||
        visit.appointment.status !== 'in_progress'
      )
        throw new ConflictException();

      const answers = await validateAnswers(tx, visit, visit.answers, true);
      const now = new Date();
      const followUpDay =
        (typeof answers.vet_followUpDate === 'string' && answers.vet_followUpDate) || null;
      if (
        followUpDay &&
        (followUpDay < baghdadDay(now) ||
          typeof answers.vet_followUpReason !== 'string' ||
          !answers.vet_followUpReason.trim())
      )
        throw new BadRequestException();
      let weightRecordId: string | undefined;
      if (answers.vet_weight) {
        if (!s.permissions.includes('vet.animals.weights.write')) throw new ForbiddenException();
        const { value, unit } = answers.vet_weight as { value: number; unit: string };
        const weight = new Prisma.Decimal(value);
        weightRecordId = (
          await tx.animalWeightRecord.create({
            data: {
              ...scopeOf(s),
              animalId: visit.animalId,
              unit,
              weight,
              grams: weight.mul(unit === 'kg' ? 1000 : 1),
              recordedBy: s.userId,
              measurementDate: visit.appointment.day,
              notes: '',
            },
            select: { id: true },
          })
        ).id;
        await audit(tx, org, s.userId, 'vet.animal.weight.recorded', weightRecordId, {
          branchId: branch,
        });
      }
      await tx.vetVisitRevision.create({
        data: {
          ...scopeOf(s),
          visitId: id,
          version: visit.version + 1,
          answers,
          reason: '',
          actorId: s.userId,
          requestKey: input.requestKey,
        },
      });
      const appointment = await tx.vetAppointment.update({
        where: { id: visit.appointmentId },
        data: { status: 'completed', followUpDay, version: { increment: 1 } },
      });
      await vetAppointmentEvent(tx, s, appointment, 'visit_completed');
      return tx.vetVisit.update({
        where: { id },
        data: {
          completedAt: now,
          weightRecordId,
          completionKey: input.requestKey,
          version: { increment: 1 },
        },
      });
    });
  }

  @Get('visits/:id/revisions') async revisions(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
  ) {
    const s = await this.scope(req, org, branch);
    const id = parse(z.uuid(), raw);
    return this.db.vetVisitRevision.findMany({
      where: { ...scopeOf(s), visitId: id },
      orderBy: { version: 'desc' },
      select: { version: true, reason: true, createdAt: true, actorId: true, answers: true },
      take: 50,
    });
  }

  @Post('visits/:id/corrections') async correct(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, org, branch, true);
    const id = parse(z.uuid(), raw),
      input = parse(vetVisitCorrect, body);
    return this.locked(s, async (tx) => {
      const visit = await this.editable(tx, s, id);
      if (!visit.completedAt) throw new ConflictException();
      const answers = await validateAnswers(tx, visit, input.answers, true);
      const previous = await tx.vetVisitRevision.findFirst({
        where: { ...scopeOf(s), visitId: id, requestKey: input.requestKey },
      });
      if (previous) {
        if (previous.reason !== input.reason || !isDeepStrictEqual(previous.answers, answers))
          throw new ConflictException();
        return visit;
      }
      if (visit.version !== input.version) throw new ConflictException();
      const old = visit.answers as Record<string, unknown>;
      if (
        !isDeepStrictEqual(old.vet_weight, answers.vet_weight) ||
        !isDeepStrictEqual(old.vet_followUpDate, answers.vet_followUpDate)
      )
        throw new BadRequestException();
      await tx.vetVisitRevision.create({
        data: {
          ...scopeOf(s),
          visitId: id,
          version: visit.version + 1,
          answers,
          reason: input.reason,
          actorId: s.userId,
          requestKey: input.requestKey,
        },
      });
      await audit(tx, org, s.userId, 'vet.visit.corrected', id, { branchId: branch });
      return tx.vetVisit.update({ where: { id }, data: { answers, version: { increment: 1 } } });
    });
  }
}
