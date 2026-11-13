import {
  financialSummary,
  receiptFilter,
  visibleVisits,
  clinicalActivity,
  readReport,
} from './clinic-reporting-core';
import { reportQuery } from '../../../packages/contracts/src/clinic-reports';
import { freezePrescription } from './clinical-documents-core';
import { mentalAccess, mentalFilter } from './medical-privacy';
import {
  attachMedicalForm,
  syncMedicalForm,
  validateMedicalCompletion,
} from './medical-forms-core';
import { createHash } from 'node:crypto';
import { syncComplexPatient, syncComplexQueue } from './complex-sync';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { z } from 'zod';
import { ClinicService, parse, audit } from './service';
import { tenantAccess } from './system-access';
import { authenticate } from './security';
import * as c from '../../../packages/contracts/src/clinic';
import { baghdadDay, addDays, dayStart, isOpenDay } from '../../../packages/config/src/clinic-time';
import { ar, type TranslationKey } from '../../../packages/localization/src';

const contact = {
  id: true,
  fileNumber: true,
  name: true,
  phone: true,
  birthDate: true,
  ageValue: true,
  ageUnit: true,
  ageRecordedOn: true,
  maritalStatus: true,
  occupation: true,
  registrationNotes: true,
  sex: true,
  address: true,
  createdAt: true,
} as const;
const defaults = {
  doctorName: '',
  specialty: '',
  address: '',
  phone: '',
  logo: '',
  workdays: [0, 1, 2, 3, 4, 6],
  opensAt: '16:00',
  closesAt: '21:00',
  holidays: [] as string[],
  capacity: 40,
  latePriority: 'number',
  defaultFee: 0,
  services: [] as { name: string; price: number }[],
  printFooter: '',
  version: 0,
};
type Tx = Prisma.TransactionClient;
@Injectable()
export class ClinicalService {
  constructor(@Inject(ClinicService) private readonly foundation: ClinicService) {}
  get db() {
    return this.foundation.db;
  }
  async scope(
    req: Request,
    organizationId: string,
    branchId: string,
    permission: string | readonly string[],
  ) {
    parse(z.uuid(), organizationId);
    parse(z.uuid(), branchId);
    const user = await authenticate(this.db, req);
    const tenant = await tenantAccess(this.db, organizationId);
    if (!['ClinicOS', 'ClinicOS+'].includes(tenant.system)) throw new ForbiddenException();
    const member = await this.db.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.id } },
      include: { role: true, branches: true },
    });
    if (
      !member?.active ||
      !(typeof permission === 'string'
        ? member.role.permissions.includes(permission)
        : permission.some((p) => member.role.permissions.includes(p))) ||
      (!member.organizationWide && !member.branches.some((b) => b.branchId === branchId))
    )
      throw new ForbiddenException();
    const branch = await this.db.branch.findFirst({
      where: { id: branchId, organizationId, clinicActive: true },
      select: { id: true, name: true, organization: { select: { name: true } } },
    });
    if (!branch) throw new NotFoundException();
    return { user, member, branch, organizationId, branchId, system: tenant.system };
  }
  private async locked<T>(branchId: string, operation: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        const location = await tx.branch.findUnique({
          where: { id: branchId },
          include: { organization: true },
        });
        if (location?.organization.system === 'ClinicOS+')
          await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${location.organizationId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT "id" FROM "Branch" WHERE "id"=${branchId}::uuid FOR UPDATE`;
        return operation(tx);
      },
      { maxWait: 10000, timeout: 15000 },
    );
  }
  private async config(branchId: string, tx: Tx = this.db) {
    const saved = await tx.clinicProfile.findUnique({ where: { branchId } });
    if (saved) return saved;
    const branch = await tx.branch.findUniqueOrThrow({
      where: { id: branchId },
      select: {
        organization: { select: { specialty: true, ownerAccount: { select: { name: true } } } },
      },
    });
    const specialty = branch.organization.specialty || '';
    return {
      ...defaults,
      branchId,
      doctorName: branch.organization.ownerAccount?.name || '',
      specialty: [
        'generalMedicine',
        'internalMedicine',
        'pediatrics',
        'dentistry',
        'cardiology',
        'dermatology',
        'gynecology',
        'ophthalmology',
        'orthopedics',
        'ent',
      ].includes(specialty)
        ? ar[specialty as TranslationKey]
        : specialty,
    };
  }
  private async patientIn(tx: Tx, branchId: string, id: string) {
    parse(z.uuid(), id);
    const patient = await tx.patient.findFirst({ where: { branchId, id } });
    if (!patient) throw new NotFoundException();
    return patient;
  }
  private async visitIn(tx: Tx, branchId: string, id: string) {
    parse(z.uuid(), id);
    const visit = await tx.visit.findFirst({
      where: { branchId, id },
      include: {
        patient: { select: contact },
        materials: { include: { item: { select: { name: true } } } },
        corrections: { orderBy: { createdAt: 'asc' } },
        medicalForm: { select: { id: true, template: { select: { builtInKey: true } } } },
        payments: true,
        queue: true,
      },
    });
    if (!visit) throw new NotFoundException();
    return visit;
  }
  async profile(req: Request, org: string, branch: string, body?: unknown) {
    const actor = await this.scope(req, org, branch, 'settings.manage');
    if (body === undefined)
      return {
        ...(await this.config(branch)),
        clinicName: actor.branch.organization.name,
        branchName: actor.branch.name,
      };
    const data = parse(c.clinicSettingsSchema, body);
    return this.locked(branch, async (tx) => {
      const current = await this.config(branch, tx);
      if (current.version !== data.version) throw new ConflictException('Settings changed; reload');
      const row = await tx.clinicProfile.upsert({
        where: { branchId: branch },
        create: { ...data, organizationId: org, branchId: branch, version: 1 },
        update: { ...data, version: { increment: 1 } },
      });
      await audit(tx, org, actor.user.id, 'clinic.settings.updated', branch);
      return row;
    });
  }
  async patients(req: Request, org: string, branch: string, query: unknown) {
    await this.scope(req, org, branch, 'patients.manage');
    const q = parse(c.searchSchema, query);
    const where: Prisma.PatientWhereInput = {
      branchId: branch,
      AND: [
        {
          OR: [
            { name: { contains: q.q, mode: 'insensitive' } },
            { phone: { contains: q.q } },
            ...(/^\d+$/.test(q.q) && Number(q.q) <= 2147483647
              ? [{ fileNumber: Number(q.q) }]
              : []),
          ],
        },
      ],
      ...(q.day ? { visits: { some: { completedDay: q.day, completedAt: { not: null } } } } : {}),
    };
    const rows = await this.db.patient.findMany({
      where,
      select: {
        ...contact,
        _count: { select: { visits: { where: { completedAt: { not: null } } } } },
      },
      orderBy: { fileNumber: 'desc' },
      skip: (q.page - 1) * 50,
      take: 50,
    });
    return rows.map(({ _count, ...p }) => ({ ...p, totalVisits: _count.visits }));
  }
  private ageData(data: { ageValue?: number | null; ageUnit?: string | null }) {
    if (data.ageValue === undefined && data.ageUnit === undefined) return {};
    if (
      data.ageValue === undefined ||
      data.ageUnit === undefined ||
      (data.ageValue == null) !== (data.ageUnit == null) ||
      (data.ageValue != null && data.ageValue > (data.ageUnit === 'years' ? 125 : 1500))
    )
      throw new BadRequestException('Invalid recorded age');
    return { ageRecordedOn: data.ageValue == null ? null : baghdadDay() };
  }
  async patientSearch(req: Request, org: string, branch: string, query: unknown) {
    await this.scope(req, org, branch, 'queue.manage');
    const q = parse(c.searchSchema, query);
    return this.db.patient.findMany({
      where: {
        branchId: branch,
        OR: [
          { name: { contains: q.q, mode: 'insensitive' } },
          { phone: { contains: q.q } },
          ...(/^\d+$/.test(q.q) && Number(q.q) <= 2147483647 ? [{ fileNumber: Number(q.q) }] : []),
        ],
      },
      select: { id: true, name: true, phone: true, fileNumber: true },
      orderBy: { fileNumber: 'desc' },
      take: 50,
    });
  }
  async savePatient(req: Request, org: string, branch: string, body: unknown, id?: string) {
    const actor = await this.scope(req, org, branch, 'patients.manage');
    const parsed = parse(c.patientSchema, body);
    const data = { ...parsed, ...this.ageData(parsed) };
    if (data.birthDate && data.birthDate > baghdadDay())
      throw new BadRequestException('Birth date is in the future');
    return this.locked(branch, async (tx) => {
      const previous = id ? await this.patientIn(tx, branch, id) : null;
      if (previous && previous.ageValue === data.ageValue && previous.ageUnit === data.ageUnit)
        data.ageRecordedOn = previous.ageRecordedOn;
      const max = id
        ? 0
        : (await tx.patient.aggregate({ where: { branchId: branch }, _max: { fileNumber: true } }))
            ._max.fileNumber || 0;
      const row = id
        ? await tx.patient.update({ where: { id }, data, select: contact })
        : await tx.patient.create({
            data: { ...data, organizationId: org, branchId: branch, fileNumber: max + 1 },
            select: contact,
          });
      await syncComplexPatient(tx, org, branch, row);
      await audit(
        tx,
        org,
        actor.user.id,
        id ? 'patient.contact.updated' : 'patient.created',
        row.id,
      );
      const possibleDuplicates = await tx.patient.findMany({
        where: {
          branchId: branch,
          id: { not: row.id },
          OR: [
            { name: { equals: data.name, mode: 'insensitive' } },
            ...(data.phone ? [{ phone: data.phone }] : []),
          ],
        },
        select: contact,
        take: 10,
      });
      return { ...row, possibleDuplicates };
    });
  }
  async patient(req: Request, org: string, branch: string, id: string) {
    const actor = await this.scope(req, org, branch, 'patients.manage');
    await this.patientIn(this.db, branch, id);
    const patient = await this.db.patient.findUniqueOrThrow({ where: { id }, select: contact });
    const bookings = await this.db.queueEntry.findMany({
      where: { branchId: branch, patientId: id },
      select: { id: true, day: true, number: true, status: true },
      orderBy: [{ day: 'desc' }, { number: 'desc' }],
      take: 100,
    });
    if (!actor.member.role.permissions.includes('clinical.manage')) return { ...patient, bookings };
    const medical = await this.db.patient.findUniqueOrThrow({
      where: { id },
      select: {
        allergyStatus: true,
        allergies: true,
        chronicConditions: true,
        currentMedications: true,
      },
    });
    const visits = await this.db.visit.findMany({
      where: { branchId: branch, patientId: id, ...mentalFilter(actor.member.role.permissions) },
      select: {
        id: true,
        createdAt: true,
        completedAt: true,
        completedDay: true,
        reason: true,
        diagnosis: true,
        prescription: true,
        version: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const attachments = await this.db.clinicalAttachment.findMany({
      where: { branchId: branch, patientId: id },
      select: { id: true, filename: true, mime: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { ...patient, ...medical, bookings, visits, attachments };
  }
  async health(req: Request, org: string, branch: string, id: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'clinical.manage');
    const data = parse(c.healthSchema, body);
    await this.patientIn(this.db, branch, id);
    return this.locked(branch, async (tx) => {
      await tx.patient.update({ where: { id }, data });
      await audit(tx, org, actor.user.id, 'patient.health.updated', id);
      return { ok: true };
    });
  }
  private async book(
    tx: Tx,
    org: string,
    branch: string,
    data: z.infer<typeof c.bookingSchema>,
    actorId: string,
  ) {
    await this.patientIn(tx, branch, data.patientId);
    const today = baghdadDay();
    if (data.day < today || data.day > addDays(today, 365) || (data.walkIn && data.day !== today))
      throw new BadRequestException('Invalid booking day');
    const activeBooking = await tx.queueEntry.findFirst({
      where: {
        branchId: branch,
        patientId: data.patientId,
        day: data.day,
        status: { in: ['booked', 'arrived', 'in_progress'] },
      },
    });
    if (activeBooking && !data.followUpId) return activeBooking;
    let followUp = null;
    if (data.followUpId) {
      followUp = await tx.followUp.findFirst({
        where: { id: data.followUpId, branchId: branch, patientId: data.patientId },
      });
      if (!followUp) throw new NotFoundException();
      if (followUp.bookedQueueId) {
        const existing = await tx.queueEntry.findUniqueOrThrow({
          where: { id: followUp.bookedQueueId },
        });
        if (existing.day !== data.day) throw new ConflictException();
        return existing;
      }
      if (activeBooking) {
        await tx.followUp.update({
          where: { id: followUp.id },
          data: { bookedQueueId: activeBooking.id },
        });
        return activeBooking;
      }
    }
    const profile = await this.config(branch, tx);
    if (data.walkIn && data.appointmentTime)
      throw new BadRequestException('Walk-in cannot have an appointment time');
    if (
      data.appointmentTime &&
      (data.appointmentTime < profile.opensAt || data.appointmentTime >= profile.closesAt)
    )
      throw new BadRequestException('Appointment time is outside clinic hours');
    if (!isOpenDay(data.day, profile.workdays, profile.holidays))
      throw new ConflictException('Clinic is closed');
    const active = await tx.queueEntry.count({
      where: { branchId: branch, day: data.day, status: { notIn: ['cancelled', 'no_show'] } },
    });
    if (active >= profile.capacity) throw new ConflictException('Daily capacity reached');
    const max =
      (
        await tx.queueEntry.aggregate({
          where: { branchId: branch, day: data.day },
          _max: { number: true },
        })
      )._max.number || 0;
    const row = await tx.queueEntry.create({
      data: {
        organizationId: org,
        branchId: branch,
        patientId: data.patientId,
        day: data.day,
        number: max + 1,
        appointmentTime: data.appointmentTime,
        visitType: data.visitType,
        bookingNote: data.bookingNote,
        status: data.walkIn ? 'arrived' : 'booked',
        arrivedAt: data.walkIn ? new Date() : null,
      },
    });
    if (followUp)
      await tx.followUp.update({ where: { id: followUp.id }, data: { bookedQueueId: row.id } });
    await syncComplexQueue(tx, org, branch, row);
    await audit(tx, org, actorId, 'queue.booked', row.id);
    return row;
  }
  async booking(req: Request, org: string, branch: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'queue.manage');
    const data = parse(c.bookingSchema, body);
    return this.locked(branch, (tx) => this.book(tx, org, branch, data, actor.user.id));
  }
  async receptionBooking(req: Request, org: string, branch: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'queue.manage');
    const data = parse(c.receptionBookingSchema, body);
    if (data.patient) await this.scope(req, org, branch, 'patients.manage');
    const requestHash = createHash('sha256').update(JSON.stringify(data)).digest('hex');
    return this.locked(branch, async (tx) => {
      const previous = await tx.clinicBookingRequest.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
      });
      if (previous) {
        if (previous.requestHash !== requestHash)
          throw new ConflictException('Request key reused for different booking');
        return tx.queueEntry.findUniqueOrThrow({
          where: { id: previous.queueId },
          include: { patient: { select: contact } },
        });
      }
      let patientId = data.patientId;
      if (data.patient) {
        const patientData = { ...data.patient, ...this.ageData(data.patient) };
        const max =
          (await tx.patient.aggregate({ where: { branchId: branch }, _max: { fileNumber: true } }))
            ._max.fileNumber || 0;
        const patient = await tx.patient.create({
          data: { ...patientData, organizationId: org, branchId: branch, fileNumber: max + 1 },
          select: contact,
        });
        await syncComplexPatient(tx, org, branch, patient);
        await audit(tx, org, actor.user.id, 'patient.created', patient.id);
        patientId = patient.id;
      }
      const row = await this.book(
        tx,
        org,
        branch,
        { ...data.booking, patientId: patientId! },
        actor.user.id,
      );
      await tx.clinicBookingRequest.create({
        data: { branchId: branch, requestKey: data.requestKey, requestHash, queueId: row.id },
      });
      return tx.queueEntry.findUniqueOrThrow({
        where: { id: row.id },
        include: { patient: { select: contact } },
      });
    });
  }
  async schedule(req: Request, org: string, branch: string, query: unknown) {
    const q = parse(c.scheduleQuerySchema, query);
    const data = await this.queue(req, org, branch, q.day);
    const needle = q.q.toLocaleLowerCase();
    const matches = data.rows.filter(
      (row) =>
        (!q.status || row.status === q.status) &&
        (!needle ||
          row.patient.name.toLocaleLowerCase().includes(needle) ||
          row.patient.phone.includes(needle) ||
          String(row.patient.fileNumber) === needle),
    );
    const total = matches.length,
      pages = Math.max(1, Math.ceil(total / 10)),
      page = Math.min(q.page, pages);
    const todayCounts = await this.db.queueEntry.groupBy({
      by: ['status'],
      where: { branchId: branch, day: baghdadDay() },
      _count: true,
    });
    const counts = Object.fromEntries(todayCounts.map((row) => [row.status, row._count]));
    const profile = await this.config(branch);
    return {
      ...data,
      rows: matches.slice((page - 1) * 10, page * 10),
      total,
      page,
      pages,
      summary: {
        bookings: todayCounts.reduce((n, r) => n + r._count, 0),
        waiting: counts.arrived || 0,
        current: counts.in_progress || 0,
        completed: counts.completed || 0,
      },
      hours: { opensAt: profile.opensAt, closesAt: profile.closesAt },
    };
  }
  async queue(req: Request, org: string, branch: string, day: unknown) {
    await this.scope(req, org, branch, 'queue.manage');
    const selected = parse(c.daySchema, day || baghdadDay());
    const rows = await this.db.queueEntry.findMany({
      where: { branchId: branch, day: selected },
      include: { patient: { select: contact }, visit: { select: { id: true, completedAt: true } } },
      orderBy: { number: 'asc' },
    });
    const profile = await this.config(branch);
    const waiting = rows.filter((r) => r.status === 'arrived');
    if (profile.latePriority === 'arrival')
      waiting.sort(
        (a, b) =>
          (a.arrivedAt?.getTime() || 0) - (b.arrivedAt?.getTime() || 0) || a.number - b.number,
      );
    return {
      day: selected,
      rows,
      current: rows.find((r) => r.status === 'in_progress') || null,
      next: waiting[0] || null,
      nextNumber: (rows.at(-1)?.number || 0) + 1,
      capacity: profile.capacity,
    };
  }
  async queueStatus(req: Request, org: string, branch: string, id: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'queue.manage');
    parse(z.uuid(), id);
    const { status } = parse(c.queueStatusSchema, body);
    return this.locked(branch, async (tx) => {
      const row = await tx.queueEntry.findFirst({ where: { branchId: branch, id } });
      if (!row) throw new NotFoundException();
      if (row.status === status) return row;
      if (
        !['booked', 'arrived'].includes(row.status) ||
        (status === 'arrived' && row.day !== baghdadDay()) ||
        (status === 'no_show' && (row.day > baghdadDay() || row.status !== 'booked'))
      )
        throw new ConflictException('Invalid queue transition');
      const updated = await tx.queueEntry.update({
        where: { id },
        data: { status, ...(status === 'arrived' ? { arrivedAt: new Date() } : {}) },
      });
      await audit(tx, org, actor.user.id, `queue.${status}`, id);
      return updated;
    });
  }
  async followUps(req: Request, org: string, branch: string) {
    await this.scope(req, org, branch, 'queue.manage');
    return this.db.followUp.findMany({
      where: { branchId: branch, bookedQueueId: null },
      select: {
        id: true,
        patientId: true,
        period: true,
        requestedDay: true,
        createdAt: true,
        patient: { select: contact },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
  }
  async start(
    req: Request,
    org: string,
    branch: string,
    queueId: string | undefined,
    body: unknown,
  ) {
    const actor = await this.scope(req, org, branch, 'clinical.manage');
    const input = parse(c.startSchema, body);
    if (input.formAssignmentId && actor.user.platformAdmin) throw new ForbiddenException();
    if (queueId) parse(z.uuid(), queueId);
    return this.locked(branch, async (tx) => {
      const current = await tx.queueEntry.findFirst({
        where: { branchId: branch, status: 'in_progress' },
        include: { visit: true },
      });
      if (current) {
        if (queueId === current.id && current.visit) return current.visit;
        throw new ConflictException('Complete the current visit first');
      }
      const profile = await this.config(branch, tx);
      const row = queueId
        ? await tx.queueEntry.findFirst({ where: { id: queueId, branchId: branch } })
        : await tx.queueEntry.findFirst({
            where: { branchId: branch, day: baghdadDay(), status: 'arrived' },
            orderBy:
              profile.latePriority === 'arrival'
                ? [{ arrivedAt: 'asc' }, { number: 'asc' }]
                : { number: 'asc' },
          });
      if (!row) throw new NotFoundException();
      if (row.status !== 'arrived' || row.day !== baghdadDay())
        throw new ConflictException('Patient has not arrived today');
      const services = profile.services as { name: string; price: number }[];
      const service = input.serviceName ? services.find((s) => s.name === input.serviceName) : null;
      if (input.serviceName && !service) throw new BadRequestException('Unknown service');
      const visit = await tx.visit.create({
        data: {
          organizationId: org,
          branchId: branch,
          patientId: row.patientId,
          queueId: row.id,
          doctorId: actor.user.id,
          doctorName: actor.user.name,
          fee: service?.price ?? profile.defaultFee,
          serviceName: service?.name || 'الكشف',
        },
      });
      await tx.queueEntry.update({
        where: { id: row.id },
        data: { status: 'in_progress', startedAt: new Date() },
      });
      await attachMedicalForm(
        tx,
        visit,
        input.formAssignmentId,
        actor.user.id,
        actor.member.role.permissions,
      );
      await audit(tx, org, actor.user.id, 'visit.started', visit.id);
      return {
        ...visit,
        mentalHealth: (
          await tx.visit.findUniqueOrThrow({
            where: { id: visit.id },
            select: { mentalHealth: true },
          })
        ).mentalHealth,
      };
    });
  }
  async visits(req: Request, org: string, branch: string, query: unknown) {
    const actor = await this.scope(req, org, branch, 'clinical.manage');
    const q = parse(c.searchSchema, query);
    return this.db.visit.findMany({
      where: {
        branchId: branch,
        ...mentalFilter(actor.member.role.permissions),
        ...(q.status === 'draft'
          ? { completedAt: null }
          : q.status === 'completed'
            ? { completedAt: { not: null } }
            : {}),
        ...(q.day
          ? { OR: [{ completedDay: q.day }, { completedAt: null, queue: { day: q.day } }] }
          : {}),
        patient: {
          OR: [
            { name: { contains: q.q, mode: 'insensitive' } },
            ...(/^\d+$/.test(q.q) && Number(q.q) <= 2147483647
              ? [{ fileNumber: Number(q.q) }]
              : []),
          ],
        },
      },
      select: {
        id: true,
        patient: { select: contact },
        createdAt: true,
        completedAt: true,
        completedDay: true,
        reason: true,
        diagnosis: true,
        version: true,
        queue: { select: { day: true, number: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * 50,
      take: 50,
    });
  }
  async visit(req: Request, org: string, branch: string, id: string) {
    const actor = await this.scope(req, org, branch, 'clinical.manage');
    const visit = await this.visitIn(this.db, branch, id);
    mentalAccess(visit.mentalHealth, actor.member.role.permissions);
    const health = await this.db.patient.findUniqueOrThrow({
      where: { id: visit.patientId },
      select: {
        allergyStatus: true,
        allergies: true,
        chronicConditions: true,
        currentMedications: true,
      },
    });
    const previous = await this.db.visit.findFirst({
      where: {
        branchId: branch,
        patientId: visit.patientId,
        ...mentalFilter(actor.member.role.permissions),
        id: { not: id },
        completedAt: { not: null },
      },
      select: { id: true, completedAt: true, diagnosis: true, plan: true },
      orderBy: { completedAt: 'desc' },
    });
    const { fee, discount, payments, materials, ...rest } = visit;
    return {
      ...rest,
      materials: materials.map(({ unitCost, ...m }) =>
        actor.member.role.permissions.includes('finance.manage') ? { ...m, unitCost } : m,
      ),
      health,
      previous,
      ...(actor.member.role.permissions.includes('finance.manage')
        ? { fee, discount, payments }
        : {}),
      clinic: {
        ...(await this.config(branch)),
        name: actor.branch.organization.name,
        branchName: actor.branch.name,
      },
    };
  }
  async draft(req: Request, org: string, branch: string, id: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'clinical.manage');
    const { version, materials, ...data } = parse(c.draftSchema, body);
    return this.locked(branch, async (tx) => {
      const visit = await this.visitIn(tx, branch, id);
      mentalAccess(visit.mentalHealth, actor.member.role.permissions, true);
      if (visit.completedAt || visit.version !== version)
        throw new ConflictException('Draft changed; reload');
      if (data.followUpDay && data.followUpDay < baghdadDay())
        throw new BadRequestException('Follow-up date is in the past');
      if (
        materials.length !==
        (await tx.inventoryItem.count({
          where: { branchId: branch, id: { in: materials.map((m) => m.itemId) } },
        }))
      )
        throw new NotFoundException();
      await tx.visitMaterial.deleteMany({ where: { visitId: id } });
      if (materials.length)
        await tx.visitMaterial.createMany({
          data: materials.map((m) => ({ ...m, branchId: branch, visitId: id })),
        });
      const row = await tx.visit.update({
        where: { id },
        data: { ...data, version: { increment: 1 } },
        select: { id: true, version: true, updatedAt: true },
      });
      await syncMedicalForm(
        tx,
        await tx.visit.findUniqueOrThrow({ where: { id } }),
        actor.user.id,
        actor.member.role.permissions,
      );
      await audit(tx, org, actor.user.id, 'visit.draft.saved', id);
      return row;
    });
  }
  async complete(req: Request, org: string, branch: string, id: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'clinical.manage');
    const input = parse(c.completeSchema, body);
    return this.locked(branch, async (tx) => {
      const visit = await this.visitIn(tx, branch, id);
      mentalAccess(visit.mentalHealth, actor.member.role.permissions, true);
      if (visit.completedAt) return { id, version: visit.version, completedAt: visit.completedAt };
      if (visit.version !== input.version) throw new ConflictException('Draft changed; reload');
      const customAnswered = await validateMedicalCompletion(
        tx,
        visit,
        actor.user.id,
        actor.member.role.permissions,
      );
      if (!customAnswered && !visit.reason && !visit.diagnosis)
        throw new BadRequestException('Visit is empty');
      const today = baghdadDay();
      for (const m of visit.materials) {
        const item = await tx.inventoryItem.findFirst({
          where: { id: m.itemId, branchId: branch },
        });
        if (!item || item.quantity < m.quantity || (item.expiresOn && item.expiresOn < today))
          throw new ConflictException('Insufficient or expired stock');
        await tx.inventoryItem.update({
          where: { id: item.id },
          data: { quantity: { decrement: m.quantity } },
        });
        await tx.visitMaterial.update({ where: { id: m.id }, data: { unitCost: item.unitCost } });
      }
      const row = await tx.visit.update({
        where: { id },
        data: { completedAt: new Date(), completedDay: today, version: { increment: 1 } },
        select: { id: true, version: true, completedAt: true },
      });
      await tx.queueEntry.update({
        where: { id: visit.queueId },
        data: { status: 'completed', completedAt: row.completedAt },
      });
      if (visit.followUpPeriod || visit.followUpDay)
        await tx.followUp.create({
          data: {
            organizationId: org,
            branchId: branch,
            patientId: visit.patientId,
            visitId: id,
            period: visit.mentalHealth ? 'متابعة' : visit.followUpPeriod || 'متابعة',
            requestedDay: visit.followUpDay,
          },
        });
      await freezePrescription(tx, id);
      await audit(tx, org, actor.user.id, 'visit.completed', id);
      return row;
    });
  }
  async correction(req: Request, org: string, branch: string, id: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'clinical.manage');
    const data = parse(c.correctionSchema, body);
    return this.locked(branch, async (tx) => {
      const visit = await this.visitIn(tx, branch, id);
      mentalAccess(visit.mentalHealth, actor.member.role.permissions, true);
      if (!visit.completedAt) throw new ConflictException('Only completed visits can be corrected');
      const row = await tx.visitCorrection.create({
        data: {
          visitId: id,
          doctorId: actor.user.id,
          doctorName: actor.user.name,
          text: data.text,
        },
      });
      await audit(tx, org, actor.user.id, 'visit.corrected', id);
      return row;
    });
  }
  async materials(req: Request, org: string, branch: string) {
    await this.scope(req, org, branch, 'clinical.manage');
    return this.db.inventoryItem.findMany({
      where: { branchId: branch },
      select: { id: true, name: true, quantity: true, expiresOn: true },
      orderBy: { name: 'asc' },
      take: 200,
    });
  }
  async services(req: Request, org: string, branch: string) {
    const actor = await this.scope(req, org, branch, 'clinical.manage');
    const profile = await this.config(branch);
    return (profile.services as { name: string; price: number }[]).map((s) => ({
      name: s.name,
      ...(actor.member.role.permissions.includes('finance.manage') ? { price: s.price } : {}),
    }));
  }
  async attachment(req: Request, org: string, branch: string, patientId: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'clinical.manage');
    await this.patientIn(this.db, branch, patientId);
    const data = parse(c.attachmentSchema, body);
    const bytes = Buffer.from(data.contentBase64, 'base64');
    const valid =
      data.mime === 'application/pdf'
        ? bytes.subarray(0, 5).toString() === '%PDF-'
        : data.mime === 'image/png'
          ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    if (!valid) throw new BadRequestException('File signature does not match its type');
    return this.locked(branch, async (tx) => {
      const row = await tx.clinicalAttachment.create({
        data: {
          ...data,
          organizationId: org,
          branchId: branch,
          patientId,
          uploadedBy: actor.user.id,
        },
        select: { id: true, filename: true, mime: true, createdAt: true },
      });
      await audit(tx, org, actor.user.id, 'attachment.created', row.id);
      return row;
    });
  }
  async download(req: Request, org: string, branch: string, id: string) {
    const actor = await this.scope(req, org, branch, 'clinical.manage');
    parse(z.uuid(), id);
    const row = await this.db.clinicalAttachment.findFirst({ where: { id, branchId: branch } });
    if (!row) throw new NotFoundException();
    await audit(this.db, org, actor.user.id, 'attachment.downloaded', id);
    return row;
  }
  async discount(req: Request, org: string, branch: string, id: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'finance.manage');
    const { amount } = parse(c.discountSchema, body);
    return this.locked(branch, async (tx) => {
      const visit = await this.visitIn(tx, branch, id);
      if (
        amount > visit.fee ||
        visit.fee - amount < visit.payments.reduce((a, p) => a + p.amount, 0)
      )
        throw new ConflictException('Discount exceeds unpaid balance');
      await tx.visit.update({ where: { id }, data: { discount: amount } });
      await audit(tx, org, actor.user.id, 'visit.discounted', id);
      return { ok: true };
    });
  }
  async pay(req: Request, org: string, branch: string, id: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'finance.manage');
    const data = parse(c.paymentSchema, body);
    if (data.receivedOn > baghdadDay()) throw new BadRequestException('Future payment date');
    return this.locked(branch, async (tx) => {
      const prior = await tx.clinicPayment.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
      });
      if (prior) {
        if (
          prior.visitId !== id ||
          prior.amount !== data.amount ||
          prior.method !== data.method ||
          prior.receivedOn !== data.receivedOn
        )
          throw new ConflictException('Retry key reused');
        return prior;
      }
      const visit = await this.visitIn(tx, branch, id);
      if (
        !visit.completedAt ||
        visit.fee - visit.discount - visit.payments.reduce((a, p) => a + p.amount, 0) < data.amount
      )
        throw new ConflictException('Payment exceeds balance or visit is incomplete');
      const row = await tx.clinicPayment.create({
        data: { ...data, visitId: id, organizationId: org, branchId: branch },
      });
      await audit(tx, org, actor.user.id, 'payment.received', row.id);
      return row;
    });
  }
  async expense(req: Request, org: string, branch: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'finance.manage');
    const data = parse(c.expenseSchema, body);
    return this.locked(branch, async (tx) => {
      const prior = await tx.clinicExpense.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
      });
      if (prior) {
        if (
          prior.description !== data.description ||
          prior.category !== data.category ||
          prior.amount !== data.amount ||
          prior.dueOn !== data.dueOn ||
          prior.employeeId !== (data.employeeId || null) ||
          prior.month !== (data.month || null)
        )
          throw new ConflictException('Retry key reused');
        return prior;
      }
      if (data.category === 'salary') {
        const member = await tx.membership.findFirst({
          where: {
            organizationId: org,
            userId: data.employeeId,
            active: true,
            OR: [{ organizationWide: true }, { branches: { some: { branchId: branch } } }],
          },
        });
        if (!member) throw new BadRequestException('Employee is outside this clinic');
      }
      const row = await tx.clinicExpense.create({
        data: {
          ...data,
          organizationId: org,
          branchId: branch,
          salaryKey: data.category === 'salary' ? `${data.employeeId}:${data.month}` : null,
        },
      });
      await audit(tx, org, actor.user.id, 'expense.created', row.id);
      return row;
    });
  }
  async payExpense(req: Request, org: string, branch: string, id: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'finance.manage');
    parse(z.uuid(), id);
    const data = parse(c.expensePaymentSchema, body);
    if (data.paidOn > baghdadDay()) throw new BadRequestException('Future payment date');
    return this.locked(branch, async (tx) => {
      const prior = await tx.expensePayment.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
      });
      if (prior) {
        if (
          prior.expenseId !== id ||
          prior.amount !== data.amount ||
          prior.paidOn !== data.paidOn ||
          (prior.method ?? null) !== (data.method ?? null)
        )
          throw new ConflictException('Retry key reused');
        return prior;
      }
      const expense = await tx.clinicExpense.findFirst({
        where: { branchId: branch, id },
        include: { payments: true },
      });
      if (!expense) throw new NotFoundException();
      if (data.amount > expense.amount - expense.payments.reduce((a, p) => a + p.amount, 0))
        throw new ConflictException('Payment exceeds expense balance');
      const row = await tx.expensePayment.create({
        data: { ...data, organizationId: org, branchId: branch, expenseId: id },
      });
      await audit(tx, org, actor.user.id, 'expense.paid', row.id);
      return row;
    });
  }
  async purchase(req: Request, org: string, branch: string, body: unknown) {
    const actor = await this.scope(req, org, branch, 'finance.manage');
    const data = parse(c.stockSchema, body);
    if (data.expiresOn && data.expiresOn < baghdadDay())
      throw new BadRequestException('Stock is already expired');
    return this.locked(branch, async (tx) => {
      const prior = await tx.clinicExpense.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
      });
      if (prior) throw new ConflictException('Purchase already recorded');
      const item = await tx.inventoryItem.create({
        data: {
          organizationId: org,
          branchId: branch,
          name: data.name,
          quantity: data.quantity,
          unitCost: data.unitCost,
          lowThreshold: data.lowThreshold,
          expiresOn: data.expiresOn,
        },
      });
      const expense = await tx.clinicExpense.create({
        data: {
          organizationId: org,
          branchId: branch,
          description: `شراء: ${data.name}`,
          category: 'supplies',
          amount: data.quantity * data.unitCost,
          dueOn: baghdadDay(),
          requestKey: data.requestKey,
        },
      });
      if (data.paid)
        await tx.expensePayment.create({
          data: {
            organizationId: org,
            branchId: branch,
            expenseId: expense.id,
            amount: data.paid,
            paidOn: baghdadDay(),
            requestKey: data.requestKey,
          },
        });
      await audit(tx, org, actor.user.id, 'inventory.purchased', item.id);
      return item;
    });
  }
  async finance(req: Request, org: string, branch: string, query: unknown) {
    const actor = await this.scope(req, org, branch, 'finance.manage');
    const q = parse(
      z
        .object({
          method: z.enum(['all', 'cash', 'card', 'transfer', 'unrecorded']).default('all'),
          from: c.daySchema,
          to: c.daySchema,
          page: z.coerce.number().int().min(1).max(10000).default(1),
          ledger: z.enum(['revenue', 'expenses', 'payroll', 'inventory']).default('revenue'),
        })
        .refine((v) => v.from <= v.to),
      query,
    );
    const financialScope = {
      org,
      branch,
      permissions:
        actor.system === 'ClinicOS'
          ? actor.member.role.permissions
          : ['clinical.manage', 'clinical.mental.read'],
    };
    return this.db.$transaction(
      async (tx) => {
        const [payments, expenses, visits, inventory, staff] = await Promise.all([
          tx.clinicPayment.findMany({
            where: receiptFilter(financialScope, q),
            include: { visit: { select: { id: true, patient: { select: contact } } } },
            orderBy: [{ receivedOn: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
            skip: (q.page - 1) * 50,
            take: 50,
          }),
          tx.clinicExpense.findMany({
            where: { branchId: branch, ...(q.ledger === 'payroll' ? { category: 'salary' } : {}) },
            include: { payments: { orderBy: { paidOn: 'desc' } } },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: (q.page - 1) * 50,
            take: 50,
          }),
          tx.visit.findMany({
            where: { ...visibleVisits(financialScope), completedAt: { not: null } },
            select: {
              id: true,
              fee: true,
              discount: true,
              patient: { select: contact },
              completedDay: true,
              materials: { select: { quantity: true, unitCost: true } },
              payments: { select: { amount: true } },
            },
            orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
            skip: (q.page - 1) * 50,
            take: 50,
          }),
          tx.inventoryItem.findMany({
            where: { branchId: branch },
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
            skip: (q.page - 1) * 50,
            take: 50,
          }),
          tx.membership.findMany({
            where: {
              organizationId: org,
              active: true,
              OR: [{ organizationWide: true }, { branches: { some: { branchId: branch } } }],
            },
            select: { user: { select: { id: true, name: true } } },
            take: 200,
          }),
        ]);
        const summary = await financialSummary(tx, financialScope, q);
        return {
          ...summary,
          filters: { from: q.from, to: q.to, method: q.method },
          payments,
          expenses,
          visits,
          inventory,
          staff: staff.map((m) => m.user),
          clinic: { ...(await this.config(branch, tx)), name: actor.branch.organization.name },
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30000 },
    );
  }
  async overview(req: Request, org: string, branch: string, period: unknown) {
    const actor = await this.scope(req, org, branch, 'clinical.manage');
    if (actor.system === 'ClinicOS') return this.clinicOverview(req, org, branch, period, actor);
    if (period && typeof period === 'object') period = (period as { days?: unknown }).days;
    const days = parse(
      z.coerce.number().pipe(z.union([z.literal(1), z.literal(7), z.literal(30)])),
      period || 7,
    );
    const today = baghdadDay(),
      from = addDays(today, 1 - days),
      previousFrom = addDays(from, -days),
      month = today.slice(0, 7) + '-01';
    const [queue, completed, newPatients, allPatients, drafts, followUps, trend, previous, unique] =
      await Promise.all([
        this.queue(req, org, branch, today),
        this.db.visit.count({ where: { branchId: branch, completedDay: today } }),
        this.db.patient.count({
          where: {
            branchId: branch,
            createdAt: { gte: dayStart(today), lt: dayStart(addDays(today, 1)) },
          },
        }),
        this.db.patient.count({ where: { branchId: branch } }),
        this.db.visit.count({ where: { branchId: branch, completedAt: null } }),
        this.db.followUp.count({
          where: {
            branchId: branch,
            bookedQueueId: null,
            OR: [{ requestedDay: { lte: today } }, { requestedDay: null }],
          },
        }),
        this.db.visit.groupBy({
          by: ['completedDay'],
          where: { branchId: branch, completedDay: { gte: from, lte: today } },
          _count: true,
        }),
        this.db.visit.count({
          where: { branchId: branch, completedDay: { gte: previousFrom, lt: from } },
        }),
        this.db.visit.groupBy({
          by: ['patientId'],
          where: { branchId: branch, completedDay: { gte: from, lte: today } },
        }),
      ]);
    const profile = await this.config(branch);
    let nextAvailable: string | null = null;
    const counts = await this.db.queueEntry.groupBy({
      by: ['day'],
      where: {
        branchId: branch,
        day: { gte: today, lte: addDays(today, 365) },
        status: { notIn: ['cancelled', 'no_show'] },
      },
      _count: true,
    });
    for (let i = 0; i <= 365; i++) {
      const day = addDays(today, i);
      if (
        isOpenDay(day, profile.workdays, profile.holidays) &&
        (counts.find((c) => c.day === day)?._count || 0) < profile.capacity
      ) {
        nextAvailable = day;
        break;
      }
    }
    const financeAllowed = actor.member.role.permissions.includes('finance.manage');
    const totals = financeAllowed
      ? await this.db.clinicPayment.groupBy({
          by: ['receivedOn'],
          where: { branchId: branch, receivedOn: { gte: month < from ? month : from, lte: today } },
          _sum: { amount: true },
        })
      : [];
    return {
      today,
      bookings: queue.rows.length,
      waiting: queue.rows.filter((q) => q.status === 'arrived').length,
      completed,
      newPatients,
      allPatients,
      drafts,
      followUps,
      cancelled: queue.rows.filter((q) => q.status === 'cancelled').length,
      noShow: queue.rows.filter((q) => q.status === 'no_show').length,
      longestWaitMinutes: Math.max(
        0,
        ...queue.rows
          .filter((q) => q.status === 'arrived')
          .map((q) => Math.floor((Date.now() - (q.arrivedAt?.getTime() || Date.now())) / 60000)),
      ),
      queue: queue.rows.filter((q) => q.status === 'arrived').slice(0, 8),
      nextAvailable,
      previous,
      uniquePatients: unique.length,
      performance: Array.from({ length: days }, (_, i) => {
        const day = addDays(from, i);
        return {
          day,
          visits: trend.find((t) => t.completedDay === day)?._count || 0,
          received: financeAllowed
            ? totals.find((t) => t.receivedOn === day)?._sum.amount || 0
            : null,
        };
      }),
      receivedToday: financeAllowed
        ? totals.find((t) => t.receivedOn === today)?._sum.amount || 0
        : null,
      receivedMonth: financeAllowed
        ? totals.filter((t) => t.receivedOn >= month).reduce((n, t) => n + (t._sum.amount || 0), 0)
        : null,
    };
  }
  private async clinicOverview(
    req: Request,
    org: string,
    branch: string,
    input: unknown,
    actor: Awaited<ReturnType<ClinicalService['scope']>>,
  ) {
    if (actor.user.platformAdmin) throw new ForbiddenException();
    const args = parse(
      z.strictObject({
        days: z.coerce
          .number()
          .pipe(z.union([z.literal(1), z.literal(7), z.literal(30)]))
          .default(7),
        from: c.daySchema.optional(),
        to: c.daySchema.optional(),
        method: z.enum(['all', 'cash', 'card', 'transfer', 'unrecorded']).default('all'),
      }),
      input && typeof input === 'object' ? input : { days: input || 7 },
    );
    const today = baghdadDay(),
      q = parse(reportQuery, {
        from: args.from || addDays(today, 1 - args.days),
        to: args.to || today,
        method: args.method,
      }),
      profile = await this.config(branch),
      scope = { org, branch, permissions: actor.member.role.permissions };
    const [queue, report, allPatients, availability, previous, todayActivity, drafts, followUps] =
      await Promise.all([
        this.queue(req, org, branch, today),
        this.db.$transaction((tx) => readReport(tx, scope, q), {
          isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
          timeout: 30000,
        }),
        this.db.patient.count({ where: { organizationId: org, branchId: branch } }),
        this.db.queueEntry.groupBy({
          by: ['day'],
          where: {
            branchId: branch,
            day: { gte: today, lte: addDays(today, 365) },
            status: { notIn: ['cancelled', 'no_show'] },
          },
          _count: true,
        }),
        this.db.visit.count({
          where: {
            ...visibleVisits(scope),
            completedAt: {
              gte: dayStart(
                addDays(
                  q.from,
                  -(Math.round((Date.parse(q.to) - Date.parse(q.from)) / 86400000) + 1),
                ),
              ),
              lt: dayStart(q.from),
            },
          },
        }),
        clinicalActivity(this.db, scope, { from: today, to: today }),
        this.db.visit.count({ where: { ...visibleVisits(scope), completedAt: null } }),
        this.db.followUp.count({
          where: {
            branchId: branch,
            bookedQueueId: null,
            visit: visibleVisits(scope),
            OR: [{ requestedDay: { lte: today } }, { requestedDay: null }],
          },
        }),
      ]);
    let nextAvailable: string | null = null;
    for (let i = 0; i <= 365; i++) {
      const day = addDays(today, i);
      if (
        isOpenDay(day, profile.workdays, profile.holidays) &&
        (availability.find((r) => r.day === day)?._count || 0) < profile.capacity
      ) {
        nextAvailable = day;
        break;
      }
    }
    const canFinance = actor.member.role.permissions.includes('finance.manage'),
      [todayCash, monthCash] = canFinance
        ? await Promise.all([
            this.db.clinicPayment.aggregate({
              where: receiptFilter(scope, { ...q, from: today, to: today }),
              _sum: { amount: true },
            }),
            this.db.clinicPayment.aggregate({
              where: receiptFilter(scope, { ...q, from: today.slice(0, 7) + '-01', to: today }),
              _sum: { amount: true },
            }),
          ])
        : [null, null];
    return {
      report,
      today,
      bookings: queue.rows.length,
      waiting: queue.rows.filter((r) => r.status === 'arrived').length,
      completed: todayActivity.completedVisits,
      newPatients: todayActivity.newPatients,
      allPatients,
      drafts,
      followUps,
      cancelled: queue.rows.filter((r) => r.status === 'cancelled').length,
      noShow: queue.rows.filter((r) => r.status === 'no_show').length,
      longestWaitMinutes: Math.max(
        0,
        ...queue.rows
          .filter((r) => r.status === 'arrived')
          .map((r) => Math.floor((Date.now() - (r.arrivedAt?.getTime() || Date.now())) / 60000)),
      ),
      queue: queue.rows.filter((r) => r.status === 'arrived').slice(0, 8),
      nextAvailable,
      previous,
      uniquePatients: report.activity?.uniquePatients || 0,
      performance: report.daily.map((d) => ({
        day: d.day,
        visits: d.visits || 0,
        received: d.received,
      })),
      receivedToday: todayCash ? todayCash._sum.amount || 0 : null,
      receivedMonth: monthCash ? monthCash._sum.amount || 0 : null,
    };
  }
}
