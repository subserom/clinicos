import {
  Controller,
  Get,
  Post,
  Patch,
  Req,
  Param,
  Query,
  Body,
  Inject,
  ForbiddenException,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { SpecialistController } from './specialist-controller';
import { ClinicService, parse, audit } from './service';
import { digest } from './security';
import * as c from '../../../packages/contracts/src/laboratory';
import { scheduleSlots, slotIsPast } from '../../../packages/contracts/src/schedules';
import { baghdadDay, addDays } from '../../../packages/config/src/clinic-time';
@Controller('api/specialist/LabOS/:branch/operations')
export class LabOperationsController {
  private access: SpecialistController;
  constructor(@Inject(ClinicService) foundation: ClinicService) {
    this.access = new SpecialistController(foundation);
  }
  private async actor(r: Request, b: string, specialty: string, permission?: string) {
    const s = await this.access.scope(r, 'LabOS', b, specialty);
    if (permission) this.access.require(s, permission);
    if (!['lab.requests', 'lab.results', 'lab.approve', 'settings.manage'].some((p) => s.can(p)))
      throw new ForbiddenException();
    return s;
  }
  @Get() async data(
    @Req() r: Request,
    @Param('branch') b: string,
    @Query('specialty') specialty: string,
  ) {
    const s = await this.actor(r, b, specialty);
    return this.access.db.$transaction(
      async (tx) => {
        const scope = { organizationId: s.organizationId, branchId: b, specialty },
          catalog = await tx.labService.findMany({ where: scope, orderBy: { name: 'asc' } }),
          versions = await tx.labServiceVersion.findMany({
            where: scope,
            orderBy: { number: 'desc' },
          }),
          profile = await tx.labWorkProfile.findUnique({
            where: { branchId_specialty: { branchId: b, specialty } },
          });
        return {
          catalog: catalog.map((v) => ({
            ...v,
            versions: versions.filter((x) => x.serviceId === v.id),
          })),
          profile: profile || { version: 0, schedule: null },
          appointments: s.can('lab.requests')
            ? await tx.labAppointment.findMany({
                where: { ...scope, day: { gte: addDays(baghdadDay(), -30) } },
                orderBy: [{ day: 'asc' }, { time: 'asc' }],
              })
            : [],
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  @Post('catalog') async create(
    @Req() r: Request,
    @Param('branch') b: string,
    @Query('specialty') specialty: string,
    @Body() body: unknown,
  ) {
    return this.save(r, b, specialty, undefined, body);
  }
  @Post('catalog/:id/versions') async publish(
    @Req() r: Request,
    @Param('branch') b: string,
    @Query('specialty') specialty: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    parse(z.uuid(), id);
    return this.save(r, b, specialty, id, body);
  }
  private async save(
    r: Request,
    b: string,
    specialty: string,
    id: string | undefined,
    body: unknown,
  ) {
    const s = await this.actor(r, b, specialty, 'settings.manage'),
      v = parse(c.catalogSchema, body);
    return this.access.locked(b, async (tx) => {
      const scope = { organizationId: s.organizationId, branchId: b, specialty };
      let row;
      if (id) {
        const old = await tx.labService.findFirst({ where: { ...scope, id } });
        if (!old) throw new NotFoundException();
        if (old.version !== v.expectedVersion) throw new ConflictException('STALE_VERSION');
        if (old.code !== v.code) throw new BadRequestException('Service code is stable');
        row = await tx.labService.update({
          where: { id },
          data: { name: v.name, price: v.price, version: { increment: 1 } },
        });
      } else {
        if (v.expectedVersion !== undefined) throw new BadRequestException();
        row = await tx.labService.create({
          data: { ...scope, code: v.code, name: v.name, price: v.price },
        });
      }
      const count = await tx.labServiceVersion.count({ where: { serviceId: row.id } });
      const version = await tx.labServiceVersion.create({
        data: {
          ...scope,
          serviceId: row.id,
          number: count + 1,
          name: v.name,
          price: v.price,
          definition: v.definition as Prisma.InputJsonValue,
          createdBy: s.user.id,
        },
      });
      await audit(tx, s.organizationId, s.user.id, 'lab.catalog.published', version.id, {
        branchId: b,
      });
      return { id: row.id, versionId: version.id, number: version.number };
    });
  }
  @Patch('catalog/:id') async active(
    @Req() r: Request,
    @Param('branch') b: string,
    @Query('specialty') specialty: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const s = await this.actor(r, b, specialty, 'settings.manage'),
      v = parse(c.catalogActive, body);
    parse(z.uuid(), id);
    return this.access.locked(b, async (tx) => {
      const row = await tx.labService.findFirst({
        where: { id, organizationId: s.organizationId, branchId: b, specialty },
      });
      if (!row) throw new NotFoundException();
      if (row.version !== v.version) throw new ConflictException('STALE_VERSION');
      const updated = await tx.labService.update({
        where: { id },
        data: { active: v.active, version: { increment: 1 } },
      });
      await audit(tx, s.organizationId, s.user.id, 'lab.catalog.access.changed', id, {
        branchId: b,
      });
      return updated;
    });
  }
  @Patch('schedule') async schedule(
    @Req() r: Request,
    @Param('branch') b: string,
    @Query('specialty') specialty: string,
    @Body() body: unknown,
  ) {
    const s = await this.actor(r, b, specialty, 'settings.manage'),
      v = parse(c.labScheduleSchema, body);
    return this.access.locked(b, async (tx) => {
      const where = { branchId_specialty: { branchId: b, specialty } },
        old = await tx.labWorkProfile.findUnique({ where });
      if ((old?.version || 0) !== v.version) throw new ConflictException('STALE_VERSION');
      if (v.schedule) {
        const booked = await tx.labAppointment.findMany({
            where: {
              branchId: b,
              specialty,
              status: { not: 'cancelled' },
              day: { gte: baghdadDay() },
            },
          }),
          counts = new Map<string, number>();
        for (const a of booked) {
          const key = a.day + ' ' + a.time,
            n = (counts.get(key) || 0) + 1;
          counts.set(key, n);
          if (!scheduleSlots(v.schedule, a.day).includes(a.time) || n > v.schedule.capacity)
            throw new ConflictException(
              'الدوام الجديد يتعارض مع حجز قائم؛ ألغِه أو أعد حجزه أولاً.',
            );
        }
      }
      const schedule = v.schedule || Prisma.DbNull;
      const row = await tx.labWorkProfile.upsert({
        where,
        create: { organizationId: s.organizationId, branchId: b, specialty, schedule, version: 1 },
        update: { schedule, version: { increment: 1 } },
      });
      await audit(tx, s.organizationId, s.user.id, 'lab.schedule.updated', row.id, { branchId: b });
      return row;
    });
  }
  @Post('appointments') async book(
    @Req() r: Request,
    @Param('branch') b: string,
    @Query('specialty') specialty: string,
    @Body() body: unknown,
  ) {
    const s = await this.actor(r, b, specialty, 'lab.requests'),
      v = parse(c.bookingSchema, body),
      hash = digest(JSON.stringify(v));
    return this.access.locked(b, async (tx) => {
      const scope = { organizationId: s.organizationId, branchId: b, specialty },
        prior = await tx.labAppointment.findUnique({
          where: { branchId_requestKey: { branchId: b, requestKey: v.requestKey } },
        });
      if (prior) {
        if (prior.specialty !== specialty || prior.requestHash !== hash)
          throw new ConflictException();
        return prior;
      }
      const profile = await tx.labWorkProfile.findUnique({
        where: { branchId_specialty: { branchId: b, specialty } },
      });
      if (!profile?.schedule) throw new ConflictException('اضبط دوام الاختصاص قبل الحجز.');
      const schedule = parse(c.labScheduleSchema.shape.schedule, profile.schedule)!;
      if (
        v.day > addDays(baghdadDay(), 366) ||
        slotIsPast(v.day, v.time) ||
        !scheduleSlots(schedule, v.day).includes(v.time)
      )
        throw new BadRequestException('الموعد خارج الدوام أو في الماضي.');
      const version = await tx.labServiceVersion.findFirst({
        where: { ...scope, id: v.serviceVersionId },
      });
      if (
        !version ||
        !(await tx.labService.findFirst({
          where: { ...scope, id: version.serviceId, active: true },
        }))
      )
        throw new NotFoundException();
      if (
        (await tx.labAppointment.count({
          where: { ...scope, day: v.day, time: v.time, status: { not: 'cancelled' } },
        })) >= schedule.capacity
      )
        throw new ConflictException('اكتملت سعة الموعد.');
      const row = await tx.labAppointment.create({
        data: { ...scope, ...v, createdBy: s.user.id, requestHash: hash },
      });
      await audit(tx, s.organizationId, s.user.id, 'lab.appointment.booked', row.id, {
        branchId: b,
      });
      return row;
    });
  }
  @Patch('appointments/:id') async bookingState(
    @Req() r: Request,
    @Param('branch') b: string,
    @Query('specialty') specialty: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const s = await this.actor(r, b, specialty, 'lab.requests'),
      v = parse(c.bookingState, body);
    parse(z.uuid(), id);
    return this.access.locked(b, async (tx) => {
      const row = await tx.labAppointment.findFirst({
        where: { id, organizationId: s.organizationId, branchId: b, specialty },
      });
      if (!row) throw new NotFoundException();
      if (row.version !== v.version) throw new ConflictException('STALE_VERSION');
      if (row.status !== 'booked' || row.requestId)
        throw new ConflictException('الحجز مرتبط بطلب أو أغلق سابقاً.');
      const saved = await tx.labAppointment.update({
        where: { id },
        data: { status: v.status, version: { increment: 1 } },
      });
      await audit(tx, s.organizationId, s.user.id, 'lab.appointment.' + v.status, id, {
        branchId: b,
      });
      return saved;
    });
  }
}
