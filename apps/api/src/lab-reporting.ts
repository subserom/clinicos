import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { SpecialistController } from './specialist-controller';
import type { SpecialistActor } from './pharmacy-core';
import { audit, parse } from './service';
import { digest } from './security';
import {
  labRequestSchema,
  labDetailsSchema,
  labFields,
} from '../../../packages/contracts/src/specialist';
import { labDefinition, type LabSnapshot } from '../../../packages/contracts/src/laboratory';
import { valuesSchema } from '../../../packages/contracts/src/medical-forms';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
export const redactLabReport = (s: SpecialistActor, row: any) =>
  s.can('lab.results') || s.can('lab.approve')
    ? row
    : { ...row, details: {}, templateSnapshot: null, resultValues: {} };
const canonical = (v: unknown): string =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)))
      : x,
  );
export class LabReporting {
  constructor(private access: SpecialistController) {}
  async create(s: SpecialistActor, body: unknown) {
    const v = parse(labRequestSchema, body),
      hash = digest(JSON.stringify(v));
    if (v.paid > v.price) throw new BadRequestException('Payment exceeds price');
    return this.access.locked(s.branchId, async (tx) => {
      const old = await tx.systemInvoice.findUnique({
        where: { branchId_requestKey: { branchId: s.branchId, requestKey: v.requestKey } },
      });
      if (old) {
        if (old.specialty !== s.specialty || old.requestHash !== hash)
          throw new ConflictException();
        return redactLabReport(
          s,
          await tx.labRequest.findUniqueOrThrow({ where: { invoiceId: old.id } }),
        );
      }
      let snapshot: LabSnapshot | undefined;
      if (v.serviceVersionId) {
        const version = await tx.labServiceVersion.findFirst({
          where: {
            id: v.serviceVersionId,
            organizationId: s.organizationId,
            branchId: s.branchId,
            specialty: s.specialty,
          },
        });
        if (!version) throw new NotFoundException();
        const service = await tx.labService.findFirstOrThrow({
          where: {
            id: version.serviceId,
            organizationId: s.organizationId,
            branchId: s.branchId,
            specialty: s.specialty,
          },
        });
        if (!service.active) throw new ConflictException('Service is archived');
        if (v.service !== version.name)
          throw new BadRequestException('Service does not match catalog version');
        snapshot = {
          versionId: version.id,
          serviceId: service.id,
          code: service.code,
          name: version.name,
          number: version.number,
          price: version.price,
          definition: parse(labDefinition, version.definition),
        };
      }
      if (v.appointmentId) {
        const a = await tx.labAppointment.findFirst({
          where: {
            id: v.appointmentId,
            organizationId: s.organizationId,
            branchId: s.branchId,
            specialty: s.specialty,
          },
        });
        if (
          !a ||
          a.status === 'cancelled' ||
          a.requestId ||
          a.serviceVersionId !== v.serviceVersionId ||
          a.reference !== v.reference
        )
          throw new ConflictException('Appointment no longer available');
      }
      const invoice = await tx.systemInvoice.create({
        data: {
          organizationId: s.organizationId,
          branchId: s.branchId,
          specialty: s.specialty,
          kind: 'lab',
          reference: 'LAB-' + randomUUID().slice(0, 8),
          total: v.price,
          day: baghdadDay(),
          lines: [{ name: v.service, quantity: 1, price: v.price }],
          requestKey: v.requestKey,
          requestHash: hash,
        },
      });
      const row = await tx.labRequest.create({
        data: {
          organizationId: s.organizationId,
          branchId: s.branchId,
          specialty: s.specialty!,
          invoiceId: invoice.id,
          reference: v.reference,
          service: v.service,
          ...(snapshot ? { templateSnapshot: snapshot as unknown as Prisma.InputJsonValue } : {}),
        },
      });
      if (v.paid)
        await tx.systemReceipt.create({
          data: {
            organizationId: s.organizationId,
            branchId: s.branchId,
            invoiceId: invoice.id,
            amount: v.paid,
            day: baghdadDay(),
            method: v.method || 'cash',
            actorId: s.user.id,
            requestKey: v.requestKey,
          },
        });
      if (v.appointmentId)
        await tx.labAppointment.update({
          where: { id: v.appointmentId },
          data: { requestId: row.id, status: 'arrived', version: { increment: 1 } },
        });
      await audit(tx, s.organizationId, s.user.id, 'lab.request.created', row.id, {
        branchId: s.branchId,
      });
      return redactLabReport(s, row);
    });
  }
  async update(s: SpecialistActor, id: string, body: unknown) {
    const v = parse(labDetailsSchema, body);
    return this.access.locked(s.branchId, async (tx) => {
      const row = await tx.labRequest.findFirst({
        where: {
          id,
          organizationId: s.organizationId,
          branchId: s.branchId,
          specialty: s.specialty,
        },
      });
      if (!row) throw new NotFoundException();
      if (row.version !== v.version) throw new ConflictException('STALE_VERSION');
      const transitions: Record<string, string[]> = {
        registered: ['registered', 'in_progress'],
        in_progress: ['in_progress', 'review'],
        review: ['review', 'in_progress', 'approved'],
        approved: ['delivered'],
        delivered: [],
      };
      if (!transitions[row.status].includes(v.status))
        throw new ConflictException('INVALID_TRANSITION');
      this.access.require(
        s,
        v.status === 'approved'
          ? 'lab.approve'
          : v.status === 'delivered'
            ? 'lab.requests'
            : 'lab.results',
      );
      const allowed = labFields[s.specialty as keyof typeof labFields].map((f) => f.key);
      if (Object.keys(v.details).some((k) => !allowed.includes(k)))
        throw new BadRequestException('Unknown specialty field');
      const clinical = s.can('lab.results') || s.can('lab.approve'),
        stored = row.resultValues as Record<string, unknown>;
      let resultValues = stored;
      if (row.status !== 'approved') {
        if (row.templateSnapshot) {
          const snapshot = row.templateSnapshot as unknown as LabSnapshot;
          resultValues = parse(
            valuesSchema(
              parse(labDefinition, snapshot.definition),
              ['review', 'approved'].includes(v.status),
            ),
            v.values || {},
          );
        } else if (v.values && Object.keys(v.values).length)
          throw new BadRequestException('Legacy report has no structured schema');
        if (
          row.status === 'review' &&
          v.status !== 'in_progress' &&
          (canonical(row.details) !== canonical(v.details) ||
            canonical(stored) !== canonical(resultValues))
        )
          throw new ConflictException('Report is locked');
        if (
          v.status === 'review' &&
          !Object.values(v.details).some(Boolean) &&
          !Object.values(resultValues).some((x) => x !== null && x !== '' && x !== undefined)
        )
          throw new BadRequestException('Empty report');
      } else if (
        (Object.keys(v.details).length && canonical(v.details) !== canonical(row.details)) ||
        (v.values && canonical(v.values) !== canonical(stored))
      )
        throw new ConflictException('Approved report is locked');
      const updated = await tx.labRequest.update({
        where: { id },
        data: {
          status: v.status,
          ...(row.status === 'approved'
            ? {}
            : { details: v.details, resultValues: resultValues as Prisma.InputJsonValue }),
          version: { increment: 1 },
          ...(v.status === 'approved' ? { approvedAt: new Date(), approvedBy: s.user.id } : {}),
        },
      });
      await audit(tx, s.organizationId, s.user.id, 'lab.request.' + v.status, id, {
        branchId: s.branchId,
      });
      return redactLabReport(s, updated);
    });
  }
}
