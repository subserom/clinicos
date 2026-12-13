import {
  Body,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Req,
  Inject,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Prisma, type Visit, type ClinicalOrder } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ClinicalService } from './clinic-service';
import { audit, parse } from './service';
import { mentalAccess, mentalFilter } from './medical-privacy';
import { asJson } from './medical-forms-core';
import { activeConnection } from './system-connections-core';
import { prescriptionContext } from './clinical-documents-core';
import { renderPrescriptionTemplate } from './prescription-template';
import * as c from '../../../packages/contracts/src/clinical-documents';
type Tx = Prisma.TransactionClient;
const hash = (v: unknown) => createHash('sha256').update(c.stableJson(v)).digest('hex');
const printDate = new Intl.DateTimeFormat('ar-IQ', { dateStyle: 'medium', timeZone: 'Asia/Baghdad' });
const templateContext = z.object({
  clinic: z.object({ name: z.string(), printFooter: z.string() }),
  patient: z.object({ name: z.string(), fileNumber: z.number() }),
  visit: z.object({ doctorName: z.string(), createdAt: z.string(), completedAt: z.string().nullable() }),
});
const medicationText = (items: c.Medication[]) => items.map((item, index) => [
  `${index + 1}. ${[item.name, item.form, item.strength].filter(Boolean).join(' · ')}`,
  `الجرعة: ${item.dose}`,
  item.frequency && `التكرار: ${item.frequency}`,
  item.duration && `المدة: ${item.duration}`,
  item.instructions && `التعليمات: ${item.instructions}`,
].filter(Boolean).join('\n')).join('\n\n');
const scopeFields = (v: Visit) => ({
  organizationId: v.organizationId,
  branchId: v.branchId,
  patientId: v.patientId,
  visitId: v.id,
});
@Controller('api/organizations/:org/clinic/:branch/visits/:visit')
export class ClinicalDocumentsController {
  constructor(@Inject(ClinicalService) private clinical: ClinicalService) {}
  get db() {
    return this.clinical.db;
  }
  private async scope(
    r: Request,
    o: string,
    b: string,
    id: string,
    permission?: string,
    administrative = false,
  ) {
    const a = await this.clinical.scope(
      r,
      o,
      b,
      administrative ? 'queue.manage' : 'clinical.manage',
    );
    if (
      a.user.platformAdmin ||
      !['ClinicOS', 'ClinicOS+'].includes(a.system) ||
      (permission && !a.member.role.permissions.includes(permission))
    )
      throw new ForbiddenException();
    parse(z.uuid(), id);
    const v = await this.db.visit.findFirst({ where: { id, organizationId: o, branchId: b } });
    if (!v) throw new NotFoundException();
    if (!administrative) mentalAccess(v.mentalHealth, a.member.role.permissions, !!permission);
    return { a, v };
  }
  private locked<T>(b: string, fn: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Branch" WHERE id=${b}::uuid FOR UPDATE`;
        return fn(tx);
      },
      { maxWait: 10000, timeout: 15000 },
    );
  }
  private async order(tx: Tx, id: string, v: Visit) {
    parse(z.uuid(), id);
    const row = await tx.clinicalOrder.findFirst({ where: { id, ...scopeFields(v) } });
    if (!row) throw new NotFoundException();
    return row;
  }
  private async event(
    tx: Tx,
    v: Visit,
    order: ClinicalOrder,
    actor: { id: string; name: string },
    key: string,
    digest: string,
    action: string,
    before: unknown,
    after: unknown,
  ) {
    return tx.clinicalOrderEvent.create({
      data: {
        ...scopeFields(v),
        orderId: order.id,
        actorId: actor.id,
        actorName: actor.name,
        requestKey: key,
        requestHash: digest,
        action,
        before: asJson(before),
        after: asJson(after),
      },
    });
  }
  private replay(prior: { requestHash: string } | null, digest: string) {
    if (!prior) return false;
    if (prior.requestHash !== digest)
      throw new ConflictException('Request key reused with different content');
    return true;
  }
  @Get('prescription') async prescription(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
  ) {
    const { v } = await this.scope(r, o, b, id);
    const original = await this.db.clinicPrescription.findUnique({ where: { visitId: id } });
    const changes = await this.db.clinicPrescriptionChange.findMany({
      where: { ...scopeFields(v) },
      orderBy: { sequence: 'asc' },
    });
    return {
      original,
      changes,
      revision: Math.max(original?.revision || 0, ...changes.map((c) => c.sequence)),
      legacyText: original?.finalizedAt ? original.legacyText : v.prescription,
      context: original?.context || (await prescriptionContext(this.db, v)),
      completed: !!v.completedAt,
    };
  }
  @Get('dispensed') async dispensed(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
  ) {
    const { v } = await this.scope(r, o, b, id);
    const fills = await this.db.systemTransfer.findMany({
      where: {
        sourceOrgId: o,
        sourceBranchId: b,
        visitId: v.id,
        patientId: v.patientId,
        kind: 'pharmacy',
        status: 'completed',
        targetInvoiceId: { not: null },
      },
      select: { targetOrgId: true, targetBranchId: true, targetInvoiceId: true },
    });
    const invoices = fills.length
      ? await this.db.systemInvoice.findMany({
          where: {
            kind: 'sale',
            OR: fills.map((f) => ({
              id: f.targetInvoiceId!,
              organizationId: f.targetOrgId,
              branchId: f.targetBranchId,
            })),
          },
          select: { lines: true },
        })
      : [];
    const schema = z.array(
      z.object({ name: z.string(), quantity: z.number(), unit: z.string().optional() }),
    );
    return invoices.flatMap((invoice) => schema.safeParse(invoice.lines).data ?? []);
  }
  @Get('prescription/print') async print(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
  ) {
    const data = await this.prescription(r, o, b, id);
    const { a, v } = await this.scope(r, o, b, id);
    await audit(
      this.db,
      o,
      a.user.id,
      'prescription.print.viewed',
      id,
      { branchId: b },
    );
    if (a.system !== 'ClinicOS') return data;
    const template = await this.db.clinicPrescriptionTemplate.findUnique({
      where: { organizationId_branchId: { organizationId: o, branchId: b } },
      select: { file: true },
    });
    if (!template) return data;
    const legacyCorrections = await this.db.visitCorrection.findMany({
      where: { visitId: id },
      orderBy: { createdAt: 'asc' },
      select: { doctorName: true, createdAt: true, text: true },
    });
    try {
      const { clinic, patient, visit } = templateContext.parse(data.context);
      const structured = data.original ? medicationText(c.prescriptionItems.parse(data.original.items)) : '';
      const corrections = data.changes.filter((change) => change.kind === 'correction').map((change) =>
        `تصحيح مستقل للوصفة · ${change.actorName} · ${printDate.format(change.createdAt)}\n` +
        `سبب التصحيح: ${change.reason}\n${medicationText(c.prescriptionItems.parse(change.items))}`,
      );
      const prescription = [
        !v.completedAt && 'مسودة للمعاينة · لم يتم إكمال الزيارة',
        data.legacyText || (!structured && 'لا توجد وصفة نصية مسجّلة لهذه الزيارة.'),
        structured && `الوصفة المنظمة الأصلية\n${structured}`,
        ...corrections,
        ...legacyCorrections.map(({ doctorName, createdAt, text }) =>
          `تصحيح موثّق · ${doctorName} · ${printDate.format(createdAt)}\n${text}`,
        ),
      ].filter(Boolean).join('\n\n');
      return {
        ...data,
        wordDocument: renderPrescriptionTemplate(template.file, {
          clinic: clinic.name,
          doctor: visit.doctorName,
          patient: patient.name,
          fileNumber: patient.fileNumber.toLocaleString('ar-IQ', { useGrouping: false }),
          date: printDate.format(new Date(visit.completedAt || visit.createdAt)),
          prescription,
          footer: clinic.printFooter,
        }),
      };
    } catch {
      return { ...data, wordTemplateError: true };
    }
  }
  @Patch('prescription') async save(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
    @Body() body: unknown,
  ) {
    const { a, v } = await this.scope(r, o, b, id, 'prescriptions.manage'),
      input = parse(c.prescriptionWrite, body),
      digest = hash({ action: 'draft', ...input });
    return this.locked(b, async (tx) => {
      const prior = await tx.clinicPrescriptionChange.findUnique({
        where: { visitId_requestKey: { visitId: id, requestKey: input.requestKey } },
      });
      if (this.replay(prior, digest)) return prior;
      const current = await tx.visit.findUniqueOrThrow({ where: { id } });
      if (current.completedAt)
        throw new ConflictException('Original prescription is complete; append a correction');
      const rx = await tx.clinicPrescription.findUnique({ where: { visitId: id } });
      if ((rx?.revision || 0) !== input.revision)
        throw new ConflictException('Prescription changed; reload');
      const next = rx
        ? await tx.clinicPrescription.update({
            where: { id: rx.id },
            data: { items: asJson(input.items), revision: { increment: 1 } },
          })
        : await tx.clinicPrescription.create({
            data: {
              ...scopeFields(v),
              doctorId: v.doctorId,
              items: asJson(input.items),
              revision: 1,
            },
          });
      const change = await tx.clinicPrescriptionChange.create({
        data: {
          ...scopeFields(v),
          prescriptionId: next.id,
          sequence: next.revision,
          kind: 'draft',
          items: asJson(input.items),
          actorId: a.user.id,
          actorName: a.user.name,
          requestKey: input.requestKey,
          requestHash: digest,
        },
      });
      await audit(tx, o, a.user.id, 'prescription.draft.saved', next.id, { branchId: b });
      return change;
    });
  }
  @Post('prescription/corrections') async correction(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
    @Body() body: unknown,
  ) {
    const { a, v } = await this.scope(r, o, b, id, 'prescriptions.manage'),
      input = parse(c.prescriptionCorrection, body),
      digest = hash({ action: 'correction', ...input });
    return this.locked(b, async (tx) => {
      const prior = await tx.clinicPrescriptionChange.findUnique({
        where: { visitId_requestKey: { visitId: id, requestKey: input.requestKey } },
      });
      if (this.replay(prior, digest)) return prior;
      const visit = await tx.visit.findUniqueOrThrow({ where: { id } });
      if (!visit.completedAt)
        throw new ConflictException('Complete visit before a prescription correction');
      let rx = await tx.clinicPrescription.findUnique({ where: { visitId: id } });
      const max = await tx.clinicPrescriptionChange.aggregate({
        where: { visitId: id },
        _max: { sequence: true },
      });
      const revision = Math.max(rx?.revision || 0, max._max.sequence || 0);
      if (revision !== input.revision) throw new ConflictException('Prescription changed; reload');
      if (!rx)
        rx = await tx.clinicPrescription.create({
          data: {
            ...scopeFields(v),
            doctorId: v.doctorId,
            items: [],
            revision: 0,
            finalizedAt: visit.completedAt,
            legacyText: visit.prescription,
            context: await prescriptionContext(tx, visit),
          },
        });
      const change = await tx.clinicPrescriptionChange.create({
        data: {
          ...scopeFields(v),
          prescriptionId: rx.id,
          sequence: revision + 1,
          kind: 'correction',
          items: asJson(input.items),
          reason: input.reason,
          actorId: a.user.id,
          actorName: a.user.name,
          requestKey: input.requestKey,
          requestHash: digest,
        },
      });
      await audit(tx, o, a.user.id, 'prescription.correction.added', rx.id, { branchId: b });
      return change;
    });
  }
  @Get('orders') async orders(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
    @Query('history') history?: string,
  ) {
    const { a, v } = await this.scope(r, o, b, id);
    const historicalIds =
      history === '1'
        ? (
            await this.db.visit.findMany({
              where: {
                organizationId: o,
                branchId: b,
                patientId: v.patientId,
                completedAt: { not: null },
                createdAt: { lt: v.createdAt },
                ...mentalFilter(a.member.role.permissions),
              },
              select: { id: true },
            })
          ).map((visit) => visit.id)
        : [];
    const rows = await this.db.clinicalOrder.findMany({
      where: { ...scopeFields(v), visitId: { in: [id, ...historicalIds] } },
      orderBy: { createdAt: 'desc' },
    });
    const result = [];
    for (const row of rows)
      result.push({
        ...row,
        results: await this.db.clinicalOrderResult.findMany({
          where: { ...scopeFields(v), visitId: row.visitId, orderId: row.id },
          orderBy: { createdAt: 'asc' },
        }),
        events: await this.db.clinicalOrderEvent.findMany({
          where: { ...scopeFields(v), visitId: row.visitId, orderId: row.id },
          orderBy: { createdAt: 'asc' },
        }),
      });
    const attachments = v.mentalHealth
      ? []
      : await this.db.clinicalAttachment.findMany({
          where: { organizationId: o, branchId: b, patientId: v.patientId },
          select: { id: true, filename: true, mime: true },
          orderBy: { createdAt: 'desc' },
          take: 100,
        });
    return { rows: result, attachments, restricted: v.mentalHealth };
  }
  @Get('orders/catalog') async orderCatalog(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
  ) {
    const { a, v } = await this.scope(r, o, b, id, 'orders.manage');
    const candidates = await this.db.systemConnection.findMany({
      where: { sourceOrgId: o, sourceBranchId: b, kind: 'lab', active: true },
      select: { id: true },
    });
    const choices = new Map<string, { name: string; specialty: string }>();
    for (const { id: connectionId } of candidates) {
      let connection;
      try {
        connection = await activeConnection(this.db, connectionId);
      } catch (error) {
        if (error instanceof ForbiddenException || error instanceof NotFoundException) continue;
        throw error;
      }
      const services = await this.db.labService.findMany({
        where: {
          organizationId: connection.targetOrgId,
          branchId: connection.targetBranchId,
          specialty: connection.specialty,
          active: true,
        },
        select: { name: true, specialty: true },
        orderBy: { name: 'asc' },
      });
      for (const option of services) choices.set(option.specialty + ':' + option.name, option);
    }
    if (!choices.size) return [];
    const form = await this.db.visitMedicalForm.findUnique({
      where: { visitId: id },
      select: { templateId: true },
    });
    const frequency = await this.db.$queryRaw<{ title: string; count: number }[]>(Prisma.sql`
      SELECT orders.title, COUNT(*)::int AS count
      FROM "ClinicalOrder" orders
      JOIN "Visit" visit ON visit.id = orders."visitId"
        AND visit."organizationId" = orders."organizationId" AND visit."branchId" = orders."branchId"
      LEFT JOIN "VisitMedicalForm" form ON form."visitId" = visit.id
      WHERE orders."organizationId" = ${o}::uuid AND orders."branchId" = ${b}::uuid
        AND visit."doctorId" = ${v.doctorId}::uuid AND orders.status NOT IN ('draft', 'cancelled')
        AND form."templateId" IS NOT DISTINCT FROM ${form?.templateId ?? null}::uuid
        AND (${a.member.role.permissions.includes('clinical.mental.read')} OR NOT visit."mentalHealth")
      GROUP BY orders.title`);
    const counts = new Map(frequency.map(({ title, count }) => [title, count]));
    return [...choices.values()].sort(
      (first, second) =>
        (counts.get(second.name) ?? 0) - (counts.get(first.name) ?? 0) ||
        first.name.localeCompare(second.name, 'ar'),
    );
  }
  @Post('orders/request') async requestOrders(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
    @Body() body: unknown,
  ) {
    const { a, v } = await this.scope(r, o, b, id, 'orders.manage');
    const orders = parse(
      z
        .array(c.orderCreate)
        .min(1)
        .max(30)
        .refine((items) => new Set(items.map((item) => item.requestKey)).size === items.length),
      body,
    );
    return this.locked(b, async (tx) => {
      const visit = await tx.visit.findUniqueOrThrow({ where: { id: v.id } });
      const result = [];
      for (const input of orders) {
        const digest = hash({ action: 'request', ...input });
        const prior = await tx.clinicalOrder.findUnique({
          where: { visitId_requestKey: { visitId: id, requestKey: input.requestKey } },
        });
        if (this.replay(prior, digest)) {
          result.push(prior);
          continue;
        }
        if (visit.completedAt) throw new ConflictException('Visit is completed');
        const row = await tx.clinicalOrder.create({
          data: {
            ...scopeFields(v),
            doctorId: v.doctorId,
            createdBy: a.user.id,
            ...input,
            requestHash: digest,
            status: 'requested',
          },
        });
        await this.event(
          tx,
          v,
          row,
          a.user,
          input.requestKey,
          digest,
          'status.changed',
          { status: 'draft' },
          row,
        );
        await audit(tx, o, a.user.id, 'clinical_order.status.changed', row.id, { branchId: b });
        result.push(row);
      }
      return result;
    });
  }
  @Post('orders') async createOrder(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
    @Body() body: unknown,
  ) {
    const { a, v } = await this.scope(r, o, b, id, 'orders.manage'),
      input = parse(c.orderCreate, body),
      digest = hash(input);
    return this.locked(b, async (tx) => {
      const prior = await tx.clinicalOrder.findUnique({
        where: { visitId_requestKey: { visitId: id, requestKey: input.requestKey } },
      });
      if (this.replay(prior, digest)) return prior;
      const row = await tx.clinicalOrder.create({
        data: {
          ...scopeFields(v),
          doctorId: v.doctorId,
          createdBy: a.user.id,
          ...input,
          requestHash: digest,
        },
      });
      await this.event(tx, v, row, a.user, input.requestKey, digest, 'created', {}, row);
      await audit(tx, o, a.user.id, 'clinical_order.created', row.id, { branchId: b });
      return row;
    });
  }
  @Patch('orders/:order') async editOrder(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
    @Param('order') orderId: string,
    @Body() body: unknown,
  ) {
    const { a, v } = await this.scope(r, o, b, id, 'orders.manage'),
      input = parse(c.orderEdit, body),
      digest = hash({ action: 'edit', ...input });
    return this.locked(b, async (tx) => {
      const row = await this.order(tx, orderId, v);
      const prior = await tx.clinicalOrderEvent.findUnique({
        where: { orderId_requestKey: { orderId, requestKey: input.requestKey } },
      });
      if (this.replay(prior, digest)) return row;
      if (row.status !== 'draft' || row.revision !== input.revision)
        throw new ConflictException('Only current draft orders can be edited');
      const next = await tx.clinicalOrder.update({
        where: { id: orderId },
        data: {
          kind: input.kind,
          title: input.title,
          details: input.details,
          revision: { increment: 1 },
        },
      });
      await this.event(tx, v, row, a.user, input.requestKey, digest, 'draft.edited', row, next);
      await audit(tx, o, a.user.id, 'clinical_order.draft.edited', orderId, { branchId: b });
      return next;
    });
  }
  @Patch('orders/:order/status') async status(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
    @Param('order') orderId: string,
    @Body() body: unknown,
  ) {
    const { a, v } = await this.scope(r, o, b, id, 'orders.manage'),
      input = parse(c.orderStatus, body);
    if (input.status === 'sent' && !a.member.role.permissions.includes('orders.dispatch'))
      throw new ForbiddenException();
    return this.transition(b, v, orderId, a.user, input, hash({ action: 'status', ...input }));
  }
  private transition(
    b: string,
    v: Visit,
    id: string,
    actor: { id: string; name: string },
    input: { revision: number; requestKey: string; status: string; comment: string },
    digest: string,
  ) {
    return this.locked(b, async (tx) => {
      const row = await this.order(tx, id, v),
        prior = await tx.clinicalOrderEvent.findUnique({
          where: { orderId_requestKey: { orderId: id, requestKey: input.requestKey } },
        });
      if (this.replay(prior, digest)) return row;
      if (
        row.revision !== input.revision ||
        !c.transitions[row.status as c.OrderState].includes(input.status as c.OrderState)
      )
        throw new ConflictException('Invalid or stale order transition');
      if (
        input.status === 'reviewed' &&
        !(await tx.clinicalOrderResult.count({ where: { orderId: id } }))
      )
        throw new ConflictException('Result required before review');
      const next = await tx.clinicalOrder.update({
        where: { id },
        data: { status: input.status, revision: { increment: 1 } },
      });
      await this.event(
        tx,
        v,
        row,
        actor,
        input.requestKey,
        digest,
        input.status === 'sent' ? 'dispatched.manually' : 'status.changed',
        row,
        { ...next, doctorComment: input.comment },
      );
      await audit(tx, v.organizationId, actor.id, 'clinical_order.status.changed', id, {
        branchId: b,
      });
      return next;
    });
  }
  @Post('orders/:order/results') async result(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
    @Param('order') orderId: string,
    @Body() body: unknown,
  ) {
    const { a, v } = await this.scope(r, o, b, id, 'orders.manage'),
      input = parse(c.orderResult, body),
      digest = hash({ action: 'result', ...input });
    return this.locked(b, async (tx) => {
      const row = await this.order(tx, orderId, v),
        prior = await tx.clinicalOrderEvent.findUnique({
          where: { orderId_requestKey: { orderId, requestKey: input.requestKey } },
        });
      if (this.replay(prior, digest)) return row;
      if (
        row.revision !== input.revision ||
        !['requested', 'sent', 'result_received', 'reviewed'].includes(row.status)
      )
        throw new ConflictException('Order is draft, cancelled or changed');
      if (v.mentalHealth && input.attachmentId)
        throw new BadRequestException('Restricted result files are not supported');
      if (
        input.attachmentId &&
        !(await tx.clinicalAttachment.count({
          where: { id: input.attachmentId, organizationId: o, branchId: b, patientId: v.patientId },
        }))
      )
        throw new BadRequestException('Invalid scoped attachment');
      const result = await tx.clinicalOrderResult.create({
        data: {
          ...scopeFields(v),
          orderId,
          attachmentId: input.attachmentId,
          text: input.text,
          numericValue: input.measurement?.value,
          unit: input.measurement?.unit,
          comment: input.comment,
          actorId: a.user.id,
          actorName: a.user.name,
        },
      });
      const next = await tx.clinicalOrder.update({
        where: { id: orderId },
        data: { status: 'result_received', revision: { increment: 1 } },
      });
      await this.event(tx, v, row, a.user, input.requestKey, digest, 'result.received', row, {
        ...next,
        result,
      });
      await audit(tx, o, a.user.id, 'clinical_order.result.received', orderId, { branchId: b });
      return next;
    });
  }
  @Get('orders-administration') async administration(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
  ) {
    const { v } = await this.scope(r, o, b, id, undefined, true);
    return this.db.clinicalOrder.findMany({
      where: scopeFields(v),
      select: { id: true, status: true, revision: true, createdAt: true, updatedAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }
  @Post('orders/:order/manual-dispatch') async dispatch(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
    @Param('order') orderId: string,
    @Body() body: unknown,
  ) {
    const { a, v } = await this.scope(r, o, b, id, 'orders.dispatch', true),
      input = parse(c.manualDispatch, body);
    return this.transition(
      b,
      v,
      orderId,
      a.user,
      { ...input, status: 'sent', comment: '' },
      hash({ action: 'manual-dispatch', ...input }),
    ).then((row) => ({ id: row.id, status: row.status, revision: row.revision }));
  }
}
