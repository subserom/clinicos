import { complexSlot } from './complex-schedules';
import { contact } from './clinic-contact';
import { ClinicSummaryService } from './clinic-summary-service';
import { ClinicBillingService } from './clinic-billing-service';
import { ClinicAttachmentService } from './clinic-attachments';
import { createHash } from 'node:crypto';
import { freezePrescription } from './clinical-documents-core';
import { prescriptionTemplateUpload, validatePrescriptionTemplate } from './prescription-template';
import { mentalAccess, mentalFilter } from './medical-privacy';
import {
  attachMedicalForm,
  defaultMedicalAssignment,
  syncMedicalForm,
  validateMedicalCompletion,
} from './medical-forms-core';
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
import { baghdadDay, addDays, isOpenDay } from '../../../packages/config/src/clinic-time';
import { ar, type TranslationKey } from '../../../packages/localization/src';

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
  waitingAlertMinutes: 30,
  debtAlertDays: 1,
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
  async locked<T>(branchId: string, operation: (tx: Tx) => Promise<T>): Promise<T> {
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
  async config(branchId: string, tx: Tx = this.db) {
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
  async patientIn(tx: Tx, branchId: string, id: string) {
    parse(z.uuid(), id);
    const patient = await tx.patient.findFirst({ where: { branchId, id } });
    if (!patient) throw new NotFoundException();
    return patient;
  }
  async visitIn(tx: Tx, branchId: string, id: string) {
    parse(z.uuid(), id);
    const visit = await tx.visit.findFirst({
      where: { branchId, id },
      include: {
        patient: { select: contact },
        materials: { include: { item: { select: { name: true } } } },
        corrections: { orderBy: { createdAt: 'asc' } },
        medicalForm: { select: { id: true, template: { select: { builtInKey: true } } } },
        payments: true,
        queue: { omit: { consultationFee: true, consultationPaymentMethod: true } },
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
      await audit(tx, org, actor.user.id, 'clinic.settings.updated', branch, { branchId: branch });
      return row;
    });
  }
  async prescriptionTemplate(req: Request, org: string, branch: string, input?: unknown) {
    const actor = await this.scope(req, org, branch, 'settings.manage');
    if (actor.system !== 'ClinicOS') throw new ForbiddenException();
    const where = { organizationId_branchId: { organizationId: org, branchId: branch } };
    const select = { name: true };
    if (req.method === 'GET') {
      return (
        (await this.db.clinicPrescriptionTemplate.findUnique({ where, select })) ?? { name: null }
      );
    }
    if (req.method === 'DELETE') {
      return this.locked(branch, async (tx) => {
        const deleted = await tx.clinicPrescriptionTemplate.deleteMany({
          where: { organizationId: org, branchId: branch },
        });
        if (deleted.count)
          await audit(tx, org, actor.user.id, 'prescription.template.removed', branch, {
            branchId: branch,
          });
        return { name: null };
      });
    }
    const template = parse(prescriptionTemplateUpload, input);
    const file = await validatePrescriptionTemplate(template.file);
    return this.locked(branch, async (tx) => {
      const saved = await tx.clinicPrescriptionTemplate.upsert({
        where,
        create: { organizationId: org, branchId: branch, name: template.name, file },
        update: { name: template.name, file },
        select,
      });
      await audit(tx, org, actor.user.id, 'prescription.template.saved', branch, {
        branchId: branch,
      });
      return saved;
    });
  }
  async communicationSettings(req: Request, org: string, branch: string, body?: unknown) {
    const actor = await this.scope(req, org, branch, 'settings.manage');
    if (actor.system !== 'ClinicOS') throw new ForbiddenException();
    const where = { organizationId_branchId: { organizationId: org, branchId: branch } };
    const select = { documentTypes: true };
    if (body === undefined)
      return (
        (await this.db.clinicCommunicationSettings.findUnique({ where, select })) ?? {
          documentTypes: [],
        }
      );
    const data = parse(c.clinicCommunicationSettingsSchema, body);
    return this.locked(branch, async (tx) => {
      const settings = await tx.clinicCommunicationSettings.upsert({
        where,
        create: { ...data, organizationId: org, branchId: branch },
        update: data,
        select,
      });
      await audit(tx, org, actor.user.id, 'clinic.communication.updated', branch, {
        branchId: branch,
      });
      return settings;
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
    const q = parse(c.bookingPatientSearchSchema, query);
    if (q.phone) {
      const localMobile = /^(?:0|(?:00)?964)(7\d{9})$/.exec(q.phone)?.[1];
      const numbers = localMobile
        ? ['0' + localMobile, '964' + localMobile, '00964' + localMobile]
        : [q.phone];
      return this.db.$queryRaw<{ id: string; name: string; fileNumber: number }[]>`
        SELECT id, name, "fileNumber"
        FROM "Patient"
        WHERE "organizationId" = ${org}::uuid AND "branchId" = ${branch}::uuid
          AND regexp_replace(translate(phone, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'),
            '[[:space:]()+.\\-]', '', 'g') IN (${Prisma.join(numbers)})
        ORDER BY "fileNumber" DESC
        LIMIT 50
      `;
    }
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
  async patientExamResults(req: Request, org: string, branch: string, patientId: string) {
    const actor = await this.scope(req, org, branch, 'clinical.manage');
    await this.patientIn(this.db, branch, patientId);
    const canReadRestricted = actor.member.role.permissions.includes('clinical.mental.read');
    return this.db.$queryRaw`
      SELECT r.id, r."visitId", o.kind, o.title, r."createdAt", r.text, r."numericValue",
        r.unit, (r."attachmentId" IS NOT NULL) AS "hasAttachment"
      FROM "ClinicalOrder" o
      JOIN "ClinicalOrderResult" r ON r."orderId" = o.id
        AND r."organizationId" = o."organizationId" AND r."branchId" = o."branchId"
        AND r."patientId" = o."patientId" AND r."visitId" = o."visitId"
      JOIN "Visit" v ON v.id = o."visitId" AND v."organizationId" = o."organizationId"
        AND v."branchId" = o."branchId" AND v."patientId" = o."patientId"
      WHERE o."organizationId" = ${org}::uuid AND o."branchId" = ${branch}::uuid
        AND o."patientId" = ${patientId}::uuid AND (${canReadRestricted} OR NOT v."mentalHealth")
      ORDER BY r."createdAt" DESC, r.id DESC
    `;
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
        { branchId: branch },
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
      await audit(tx, org, actor.user.id, 'patient.health.updated', id, { branchId: branch });
      return { ok: true };
    });
  }
  private async book(
    tx: Tx,
    org: string,
    branch: string,
    data: z.infer<typeof c.bookingSchema>,
    actorId: string,
    consultation?: z.infer<typeof c.receptionBookingSchema>['consultation'],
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
    const reuse = (existing: NonNullable<typeof activeBooking>) => {
      if (
        consultation &&
        (existing.consultationFee !== consultation.fee ||
          existing.consultationPaymentMethod !== consultation.method)
      )
        throw new ConflictException(
          'An active booking already exists with different payment details',
        );
      return existing;
    };
    if (activeBooking && !data.followUpId) return reuse(activeBooking);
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
        return reuse(existing);
      }
      if (activeBooking) {
        await tx.followUp.update({
          where: { id: followUp.id },
          data: { bookedQueueId: activeBooking.id },
        });
        return reuse(activeBooking);
      }
    }
    const profile = await this.config(branch, tx);
    const complexBooking = await complexSlot(
      tx,
      org,
      branch,
      data.day,
      data.appointmentTime,
      data.walkIn,
    );
    if (data.walkIn && data.appointmentTime)
      throw new BadRequestException('Walk-in cannot have an appointment time');
    if (
      !complexBooking &&
      data.appointmentTime &&
      (data.appointmentTime < profile.opensAt || data.appointmentTime >= profile.closesAt)
    )
      throw new BadRequestException('Appointment time is outside clinic hours');
    if (!complexBooking && !isOpenDay(data.day, profile.workdays, profile.holidays))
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
        appointmentTime: complexBooking?.slot || data.appointmentTime,
        visitType: data.visitType,
        bookingNote: data.bookingNote,
        consultationFee: consultation?.fee,
        consultationPaymentMethod: consultation?.method,
        status: data.walkIn ? 'arrived' : 'booked',
        arrivedAt: data.walkIn ? new Date() : null,
      },
    });
    if (followUp)
      await tx.followUp.update({ where: { id: followUp.id }, data: { bookedQueueId: row.id } });
    await syncComplexQueue(tx, org, branch, row);
    await audit(tx, org, actorId, 'queue.booked', row.id, { branchId: branch });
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
    if (data.consultation && actor.system !== 'ClinicOS') throw new ForbiddenException();
    if (data.patient) await this.scope(req, org, branch, 'patients.manage');
    const requestHash = createHash('sha256').update(JSON.stringify(data)).digest('hex');
    return this.locked(branch, async (tx) => {
      const ticket = async (id: string) => ({
        ...(await tx.queueEntry.findUniqueOrThrow({
          where: { id },
          include: { patient: { select: contact } },
        })),
        clinicLogo: (
          await tx.clinicProfile.findUnique({ where: { branchId: branch }, select: { logo: true } })
        )?.logo,
      });
      const previous = await tx.clinicBookingRequest.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
      });
      if (previous) {
        if (previous.requestHash !== requestHash)
          throw new ConflictException('Request key reused for different booking');
        return ticket(previous.queueId);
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
        await audit(tx, org, actor.user.id, 'patient.created', patient.id, { branchId: branch });
        patientId = patient.id;
      }
      const row = await this.book(
        tx,
        org,
        branch,
        { ...data.booking, patientId: patientId! },
        actor.user.id,
        data.consultation,
      );
      await tx.clinicBookingRequest.create({
        data: { branchId: branch, requestKey: data.requestKey, requestHash, queueId: row.id },
      });
      return ticket(row.id);
    });
  }
  async schedule(req: Request, org: string, branch: string, query: unknown) {
    const q = parse(c.scheduleQuerySchema, query);
    const data = await this.queue(req, org, branch, q.day);
    const needle = q.q.toLocaleLowerCase();
    const matches = data.rows.filter(
      (row) =>
        (!q.entry || row.id === q.entry) &&
        (!q.status ||
          (q.status === 'present'
            ? row.status === 'arrived' || row.status === 'in_progress'
            : q.status === 'called'
              ? row.status === 'arrived' && !!row.calledAt
              : row.status === q.status && (q.status !== 'arrived' || !row.calledAt))) &&
        (!needle ||
          row.patient.name.toLocaleLowerCase().includes(needle) ||
          row.patient.phone.includes(needle) ||
          String(row.patient.fileNumber) === needle),
    );
    const total = matches.length,
      pages = Math.max(1, Math.ceil(total / 10)),
      page = Math.min(q.page, pages);
    const metrics = q.throughPage ? matches : data.rows;
    const profile = await this.config(branch);
    return {
      ...data,
      rows: matches.slice(q.throughPage ? 0 : (page - 1) * 10, page * 10),
      total,
      page,
      pages,
      summary: {
        bookings: metrics.length,
        waiting: metrics.filter((r) => r.status === 'arrived').length,
        current: metrics.filter((r) => r.status === 'in_progress').length,
        completed: metrics.filter((r) => r.status === 'completed').length,
      },
      hours: { opensAt: profile.opensAt, closesAt: profile.closesAt },
    };
  }
  async queue(req: Request, org: string, branch: string, day: unknown, work = false) {
    await this.scope(req, org, branch, work ? 'clinical.manage' : 'queue.manage');
    const selected = parse(c.daySchema, day || baghdadDay());
    const rows = await this.db.queueEntry.findMany({
      where: {
        branchId: branch,
        ...(work ? { OR: [{ day: selected }, { status: 'in_progress' }] } : { day: selected }),
      },
      include: { patient: { select: contact }, visit: { select: { id: true, completedAt: true } } },
      omit: { consultationFee: true, consultationPaymentMethod: true },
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
      nextNumber: (rows.filter((row) => row.day === selected).at(-1)?.number || 0) + 1,
      capacity: profile.capacity,
    };
  }
  async callPatient(req: Request, org: string, branch: string, id: string, body: unknown) {
    const actor = await this.scope(req, org, branch, ['queue.manage', 'clinical.manage']);
    const { previousCalledAt } = parse(c.queueCallSchema, body);
    parse(z.uuid(), id);
    return this.locked(branch, async (tx) => {
      const row = await tx.queueEntry.findFirst({
        where: { id, branchId: branch, organizationId: org },
      });
      if (!row) throw new NotFoundException();
      if (row.day !== baghdadDay() || row.status !== 'arrived')
        throw new ConflictException('Patient has not arrived today');
      if (row.calledAt?.toISOString() !== previousCalledAt) return row;
      const calledAt = new Date(Math.max(Date.now(), (row.calledAt?.getTime() ?? 0) + 1));
      const updated = await tx.queueEntry.update({ where: { id }, data: { calledAt } });
      await audit(tx, org, actor.user.id, 'queue.called', id, { branchId: branch });
      return updated;
    });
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
      await audit(tx, org, actor.user.id, `queue.${status}`, id, { branchId: branch });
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
      if (actor.system !== 'ClinicOS') {
        const current = await tx.queueEntry.findFirst({
          where: { branchId: branch, status: 'in_progress' },
          include: { visit: true },
        });
        if (current) {
          if (queueId === current.id && current.visit) {
            mentalAccess(current.visit.mentalHealth, actor.member.role.permissions);
            return current.visit;
          }
          throw new ConflictException('Complete the current visit first');
        }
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
      if (
        queueId &&
        actor.system === 'ClinicOS' &&
        ['in_progress', 'completed'].includes(row.status)
      ) {
        const existing = await tx.visit.findUniqueOrThrow({ where: { queueId: row.id } });
        mentalAccess(existing.mentalHealth, actor.member.role.permissions);
        return existing;
      }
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
          fee: row.consultationFee ?? service?.price ?? profile.defaultFee,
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
        input.formAssignmentId ??
          (input.useDefaultForm &&
          !actor.user.platformAdmin &&
          actor.member.role.permissions.includes('forms.use')
            ? await defaultMedicalAssignment(tx, org, branch, actor.user.id)
            : undefined),
        actor.user.id,
        actor.member.role.permissions,
      );
      await audit(tx, org, actor.user.id, 'visit.started', visit.id, { branchId: branch });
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
    const previousScope = {
      branchId: branch,
      patientId: visit.patientId,
      ...mentalFilter(actor.member.role.permissions),
      createdAt: { lt: visit.createdAt },
      completedAt: { not: null },
    };
    const [previous, previousCompletedCount] = await Promise.all([
      this.db.visit.findFirst({
        where: previousScope,
        select: { id: true, completedAt: true, diagnosis: true, plan: true },
        orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
      }),
      this.db.visit.count({ where: previousScope }),
    ]);
    const { fee, discount, payments, materials, ...rest } = visit;
    return {
      ...rest,
      materials: materials.map(({ unitCost, ...m }) =>
        actor.member.role.permissions.includes('finance.manage') ? { ...m, unitCost } : m,
      ),
      health,
      previous,
      previousCompletedCount,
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
    const { version, materials, formAnswers, ...data } = parse(c.draftSchema, body);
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
        formAnswers,
      );
      await audit(tx, org, actor.user.id, 'visit.draft.saved', id, { branchId: branch });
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
      if (!customAnswered && !visit.reason && !visit.examination && !visit.diagnosis && !visit.plan)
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
      await audit(tx, org, actor.user.id, 'visit.completed', id, { branchId: branch });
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
      await audit(tx, org, actor.user.id, 'visit.corrected', id, { branchId: branch });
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
    return new ClinicAttachmentService(this).upload(req, org, branch, patientId, body);
  }
  async download(req: Request, org: string, branch: string, id: string) {
    parse(z.uuid(), id);
    return new ClinicAttachmentService(this).download(req, org, branch, id);
  }
  async discount(req: Request, org: string, branch: string, id: string, body: unknown) {
    return new ClinicBillingService(this).discount(req, org, branch, id, body);
  }
  async pay(req: Request, org: string, branch: string, id: string, body: unknown) {
    return new ClinicBillingService(this).pay(req, org, branch, id, body);
  }
  async expense(req: Request, org: string, branch: string, body: unknown) {
    return new ClinicBillingService(this).expense(req, org, branch, body);
  }
  async payExpense(req: Request, org: string, branch: string, id: string, body: unknown) {
    return new ClinicBillingService(this).payExpense(req, org, branch, id, body);
  }
  async purchase(req: Request, org: string, branch: string, body: unknown) {
    return new ClinicBillingService(this).purchase(req, org, branch, body);
  }
  async finance(req: Request, org: string, branch: string, query: unknown) {
    return new ClinicSummaryService(this).finance(req, org, branch, query);
  }
  async overview(req: Request, org: string, branch: string, period: unknown) {
    return new ClinicSummaryService(this).overview(req, org, branch, period);
  }
}
