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
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import {
  vetDoseInput,
  vetExamChange,
  vetExamRequest,
  vetExamResult,
  vetPrescriptionApprove,
  vetPrescriptionReopen,
  vetPrescriptionSave,
} from '../../../packages/contracts/src/vet-diagnostics';
import { vetBranchScope, type VetBranchScope } from './vet-animals';
import { audit, ClinicService, parse } from './service';

type Tx = Prisma.TransactionClient;
const branchKey = ({ organizationId, branchId }: VetBranchScope) => ({ organizationId, branchId });
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const testKey = (name: string) => name.normalize('NFKC').trim().toLocaleLowerCase('en');
const transition = {
  process: { from: ['requested'], to: 'processing' },
  receive: { from: ['requested', 'processing'], to: 'received' },
  review: { from: ['received'], to: 'reviewed' },
  cancel: { from: ['requested', 'processing'], to: 'cancelled' },
};
const withBatch = {
  batch: { select: { details: true, doctorId: true } },
} satisfies Prisma.VetExamInclude;
type Exam = Prisma.VetExamGetPayload<{ include: typeof withBatch }>;
function output(exam: Exam) {
  const { batch, organizationId, branchId, normalizedTest, ...row } = exam;
  return { ...row, details: batch.details, doctorId: batch.doctorId };
}

@Controller('api/vet/:org/branches/:branch')
export class VetDiagnosticsController {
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
  private async transact<T>(s: VetBranchScope, work: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      const scope = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Branch"
        WHERE id=${s.branchId}::uuid AND "organizationId"=${s.organizationId}::uuid AND "clinicActive" FOR UPDATE`;
      if (!scope.length) throw new NotFoundException();
      return work(tx);
    });
  }
  private doctor(s: VetBranchScope, id: string) {
    if (s.userId !== id && !s.permissions.includes('settings.manage'))
      throw new ForbiddenException();
  }
  private async visit(tx: Tx, s: VetBranchScope, id: string) {
    const visit = await tx.vetVisit.findFirst({
      where: { ...branchKey(s), id },
      include: {
        appointment: {
          include: {
            animal: { select: { animalName: true, animalNumber: true, species: true } },
            owner: { select: { fullName: true } },
            profile: { include: { branch: { select: { name: true } } } },
          },
        },
        doctor: { select: { name: true } },
        weightRecord: true,
      },
    });
    if (!visit) throw new NotFoundException();
    return visit;
  }

  @Get('visits/:id/exams') async exams(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
  ) {
    const s = await this.scope(req, org, branch);
    const id = parse(z.uuid(), raw);
    await this.visit(this.db, s, id);
    return (
      await this.db.vetExam.findMany({
        where: { ...branchKey(s), visitId: id },
        include: withBatch,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 150,
      })
    ).map(output);
  }

  @Post('exams') async requestExams(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, true);
    const { requestKey, visitId, tests, ...details } = parse(vetExamRequest, raw);
    const requestHash = hash({ visitId, tests, details });
    const scope = branchKey(s);
    return this.transact(s, async (tx) => {
      const visit = await this.visit(tx, s, visitId);
      this.doctor(s, visit.doctorId);
      const previous = await tx.vetExamBatch.findFirst({ where: { ...scope, requestKey } });
      if (previous) {
        if (previous.requestHash !== requestHash) throw new ConflictException();
        return { id: previous.id };
      }
      const codes = tests.map(testKey);
      if (
        new Set(codes).size !== codes.length ||
        (await tx.vetExam.count({
          where: {
            ...scope,
            visitId,
            normalizedTest: { in: codes },
            status: { in: ['requested', 'processing'] },
          },
        }))
      )
        throw new ConflictException();
      const batch = await tx.vetExamBatch.create({
        data: {
          ...scope,
          animalId: visit.animalId,
          visitId,
          doctorId: visit.doctorId,
          orderedBy: s.userId,
          requestKey,
          requestHash,
          details,
        },
      });
      await tx.vetExam.createMany({
        data: tests.map((test, index) => ({
          ...scope,
          batchId: batch.id,
          animalId: visit.animalId,
          visitId,
          test,
          normalizedTest: codes[index],
        })),
      });
      await audit(tx, org, s.userId, 'vet.exams.requested', batch.id, { branchId: branch });
      return { id: batch.id };
    });
  }

  @Patch('exams/:id') async updateExam(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, true);
    const id = parse(z.uuid(), rawId),
      input = parse(vetExamChange, raw);
    const scope = branchKey(s);
    return this.transact(s, async (tx) => {
      const row = await tx.vetExam.findFirst({ where: { ...scope, id }, include: withBatch });
      if (!row) throw new NotFoundException();
      this.doctor(s, row.batch.doctorId);
      const requestHash = hash(input);
      const prior = await tx.vetExamEvent.findFirst({
        where: { ...scope, examId: id, requestKey: input.requestKey },
      });
      if (prior) {
        if (prior.requestHash !== requestHash) throw new ConflictException();
        return output(row);
      }
      const flow = transition[input.action];
      if (row.version !== input.version || !flow.from.includes(row.status))
        throw new ConflictException();
      if (input.action === 'receive') {
        if (input.result.reportDay > baghdadDay()) throw new BadRequestException();
        if (
          input.result.attachments.length &&
          (await tx.animalAttachment.count({
            where: {
              ...scope,
              animalId: row.animalId,
              id: { in: input.result.attachments },
              removedAt: null,
              OR: [{ mime: 'application/pdf' }, { mime: { startsWith: 'image/' } }],
            },
          })) !== input.result.attachments.length
        )
          throw new BadRequestException();
      }
      const changed = await tx.vetExam.update({
        where: { id },
        include: withBatch,
        data: {
          status: flow.to,
          version: { increment: 1 },
          ...(input.action === 'receive'
            ? { result: input.result, receivedAt: new Date(), receivedBy: s.userId }
            : {}),
          ...(input.action === 'review' ? { reviewedAt: new Date(), reviewedBy: s.userId } : {}),
        },
      });
      await tx.vetExamEvent.create({
        data: {
          ...scope,
          examId: id,
          version: changed.version,
          action: input.action,
          actorId: s.userId,
          requestKey: input.requestKey,
          requestHash,
          snapshot: {
            status: changed.status,
            ...(input.action === 'receive' ? { result: input.result } : {}),
          },
        },
      });
      await audit(tx, org, s.userId, 'vet.exams.' + input.action, id, { branchId: branch });
      return output(changed);
    });
  }

  @Get('exams/:id/comparable') async comparable(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
  ) {
    const s = await this.scope(req, org, branch),
      id = parse(z.uuid(), raw);
    const scope = branchKey(s);
    const current = await this.db.vetExam.findFirst({ where: { ...scope, id } });
    if (!current) throw new NotFoundException();
    const measured = vetExamResult.safeParse(current.result);
    if (!measured.success || !measured.data.measurements.length || !current.receivedAt) return [];
    const comparable = await this.db.vetExam.findMany({
      where: {
        ...scope,
        animalId: current.animalId,
        normalizedTest: current.normalizedTest,
        receivedAt: { lt: current.receivedAt },
        status: { in: ['received', 'reviewed'] },
      },
      select: { id: true, result: true },
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
      take: 20,
    });
    const names = new Map(measured.data.measurements.map((item) => [testKey(item.name), item]));
    const previous = [];
    for (const candidate of comparable) {
      const parsed = vetExamResult.safeParse(candidate.result);
      if (!parsed.success) continue;
      for (const item of parsed.data.measurements) {
        const currentItem = names.get(testKey(item.name));
        if (!currentItem || currentItem.unit !== item.unit) continue;
        previous.push({
          examId: candidate.id,
          reportDay: parsed.data.reportDay,
          name: currentItem.name,
          unit: item.unit,
          previous: item.value,
          current: currentItem.value,
        });
        names.delete(testKey(item.name));
      }
      if (!names.size) break;
    }
    return previous;
  }

  @Get('exam-notices') async notices(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
  ) {
    const s = await this.scope(req, org, branch, true);
    const where = {
      ...branchKey(s),
      status: 'received',
      ...(s.permissions.includes('settings.manage') ? {} : { batch: { doctorId: s.userId } }),
    };
    const [count, visits] = await this.db.$transaction([
      this.db.vetExam.count({ where }),
      this.db.vetExam.findMany({
        where,
        take: 150,
        orderBy: { receivedAt: 'desc' },
        select: {
          id: true,
          visitId: true,
          test: true,
          batch: {
            select: {
              visit: {
                select: {
                  appointment: {
                    select: {
                      animal: {
                        select: {
                          animalName: true,
                          animalNumber: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ]);
    return {
      count,
      visitIds: [...new Set(visits.map((visit) => visit.visitId))],
      rows: visits.map(({ id, visitId, test, batch }) => ({
        id,
        visitId,
        test,
        animal: batch.visit.appointment.animal,
      })),
    };
  }

  @Get('visits/:id/prescription') async prescription(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') raw: string,
  ) {
    const s = await this.scope(req, org, branch),
      id = parse(z.uuid(), raw);
    await this.visit(this.db, s, id);
    const row = await this.db.vetPrescription.findFirst({
      where: { ...branchKey(s), visitId: id },
      include: { revisions: { orderBy: { version: 'desc' }, take: 25 } },
    });
    return row ?? { version: 0, status: 'draft', draft: null, revisions: [] };
  }

  @Patch('visits/:id/prescription') async savePrescription(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, true),
      id = parse(z.uuid(), rawId);
    const { version, requestKey, ...draft } = parse(vetPrescriptionSave, raw);
    const requestHash = hash(draft);
    const scope = branchKey(s);
    return this.transact(s, async (tx) => {
      const visit = await this.visit(tx, s, id);
      this.doctor(s, visit.doctorId);
      if (
        draft.lines.some(
          (line) => line.withdrawal && Date.parse(line.withdrawal.lastGivenAt) > Date.now(),
        )
      )
        throw new BadRequestException();
      const row = await tx.vetPrescription.findFirst({ where: { ...scope, visitId: id } });
      if (row?.lastRequestKey === requestKey) {
        if (row.lastRequestHash !== requestHash) throw new ConflictException();
        return row;
      }
      if ((!row && version !== 0) || (row && (version !== row.version || row.status !== 'draft')))
        throw new ConflictException();
      return row
        ? tx.vetPrescription.update({
            where: { id: row.id },
            data: {
              draft,
              lastRequestKey: requestKey,
              lastRequestHash: requestHash,
              version: { increment: 1 },
            },
          })
        : tx.vetPrescription.create({
            data: {
              ...scope,
              visitId: id,
              animalId: visit.animalId,
              version: 1,
              draft,
              lastRequestKey: requestKey,
              lastRequestHash: requestHash,
            },
          });
    });
  }

  @Post('visits/:id/prescription/approve') async approve(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, true),
      id = parse(z.uuid(), rawId);
    const input = parse(vetPrescriptionApprove, raw);
    const scope = branchKey(s);
    return this.transact(s, async (tx) => {
      const visit = await this.visit(tx, s, id);
      this.doctor(s, visit.doctorId);
      const row = await tx.vetPrescription.findFirst({ where: { ...scope, visitId: id } });
      if (!row) throw new NotFoundException();
      const requestHash = hash({ ...input, action: 'approve' });
      if (row.lastRequestKey === input.requestKey) {
        if (row.lastRequestHash !== requestHash) throw new ConflictException();
        return row;
      }
      if (row.version !== input.version || row.status !== 'draft') throw new ConflictException();
      const weight =
        visit.weightRecord ??
        (await tx.animalWeightRecord.findFirst({
          where: { ...scope, animalId: visit.animalId, correctedBy: null },
          orderBy: [{ measurementDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        }));
      const draft = vetPrescriptionSave.omit({ requestKey: true, version: true }).parse(row.draft);
      const treatment = draft.lines.map((line) => ({
        ...line,
        withdrawalEnds: line.withdrawal
          ? Object.fromEntries(
              (['milk', 'meat', 'eggs'] as const).flatMap((kind) => {
                const interval = line.withdrawal?.[kind];
                if (!interval || !line.withdrawal) return [];
                return [
                  [
                    kind,
                    new Date(
                      Date.parse(line.withdrawal.lastGivenAt) +
                        interval.duration * (interval.unit === 'days' ? 86400000 : 3600000),
                    ).toISOString(),
                  ],
                ];
              }),
            )
          : {},
      }));
      await tx.vetPrescriptionRevision.create({
        data: {
          ...scope,
          prescriptionId: row.id,
          version: row.version + 1,
          doctorId: s.userId,
          reason: row.correctionReason,
          snapshot: {
            lines: treatment,
            instructions: draft.instructions,
            clinic: visit.appointment.profile.branch.name,
            animal: visit.appointment.animal,
            owner: visit.appointment.owner.fullName,
            veterinarian: visit.doctor.name,
            weight: weight
              ? {
                  id: weight.id,
                  value: weight.weight.toString(),
                  unit: weight.unit,
                  day: weight.measurementDate,
                }
              : null,
          },
        },
      });
      await audit(tx, org, s.userId, 'vet.prescription.approved', row.id, { branchId: branch });
      return tx.vetPrescription.update({
        where: { id: row.id },
        data: {
          status: 'approved',
          version: { increment: 1 },
          lastRequestKey: input.requestKey,
          lastRequestHash: requestHash,
        },
      });
    });
  }

  @Post('visits/:id/prescription/correct') async reopen(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') rawId: string,
    @Body() raw: unknown,
  ) {
    const s = await this.scope(req, org, branch, true),
      id = parse(z.uuid(), rawId);
    const input = parse(vetPrescriptionReopen, raw);
    const scope = branchKey(s);
    return this.transact(s, async (tx) => {
      const visit = await this.visit(tx, s, id);
      this.doctor(s, visit.doctorId);
      const row = await tx.vetPrescription.findFirst({ where: { ...scope, visitId: id } });
      if (!row) throw new NotFoundException();
      const requestHash = hash({ ...input, action: 'correct' });
      if (row.lastRequestKey === input.requestKey) {
        if (row.lastRequestHash !== requestHash) throw new ConflictException();
        return row;
      }
      if (row.version !== input.version || row.status !== 'approved') throw new ConflictException();
      await audit(tx, org, s.userId, 'vet.prescription.correction_opened', row.id, {
        branchId: branch,
      });
      return tx.vetPrescription.update({
        where: { id: row.id },
        data: {
          status: 'draft',
          correctionReason: input.reason,
          version: { increment: 1 },
          lastRequestKey: input.requestKey,
          lastRequestHash: requestHash,
        },
      });
    });
  }

  @Post('dose-calculation') async calculation(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() raw: unknown,
  ) {
    await this.scope(req, org, branch, true);
    const input = parse(vetDoseInput, raw);
    const kg = new Prisma.Decimal(input.weight).div(input.weightUnit === 'g' ? 1000 : 1);
    const total = kg.mul(input.perKg);
    const daily = input.inputBasis === 'perDay' ? total : total.mul(input.dosesPerDay);
    return {
      weightKg: kg.toString(),
      doseUnit: input.doseUnit,
      perDose: daily.div(input.dosesPerDay).toDecimalPlaces(8).toString(),
      daily: daily.toDecimalPlaces(8).toString(),
    };
  }
}
