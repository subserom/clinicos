import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { ClinicService, parse } from './service';
import { SpecialistController } from './specialist-controller';
import { LabReporting } from './lab-reporting';
import { asJson } from './medical-forms-core';
import { activeConnection, connectionAudit, lockConnections } from './system-connections-core';
import { renderPrescriptionTemplate } from './prescription-template';
import { prescriptionItems } from '../../../packages/contracts/src/clinical-documents';
import {
  publicTransfer,
  transferNames,
  transferHash,
  transferEvent,
  replayTransfer,
  transferVisit,
  connectedResult,
} from './system-transfers-core';
import { labTransferReport } from './lab-transfer-report';
import * as c from '../../../packages/contracts/src/system-connections';
@Controller('api/specialist/:system/:branch/transfers')
export class SystemTransferTargetController {
  private access: SpecialistController;
  constructor(@Inject(ClinicService) foundation: ClinicService) {
    this.access = new SpecialistController(foundation);
  }
  private get db() {
    return this.access.db;
  }
  private async actor(
    r: Request,
    system: string,
    b: string,
    specialty?: string,
    permission?: string,
  ) {
    const s = await this.access.scope(r, system, b, specialty);
    if (permission) this.access.require(s, permission);
    if (system === 'PharmaOS') this.access.require(s, 'pharmacy.sell');
    else if (!['lab.requests', 'lab.results', 'lab.approve'].some((p) => s.can(p)))
      throw new ForbiddenException();
    return s;
  }
  @Get() async list(
    @Req() r: Request,
    @Param('system') system: string,
    @Param('branch') b: string,
    @Query('specialty') specialty?: string,
  ) {
    const s = await this.actor(r, system, b, specialty);
    return this.db.$transaction(
      async (tx) => {
        const rows = await tx.systemTransfer.findMany({
          where: { targetOrgId: s.organizationId, targetBranchId: b, specialty: s.specialty || '' },
          orderBy: { createdAt: 'desc' },
          take: 100,
        });
        const names = await transferNames(tx, rows),
          connections = await tx.systemConnection.findMany({
            where: { id: { in: rows.map((r) => r.connectionId) }, active: true },
          });
        const clinical = system === 'PharmaOS' || s.can('lab.results') || s.can('lab.approve');
        const safe = [];
        for (const row of rows) {
          const visit = await tx.visit.findUnique({
            where: { id: row.visitId },
            select: { mentalHealth: true },
          });
          // Never let a later privacy change or revoked pairing expose a previous snapshot through the inbox.
          if (!visit || visit.mentalHealth || !connections.some((c) => c.id === row.connectionId))
            continue;
          safe.push(publicTransfer(row, names(row), clinical));
        }
        return safe;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  @Get(':id/prescription-document') async pharmacyPrescriptionDocument(
    @Req() req: Request,
    @Param('system') system: string,
    @Param('branch') branch: string,
    @Param('id') id: string,
  ) {
    if (system !== 'PharmaOS') throw new NotFoundException();
    parse(z.uuid(), id);
    const s = await this.actor(req, system, branch);
    return this.db.$transaction(async (tx) => {
      const row = await tx.systemTransfer.findFirst({
        where: {
          id,
          targetOrgId: s.organizationId,
          targetBranchId: s.branchId,
          kind: 'pharmacy',
          status: { in: ['accepted', 'completed'] },
        },
      });
      if (!row) throw new NotFoundException();
      await activeConnection(tx, row.connectionId);
      await transferVisit(tx, row);
      const template = await tx.pharmacyBranchSettings.findUnique({
        where: { organizationId_branchId: { organizationId: s.organizationId, branchId: s.branchId } },
        select: { prescriptionTemplateFile: true },
      });
      if (!template?.prescriptionTemplateFile) throw new NotFoundException();
      const payload = parse(z.object({
        patient: z.object({ name: z.string() }),
        doctorName: z.string(),
        items: prescriptionItems.optional(),
        legacyText: z.string().optional(),
      }), row.payload);
      const names = await transferNames(tx, [row]);
      const prescription = [
        payload.legacyText,
        ...(payload.items ?? []).map((item) => [
          [item.name, item.form, item.strength].filter(Boolean).join(' · '),
          item.dose && `الجرعة المكتوبة: ${item.dose}`,
          item.frequency && `التكرار: ${item.frequency}`,
          item.duration && `المدة: ${item.duration}`,
          item.instructions && `التعليمات: ${item.instructions}`,
        ].filter(Boolean).join('\n')),
      ].filter(Boolean).join('\n\n');
      const document = renderPrescriptionTemplate(template.prescriptionTemplateFile, {
        clinic: names(row).sourceName,
        doctor: payload.doctorName,
        patient: payload.patient.name,
        fileNumber: '',
        date: new Intl.DateTimeFormat('ar-IQ', { dateStyle: 'medium', timeZone: 'Asia/Baghdad' }).format(row.createdAt),
        prescription,
        footer: '',
      });
      await connectionAudit(tx, row, s.user.id, 'transfer.prescription.document', row.id);
      return { document };
    });
  }
  @Post(':id/:action') async action(
    @Req() r: Request,
    @Param('system') system: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Param('action') action: string,
    @Query('specialty') specialty: string | undefined,
    @Body() body: unknown,
  ) {
    parse(z.uuid(), id);
    const s = await this.actor(
      r,
      system,
      b,
      specialty,
      system === 'PharmaOS'
        ? 'pharmacy.sell'
        : action === 'publish'
          ? 'lab.approve'
          : 'lab.requests',
    );
    if (system === 'LabOS' && action === 'accept' && !s.can('lab.results') && !s.can('lab.approve'))
      throw new ForbiddenException();
    const input =
      action === 'accept' && system === 'LabOS'
        ? parse(c.transferLabAccept, body)
        : action === 'complete' && system === 'PharmaOS'
          ? parse(c.transferPharmacyComplete, body)
          : parse(c.transferAction, body);
    if (
      !['accept', 'reject', 'publish', 'complete'].includes(action) ||
      (action === 'publish' && system !== 'LabOS') ||
      (action === 'complete' && system !== 'PharmaOS')
    )
      throw new NotFoundException();
    const initial = await this.db.systemTransfer.findFirst({
      where: {
        id,
        targetOrgId: s.organizationId,
        targetBranchId: b,
        specialty: s.specialty || '',
        kind: system === 'LabOS' ? 'lab' : 'pharmacy',
      },
    });
    if (!initial) throw new NotFoundException();
    const hash = transferHash({ action, ...input });
    return lockConnections(this.db, [initial.sourceBranchId, b], async (tx) => {
      const row = await tx.systemTransfer.findUniqueOrThrow({ where: { id } });
      await activeConnection(tx, row.connectionId);
      await transferVisit(tx, row);
      if (await replayTransfer(tx, row, input.requestKey, hash))
        return { id: row.id, labRequestId: row.labRequestId, targetContactId: row.targetContactId };
      if (row.version !== input.version)
        throw new ConflictException('تغيّرت حالة التحويل. حدّث القائمة.');
      if (action === 'reject') {
        if (row.status !== 'sent' && !(row.kind === 'pharmacy' && row.status === 'accepted'))
          throw new ConflictException();
        await tx.systemTransfer.update({
          where: { id },
          data: { status: 'rejected', version: { increment: 1 } },
        });
      } else if (action === 'accept') {
        if (row.status !== 'sent') throw new ConflictException();
        if (row.kind === 'lab') {
          const order = await tx.clinicalOrder.findUniqueOrThrow({ where: { id: row.orderId! } });
          if (order.status === 'cancelled') throw new ConflictException('طلب الطبيب ملغي.');
          const v = input as z.infer<typeof c.transferLabAccept>;
          const service = await tx.labServiceVersion.findFirst({
            where: {
              id: v.serviceVersionId,
              organizationId: s.organizationId,
              branchId: b,
              specialty: s.specialty,
            },
          });
          if (!service) throw new NotFoundException();
          const request = await new LabReporting(this.access).createInTransaction(tx, s, {
            reference: row.reference,
            service: service.name,
            price: service.price,
            paid: 0,
            serviceVersionId: service.id,
            requestKey: row.id,
          });
          await tx.systemTransfer.update({
            where: { id },
            data: { status: 'accepted', labRequestId: request.id, version: { increment: 1 } },
          });
        } else {
          const prior = await tx.systemTransfer.findFirst({
            where: {
              connectionId: row.connectionId,
              patientId: row.patientId,
              targetContactId: { not: null },
            },
          });
          const payload = row.payload as any;
          const contact = prior?.targetContactId
            ? await tx.systemContact.findFirstOrThrow({
                where: { id: prior.targetContactId, organizationId: s.organizationId, branchId: b },
              })
            : await tx.systemContact.create({
                data: {
                  organizationId: s.organizationId,
                  branchId: b,
                  name: payload.patient.name,
                  phone: '',
                  kind: 'customer',
                },
              });
          await tx.systemTransfer.update({
            where: { id },
            data: { status: 'accepted', targetContactId: contact.id, version: { increment: 1 } },
          });
        }
      } else if (action === 'publish') {
        if (row.status !== 'accepted' || !row.labRequestId) throw new ConflictException();
        const request = await tx.labRequest.findFirstOrThrow({
          where: {
            id: row.labRequestId,
            organizationId: s.organizationId,
            branchId: b,
            specialty: s.specialty,
          },
        });
        if (!request.approvedAt || !['approved', 'delivered'].includes(request.status))
          throw new ConflictException('اعتمد تقرير الفحص أولاً من قائمة الطلبات.');
        const details = request.details as Record<string, string>,
          values = request.resultValues as Record<string, unknown>;
        const text = labTransferReport(request, row.reference);
        await connectedResult(tx, row, s.user, input.requestKey, hash, text);
        await tx.systemTransfer.update({
          where: { id },
          data: {
            status: 'completed',
            version: { increment: 1 },
            response: asJson({
              requestId: request.id,
              approvedAt: request.approvedAt,
              approvedBy: request.approvedBy,
              templateSnapshot: request.templateSnapshot,
              details,
              values,
            }),
          },
        });
      } else {
        if (row.status !== 'accepted' || !row.targetContactId) throw new ConflictException();
        const latest = await tx.clinicPrescriptionChange.findFirst({
            where: { prescriptionId: row.prescriptionId! },
            orderBy: { sequence: 'desc' },
          }),
          rx = await tx.clinicPrescription.findUniqueOrThrow({
            where: { id: row.prescriptionId! },
          });
        if ((latest?.sequence || rx.revision) !== row.sourceRevision)
          throw new ConflictException(
            'الوصفة تغيّرت بعد الإرسال. اطلب آخر إصدار من الطبيب قبل الصرف.',
          );
        const v = input as z.infer<typeof c.transferPharmacyComplete>;
        const invoice = await tx.systemInvoice.findFirst({
          where: {
            id: v.invoiceId,
            organizationId: s.organizationId,
            branchId: b,
            kind: 'sale',
            specialty: null,
            contactId: row.targetContactId,
            createdAt: { gte: row.createdAt },
          },
        });
        if (
          !invoice ||
          !Array.isArray(invoice.lines) ||
          !invoice.lines.length ||
          (await tx.pharmacyReturn.count({
            where: { invoiceId: invoice.id, organizationId: s.organizationId, branchId: b },
          }))
        )
          throw new ConflictException('اختر فاتورة البيع الخاصة بمريض هذا التحويل، والمسجلة بعده.');
        if (await tx.systemTransfer.count({ where: { targetInvoiceId: invoice.id } }))
          throw new ConflictException('الفاتورة مرتبطة بتحويل آخر.');
        await tx.systemTransfer.update({
          where: { id },
          data: {
            status: 'completed',
            targetInvoiceId: invoice.id,
            version: { increment: 1 },
            response: asJson({
              invoiceReference: invoice.reference,
              confirmedBy: s.user.id,
              confirmedAt: new Date(),
            }),
          },
        });
      }
      await transferEvent(tx, row, s.user, input.requestKey, hash, action, true);
      const result = await tx.systemTransfer.findUniqueOrThrow({ where: { id } });
      return { id, labRequestId: result.labRequestId, targetContactId: result.targetContactId };
    });
  }
}
