import {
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
import type { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { z } from 'zod';
import {
  surgeryCreate,
  surgeryPatientQuery,
  surgeryQuery,
  surgeryUpdate,
} from '../../../packages/contracts/src/clinic-surgery';
import { ClinicalService } from './clinic-service';
import { audit, parse } from './service';
import { supportsSurgicalOperations } from './surgical-specialties';

const patient = { id: true, name: true, fileNumber: true } as const;
const record = {
  id: true,
  patient: { select: patient },
  title: true,
  day: true,
  time: true,
  notes: true,
  status: true,
  version: true,
} as const;

@Controller('api/organizations/:org/clinic/:branch/surgeries')
export class ClinicSurgeryController {
  constructor(@Inject(ClinicalService) private readonly clinical: ClinicalService) {}

  private async scope(req: Request, org: string, branch: string) {
    const actor = await this.clinical.scope(req, org, branch, 'clinical.manage');
    if (actor.user.platformAdmin || actor.system !== 'ClinicOS') throw new ForbiddenException();
    return actor;
  }

  private async checkSpecialty(tx: Prisma.TransactionClient, org: string, branch: string) {
    const site = await tx.branch.findFirst({
      where: { id: branch, organizationId: org, clinicActive: true },
      select: {
        name: true,
        clinicProfile: { select: { specialty: true } },
        organization: { select: { specialty: true } },
      },
    });
    if (
      !site ||
      !supportsSurgicalOperations(
        site.clinicProfile?.specialty,
        site.organization.specialty,
        site.name,
      )
    )
      throw new ForbiddenException();
  }

  @Get() async list(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() query: unknown,
  ) {
    await this.scope(req, org, branch);
    const db = this.clinical.db;
    await this.checkSpecialty(db, org, branch);
    const { page, ...filters } = parse(surgeryQuery, query);
    const pageSize = 20;
    const rows = await db.clinicSurgery.findMany({
      where: { organizationId: org, branchId: branch, ...filters },
      select: record,
      orderBy: [{ day: filters.day ? 'asc' : 'desc' }, { time: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize + 1,
    });
    return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
  }

  @Get('patients') async patients(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Query() query: unknown,
  ) {
    await this.scope(req, org, branch);
    const db = this.clinical.db;
    await this.checkSpecialty(db, org, branch);
    const { q } = parse(surgeryPatientQuery, query);
    const fileNumber = Number(
      q.replace(/[٠-٩۰-۹]/gu, (digit) =>
        String(digit.charCodeAt(0) - (digit <= '٩' ? 0x660 : 0x6f0)),
      ),
    );
    return db.patient.findMany({
      where: {
        organizationId: org,
        branchId: branch,
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          ...(Number.isInteger(fileNumber) && fileNumber > 0 && fileNumber <= 2147483647
            ? [{ fileNumber }]
            : []),
        ],
      },
      select: patient,
      orderBy: { fileNumber: 'desc' },
      take: 25,
    });
  }

  @Post() async create(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const actor = await this.scope(req, org, branch);
    const data = parse(surgeryCreate, body);
    return this.clinical.locked(branch, async (tx) => {
      await this.checkSpecialty(tx, org, branch);
      await this.clinical.patientIn(tx, branch, data.patientId);
      const prior = await tx.clinicSurgery.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
        select: record,
      });
      if (prior) {
        if (
          prior.patient.id !== data.patientId ||
          prior.title !== data.title ||
          prior.day !== data.day ||
          prior.time !== data.time ||
          prior.notes !== data.notes
        )
          throw new ConflictException('Retry key reused');
        return prior;
      }
      const surgery = await tx.clinicSurgery.create({
        data: { ...data, organizationId: org, branchId: branch },
        select: record,
      });
      await audit(tx, org, actor.user.id, 'clinic.surgery.created', surgery.id, {
        branchId: branch,
      });
      return surgery;
    });
  }

  @Patch(':id') async update(
    @Req() req: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.scope(req, org, branch);
    const { action, version, ...details } = parse(surgeryUpdate, body);
    const where = { id: parse(z.uuid(), id), organizationId: org, branchId: branch };
    return this.clinical.locked(branch, async (tx) => {
      await this.checkSpecialty(tx, org, branch);
      const prior = await tx.clinicSurgery.findFirst({ where, select: record });
      if (!prior) throw new NotFoundException();
      const status =
        action === 'edit' ? 'scheduled' : action === 'complete' ? 'completed' : 'cancelled';
      if (action !== 'edit' && prior.status === status && prior.version === version + 1)
        return prior;
      if (prior.status !== 'scheduled' || prior.version !== version) throw new ConflictException();
      const updated = await tx.clinicSurgery.update({
        where,
        data: { ...details, status, version: { increment: 1 } },
        select: record,
      });
      const event = action === 'edit' ? 'updated' : status;
      await audit(tx, org, actor.user.id, 'clinic.surgery.' + event, id, { branchId: branch });
      return updated;
    });
  }
}
