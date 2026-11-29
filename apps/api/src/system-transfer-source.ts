import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Req,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { ClinicalService } from './clinic-service';
import { parse } from './service';
import { asJson } from './medical-forms-core';
import { activeConnection, lockConnections } from './system-connections-core';
import {
  publicTransfer,
  transferNames,
  transferHash,
  transferEvent,
  replayTransfer,
  orderDispatched,
  transferVisit,
  transferReference,
} from './system-transfers-core';
import { mentalAccess } from './medical-privacy';
import { prescriptionItems } from '../../../packages/contracts/src/clinical-documents';
import * as c from '../../../packages/contracts/src/system-connections';
@Controller('api/organizations/:org/clinic/:branch/visits/:visit/transfers')
export class SystemTransferSourceController {
  constructor(@Inject(ClinicalService) private clinical: ClinicalService) {}
  private get db() {
    return this.clinical.db;
  }
  private async source(r: Request, o: string, b: string, id: string, permission?: string) {
    const a = await this.clinical.scope(r, o, b, 'clinical.manage');
    parse(z.uuid(), id);
    if (a.user.platformAdmin || (permission && !a.member.role.permissions.includes(permission)))
      throw new ForbiddenException();
    const visit = await this.db.visit.findFirst({ where: { id, organizationId: o, branchId: b } });
    if (!visit) throw new NotFoundException();
    mentalAccess(visit.mentalHealth, a.member.role.permissions, !!permission);
    if (visit.mentalHealth)
      throw new ForbiddenException(
        'السجل مقيّد؛ الإرسال إلى جهة أخرى غير متاح لهذا النوع من السجلات.',
      );
    return { a, visit };
  }
  @Get() async list(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
  ) {
    await this.source(r, o, b, id);
    return this.db.$transaction(async (tx) => {
      const rows = await tx.systemTransfer.findMany({
          where: { sourceOrgId: o, sourceBranchId: b, visitId: id },
          orderBy: { createdAt: 'desc' },
        }),
        names = await transferNames(tx, rows);
      return rows.map((row) => publicTransfer(row, names(row), true));
    });
  }
  @Get('connections') async connections(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
  ) {
    await this.source(r, o, b, id);
    const rows = await this.db.systemConnection.findMany({
      where: { sourceOrgId: o, sourceBranchId: b, active: true },
    });
    const branches = await this.db.branch.findMany({
      where: { id: { in: rows.map((c) => c.targetBranchId) } },
      include: { organization: { select: { name: true } } },
    });
    return rows.map((c) => ({
      id: c.id,
      kind: c.kind,
      specialty: c.specialty,
      targetName:
        branches.find((v) => v.id === c.targetBranchId)!.organization.name +
        ' — ' +
        branches.find((v) => v.id === c.targetBranchId)!.name,
    }));
  }
  @Post() async send(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
    @Body() body: unknown,
  ) {
    const v = parse(c.transferSend, body),
      { a, visit } = await this.source(
        r,
        o,
        b,
        id,
        v.prescription ? 'prescriptions.manage' : 'orders.manage',
      );
    if (!v.prescription && !a.member.role.permissions.includes('orders.dispatch'))
      throw new ForbiddenException();
    const initial = await this.db.systemConnection.findFirst({
      where: { id: v.connectionId, sourceOrgId: o, sourceBranchId: b },
    });
    if (!initial) throw new NotFoundException();
    const hash = transferHash(v);
    return lockConnections(this.db, [b, initial.targetBranchId], async (tx) => {
      const prior = await tx.systemTransfer.findUnique({
        where: { sourceBranchId_requestKey: { sourceBranchId: b, requestKey: v.requestKey } },
      });
      if (prior) {
        if (prior.requestHash !== hash || prior.visitId !== id) throw new ConflictException();
        return { id: prior.id, reference: prior.reference };
      }
      const conn = await activeConnection(tx, initial.id);
      const current = await tx.visit.findUniqueOrThrow({ where: { id } });
      if (current.mentalHealth) throw new ForbiddenException();
      const patient = await tx.patient.findFirstOrThrow({
        where: { id: visit.patientId, organizationId: o, branchId: b },
      });
      const payload: any = {
        patient: {
          name: patient.name,
          sex: patient.sex,
          ageValue: patient.ageValue,
          ageUnit: patient.ageUnit,
        },
        doctorName: visit.doctorName,
      };
      let prescriptionId: string | undefined;
      if (v.prescription) {
        if (conn.kind !== 'pharmacy')
          throw new ConflictException('اختر صيدلية مرتبطة لإرسال الوصفة.');
        const rx = await tx.clinicPrescription.findUnique({ where: { visitId: id } });
        const latest =
          rx &&
          (await tx.clinicPrescriptionChange.findFirst({
            where: { prescriptionId: rx.id },
            orderBy: { sequence: 'desc' },
          }));
        if (
          !rx?.finalizedAt ||
          !current.completedAt ||
          (latest?.sequence || rx.revision) !== v.revision
        )
          throw new ConflictException('أكمل الزيارة واحفظ آخر إصدار من الوصفة قبل الإرسال.');
        payload.items = parse(
          prescriptionItems,
          latest?.kind === 'correction' ? latest.items : rx.items,
        );
        payload.legacyText = rx.legacyText;
        if (!payload.items.length && !payload.legacyText.trim())
          throw new ConflictException('الوصفة فارغة.');
        prescriptionId = rx.id;
        if (
          await tx.systemTransfer.count({
            where: {
              prescriptionId: rx.id,
              sourceRevision: v.revision,
              status: { notIn: ['rejected', 'cancelled'] },
            },
          })
        )
          throw new ConflictException('هذا الإصدار من الوصفة مرسل سابقاً. راجع التحويل القائم.');
      } else {
        const order = await tx.clinicalOrder.findFirst({
          where: {
            id: v.orderId,
            organizationId: o,
            branchId: b,
            visitId: id,
            patientId: visit.patientId,
          },
        });
        if (!order) throw new NotFoundException();
        const specialty =
          order.kind === 'lab'
            ? 'pathology'
            : ['xray', 'ultrasound', 'ct', 'mri'].includes(order.kind)
              ? 'radiology'
              : order.kind === 'other'
                ? conn.specialty
                : null;
        if (
          conn.kind !== 'lab' ||
          !specialty ||
          conn.specialty !== specialty ||
          order.revision !== v.revision
        )
          throw new ConflictException('اختصاص الجهة لا يطابق الفحص أو تغيّر الطلب.');
        if (
          await tx.systemTransfer.count({
            where: { orderId: order.id, status: { notIn: ['rejected', 'cancelled'] } },
          })
        )
          throw new ConflictException('هذا الطلب مرسل سابقاً.');
        payload.order = { kind: order.kind, title: order.title, details: order.details };
        await orderDispatched(tx, visit, order.id, a.user, v.requestKey, hash);
      }
      const row = await tx.systemTransfer.create({
        data: {
          sourceOrgId: o,
          sourceBranchId: b,
          targetOrgId: conn.targetOrgId,
          targetBranchId: conn.targetBranchId,
          connectionId: conn.id,
          patientId: visit.patientId,
          visitId: id,
          orderId: v.orderId,
          prescriptionId,
          sourceRevision: v.revision,
          reference: transferReference(),
          kind: conn.kind,
          specialty: conn.specialty,
          payload: asJson(payload),
          requestKey: v.requestKey,
          requestHash: hash,
          createdBy: a.user.id,
        },
      });
      await transferEvent(tx, row, a.user, v.requestKey, hash, 'sent');
      return { id: row.id, reference: row.reference };
    });
  }
  @Post(':transfer/cancel') async cancel(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
    @Param('transfer') transfer: string,
    @Body() body: unknown,
  ) {
    const { a } = await this.source(r, o, b, id),
      v = parse(c.transferAction, body);
    parse(z.uuid(), transfer);
    const initial = await this.db.systemTransfer.findFirst({
      where: { id: transfer, sourceOrgId: o, sourceBranchId: b, visitId: id },
    });
    if (!initial) throw new NotFoundException();
    if (
      !a.member.role.permissions.includes(
        initial.kind === 'lab' ? 'orders.manage' : 'prescriptions.manage',
      )
    )
      throw new ForbiddenException();
    const hash = transferHash({ action: 'cancel', ...v });
    return lockConnections(this.db, [b, initial.targetBranchId], async (tx) => {
      const row = await tx.systemTransfer.findUniqueOrThrow({ where: { id: transfer } });
      if (await replayTransfer(tx, row, v.requestKey, hash)) return { ok: true };
      await transferVisit(tx, row);
      if (row.version !== v.version || !['sent', 'accepted'].includes(row.status))
        throw new ConflictException('التحويل مستلم أو مكتمل. لا يمكن إلغاؤه بهذه الخطوة.');
      await tx.systemTransfer.update({
        where: { id: transfer },
        data: { status: 'cancelled', version: { increment: 1 } },
      });
      await transferEvent(tx, row, a.user, v.requestKey, hash, 'cancelled');
      return { ok: true };
    });
  }
}
