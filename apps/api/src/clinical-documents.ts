import {
  Body,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Req,
  Inject,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Prisma, Visit, ClinicalOrder } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ClinicalService } from './clinic-service';
import { audit, parse } from './service';
import { mentalAccess } from './medical-privacy';
import { asJson } from './medical-forms-core';
import { prescriptionContext } from './clinical-documents-core';
import * as c from '../../../packages/contracts/src/clinical-documents';
type Tx = Prisma.TransactionClient;
const hash = (v: unknown) => createHash('sha256').update(c.stableJson(v)).digest('hex');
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
      (await this.db.organization.findUnique({ where: { id: o }, select: { system: true } }))
        ?.system !== 'ClinicOS' ||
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
  @Get('prescription/print') async print(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('visit') id: string,
  ) {
    const data = await this.prescription(r, o, b, id);
    await audit(
      this.db,
      o,
      (await this.scope(r, o, b, id)).a.user.id,
      'prescription.print.viewed',
      id,
      { branchId: b },
    );
    return data;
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
  ) {
    const { v } = await this.scope(r, o, b, id);
    const rows = await this.db.clinicalOrder.findMany({
      where: scopeFields(v),
      orderBy: { createdAt: 'desc' },
    });
    const result = [];
    for (const row of rows)
      result.push({
        ...row,
        results: await this.db.clinicalOrderResult.findMany({
          where: { ...scopeFields(v), orderId: row.id },
          orderBy: { createdAt: 'asc' },
        }),
        events: await this.db.clinicalOrderEvent.findMany({
          where: { ...scopeFields(v), orderId: row.id },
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
