import { growthValue, type GrowthValue } from '../../../packages/contracts/src/specialty-fields';
import { bloodPoints, tracksBlood, tracksWeight, weightPoints, type SpecialtyTracking } from '../../../packages/contracts/src/specialty-tracking';
import { mentalAccess, mentalFilter } from './medical-privacy';
import {
  Body,
  Controller,
  Get,
  Post,
  Patch,
  Inject,
  Param,
  Req,
  Query,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ClinicalService } from './clinic-service';
import { audit, parse } from './service';
import * as c from '../../../packages/contracts/src/medical-forms';
import {
  asJson,
  checkedValues,
  legacyValues,
  validateFormAttachments,
  specialtyMatches,
  usableAssignment,
} from './medical-forms-core';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
type Tx = Prisma.TransactionClient;
@Controller('api/organizations/:org/clinic/:branch')
export class MedicalFormsController {
  constructor(@Inject(ClinicalService) private readonly clinical: ClinicalService) {}
  get db() {
    return this.clinical.db;
  }
  private async scope(req: Request, o: string, b: string, permission: string) {
    const a = await this.clinical.scope(req, o, b, 'clinical.manage');
    if (a.user.platformAdmin || !a.member.role.permissions.includes(permission))
      throw new ForbiddenException();
    return a;
  }
  private async locked<T>(branch: string, operation: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=(SELECT "organizationId" FROM "Branch" WHERE id=${branch}::uuid) FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "Branch" WHERE id=${branch}::uuid FOR UPDATE`;
        return operation(tx);
      },
      { maxWait: 10000, timeout: 15000 },
    );
  }
  private async template(tx: Tx, id: string, o: string, b: string) {
    parse(z.uuid(), id);
    const t = await tx.medicalFormTemplate.findFirst({
      where: { id, OR: [{ builtInKey: { not: null } }, { organizationId: o, branchId: b }] },
    });
    if (!t) throw new NotFoundException();
    return t;
  }
  private async editable(tx: Tx, id: string, o: string, b: string) {
    const t = await this.template(tx, id, o, b);
    if (t.builtInKey) throw new ForbiddenException('Built-in templates can only be cloned');
    return t;
  }
  private manages(a: Awaited<ReturnType<MedicalFormsController['scope']>>) {
    return (
      a.member.role.permissions.includes('forms.edit') ||
      a.member.role.permissions.includes('forms.publish')
    );
  }
  private async visible(
    tx: Tx,
    id: string,
    o: string,
    b: string,
    a: Awaited<ReturnType<MedicalFormsController['scope']>>,
  ) {
    const t = await this.template(tx, id, o, b);
    mentalAccess(t.sensitivity === 'mental_health', a.member.role.permissions);
    if (!t.builtInKey && !this.manages(a)) {
      const rows = await tx.medicalFormAssignment.findMany({
        where: {
          organizationId: o,
          branchId: b,
          templateId: id,
          active: true,
          OR: [{ doctorId: null }, { doctorId: a.user.id }],
        },
      });
      let allowed = false;
      for (const row of rows) if (await specialtyMatches(tx, o, b, row.specialty)) allowed = true;
      if (!allowed) throw new ForbiddenException();
    }
    return t;
  }
  @Get('medical-forms/preference') async preference(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
  ) {
    const a = await this.scope(r, o, b, 'forms.view');
    return (
      (await this.db.medicalFormPreference.findUnique({
        where: { userId_branchId: { userId: a.user.id, branchId: b } },
      })) || { assignmentId: null }
    );
  }
  @Patch('medical-forms/preference') async savePreference(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() body: unknown,
  ) {
    const a = await this.scope(r, o, b, 'forms.use');
    const v = parse(z.strictObject({ assignmentId: z.uuid().nullable() }), body);
    return this.locked(b, async (tx) => {
      if (v.assignmentId) await usableAssignment(tx, o, b, v.assignmentId, a.user.id);
      return tx.medicalFormPreference.upsert({
        where: { userId_branchId: { userId: a.user.id, branchId: b } },
        create: { userId: a.user.id, organizationId: o, branchId: b, ...v },
        update: v,
      });
    });
  }
  @Get('visits/:id/patient-history') async patientHistory(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('completed') onlyCompleted?: string,
  ) {
    const actor = await this.clinical.scope(r, o, b, 'clinical.manage');
    parse(z.uuid(), id);
    const p = parse(z.coerce.number().int().min(1).max(10000).default(1), page);
    const visit = await this.db.visit.findFirst({ where: { id, organizationId: o, branchId: b } });
    if (!visit) throw new NotFoundException();
    mentalAccess(visit.mentalHealth, actor.member.role.permissions);
    const where = {
      organizationId: o,
      branchId: b,
      patientId: visit.patientId,
      ...mentalFilter(actor.member.role.permissions),
      ...(onlyCompleted === '1'
        ? { completedAt: { not: null }, createdAt: { lt: visit.createdAt } }
        : {}),
    };
    return {
      total: await this.db.visit.count({ where }),
      page: p,
      rows: await this.db.visit.findMany({
        where,
        select: { id: true, createdAt: true, completedAt: true, diagnosis: true, doctorName: true },
        orderBy: { createdAt: 'desc' },
        skip: (p - 1) * 10,
        take: 10,
      }),
    };
  }
  @Get('medical-forms/templates') async templates(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
  ) {
    const a = await this.scope(r, o, b, 'forms.view');
    const rows = await this.db.medicalFormTemplate.findMany({
      where: { OR: [{ builtInKey: { not: null } }, { organizationId: o, branchId: b }] },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 100,
    });
    const result = [];
    for (const row of rows) {
      try {
        await this.visible(this.db, row.id, o, b, a);
        result.push(row);
      } catch (e) {
        if (!(e instanceof ForbiddenException)) throw e;
      }
    }
    return result;
  }
  @Post('medical-forms/templates') async create(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() body: unknown,
  ) {
    const a = await this.scope(r, o, b, 'forms.edit'),
      v = parse(c.templateCreateSchema, body);
    mentalAccess(v.definition.confidentiality === 'mental_health', a.member.role.permissions, true);
    return this.locked(b, async (tx) => {
      const t = await tx.medicalFormTemplate.create({
        data: {
          organizationId: o,
          branchId: b,
          name: v.name,
          createdBy: a.user.id,
          sensitivity:
            v.definition.confidentiality === 'mental_health' ? 'mental_health' : 'standard',
        },
      });
      const version = await tx.medicalFormVersion.create({
        data: {
          templateId: t.id,
          number: 1,
          definition: asJson(v.definition),
          createdBy: a.user.id,
        },
      });
      await audit(tx, o, a.user.id, 'medical_form.created', t.id, { branchId: b });
      return { ...t, version };
    });
  }
  @Post('medical-forms/templates/:id/clone') async clone(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const a = await this.scope(r, o, b, 'forms.edit'),
      v = parse(c.cloneTemplateSchema, body);
    return this.locked(b, async (tx) => {
      const source = await this.template(tx, id, o, b);
      mentalAccess(source.sensitivity === 'mental_health', a.member.role.permissions, true);
      const from = await tx.medicalFormVersion.findFirst({
        where: { id: v.versionId, templateId: id, status: 'published' },
      });
      if (!from) throw new NotFoundException();
      const t = await tx.medicalFormTemplate.create({
        data: {
          organizationId: o,
          branchId: b,
          name: v.name,
          createdBy: a.user.id,
          sensitivity: source.sensitivity,
          groupKey: source.groupKey,
          specialtyKey: source.specialtyKey,
        },
      });
      const version = await tx.medicalFormVersion.create({
        data: {
          templateId: t.id,
          number: 1,
          definition: asJson(parse(c.medicalFormSchema, from.definition)),
          createdBy: a.user.id,
        },
      });
      await audit(tx, o, a.user.id, 'medical_form.cloned', t.id, { branchId: b });
      return { ...t, version };
    });
  }
  @Get('medical-forms/templates/:id/versions') async versions(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
  ) {
    const a = await this.scope(r, o, b, 'forms.view');
    await this.visible(this.db, id, o, b, a);
    return this.db.medicalFormVersion.findMany({
      where: {
        templateId: id,
        ...(!this.manages(a) ? { status: 'published' } : {}),
      },
      orderBy: { number: 'desc' },
      take: 100,
    });
  }
  @Post('medical-forms/templates/:id/versions') async newVersion(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const a = await this.scope(r, o, b, 'forms.edit'),
      v = parse(c.newVersionSchema, body);
    return this.locked(b, async (tx) => {
      const t = await this.editable(tx, id, o, b);
      mentalAccess(t.sensitivity === 'mental_health', a.member.role.permissions, true);
      const from = await tx.medicalFormVersion.findFirst({
        where: { id: v.sourceVersionId, templateId: id, status: 'published' },
      });
      if (!from) throw new NotFoundException();
      const max = await tx.medicalFormVersion.aggregate({
        where: { templateId: id },
        _max: { number: true },
      });
      const row = await tx.medicalFormVersion.create({
        data: {
          templateId: id,
          number: (max._max.number || 0) + 1,
          definition: asJson(from.definition),
          createdBy: a.user.id,
        },
      });
      await audit(tx, o, a.user.id, 'medical_form.version.created', row.id, { branchId: b });
      return row;
    });
  }
  @Get('medical-forms/versions/:id') async version(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
  ) {
    const a = await this.scope(r, o, b, 'forms.view');
    parse(z.uuid(), id);
    const row = await this.db.medicalFormVersion.findUnique({ where: { id } });
    if (!row) throw new NotFoundException();
    await this.visible(this.db, row.templateId, o, b, a);
    if (row.status !== 'published' && !this.manages(a)) throw new ForbiddenException();
    return row;
  }
  @Patch('medical-forms/versions/:id') async edit(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const a = await this.scope(r, o, b, 'forms.edit'),
      v = parse(c.editVersionSchema, body);
    parse(z.uuid(), id);
    return this.locked(b, async (tx) => {
      const row = await tx.medicalFormVersion.findUnique({ where: { id } });
      if (!row) throw new NotFoundException();
      const t = await this.editable(tx, row.templateId, o, b);
      mentalAccess(t.sensitivity === 'mental_health', a.member.role.permissions, true);
      if (
        'definition' in v &&
        ((v.definition as c.MedicalFormDefinition).confidentiality === 'mental_health') !==
          (t.sensitivity === 'mental_health')
      )
        throw new BadRequestException('Template confidentiality is immutable');
      if (row.status !== 'draft' || row.revision !== v.revision)
        throw new ConflictException('Create a new version or reload the draft');
      const next = await tx.medicalFormVersion.update({
        where: { id },
        data: { definition: asJson(v.definition), revision: { increment: 1 } },
      });
      await audit(tx, o, a.user.id, 'medical_form.version.updated', id, { branchId: b });
      return next;
    });
  }
  @Post('medical-forms/versions/:id/publish') async publish(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const a = await this.scope(r, o, b, 'forms.publish'),
      v = parse(c.publishVersionSchema, body);
    parse(z.uuid(), id);
    return this.locked(b, async (tx) => {
      const row = await tx.medicalFormVersion.findUnique({ where: { id } });
      if (!row) throw new NotFoundException();
      const t = await this.editable(tx, row.templateId, o, b);
      mentalAccess(t.sensitivity === 'mental_health', a.member.role.permissions, true);
      if (
        'definition' in v &&
        ((v.definition as c.MedicalFormDefinition).confidentiality === 'mental_health') !==
          (t.sensitivity === 'mental_health')
      )
        throw new BadRequestException('Template confidentiality is immutable');
      if (row.status === 'published') return row;
      if (row.revision !== v.revision) throw new ConflictException();
      parse(c.medicalFormSchema, row.definition);
      const next = await tx.medicalFormVersion.update({
        where: { id },
        data: { status: 'published', publishedAt: new Date(), revision: { increment: 1 } },
      });
      await audit(tx, o, a.user.id, 'medical_form.version.published', id, { branchId: b });
      return next;
    });
  }
  private async assignmentValid(
    tx: Tx,
    o: string,
    b: string,
    v: { versionId: string; doctorId: string | null; specialty: string | null },
    permissions: string[],
  ) {
    const version = await tx.medicalFormVersion.findUnique({ where: { id: v.versionId } });
    if (!version) throw new NotFoundException();
    const t = await this.template(tx, version.templateId, o, b);
    mentalAccess(t.sensitivity === 'mental_health', permissions, true);
    if (version.status !== 'published')
      throw new ConflictException('Only published versions can be assigned');
    if (!(await specialtyMatches(tx, o, b, v.specialty)))
      throw new BadRequestException('Specialty must match the clinic');
    if (v.doctorId) {
      const m = await tx.membership.findUnique({
        where: { organizationId_userId: { organizationId: o, userId: v.doctorId } },
        include: { role: true, branches: true, user: true },
      });
      if (
        !m?.active ||
        !m.user.active ||
        m.user.platformAdmin ||
        !m.role.permissions.includes('clinical.manage') ||
        (!m.organizationWide && !m.branches.some((x) => x.branchId === b))
      )
        throw new BadRequestException('Doctor is not authorized for this clinic');
      mentalAccess(t.sensitivity === 'mental_health', m.role.permissions, true);
    }
    return version;
  }
  @Get('medical-forms/assignments') async assignments(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Query('available') available?: string,
  ) {
    const a = await this.scope(r, o, b, 'forms.view');
    const rows = await this.db.medicalFormAssignment.findMany({
      where: {
        organizationId: o,
        branchId: b,
        ...(available === '1' || !this.manages(a)
          ? { active: true, OR: [{ doctorId: null }, { doctorId: a.user.id }] }
          : {}),
      },
      include: {
        version: {
          select: { number: true, template: { select: { name: true, sensitivity: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const result = [];
    for (const row of rows)
      if (
        (row.version.template.sensitivity !== 'mental_health' ||
          (a.member.role.permissions.includes('clinical.mental.read') &&
            (available !== '1' || a.member.role.permissions.includes('clinical.mental.write')))) &&
        ((available !== '1' && this.manages(a)) ||
          (await specialtyMatches(this.db, o, b, row.specialty)))
      )
        result.push(row);
    return result;
  }
  @Post('medical-forms/assignments') async assign(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() body: unknown,
  ) {
    const a = await this.scope(r, o, b, 'forms.publish'),
      v = parse(c.assignmentSchema, body);
    return this.locked(b, async (tx) => {
      const version = await this.assignmentValid(tx, o, b, v, a.member.role.permissions);
      const row = await tx.medicalFormAssignment.create({
        data: { ...v, organizationId: o, branchId: b, templateId: version.templateId },
      });
      await audit(tx, o, a.user.id, 'medical_form.assigned', row.id, { branchId: b });
      return row;
    });
  }
  @Patch('medical-forms/assignments/:id') async assignmentEdit(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const a = await this.scope(r, o, b, 'forms.publish'),
      v = parse(c.updateAssignmentSchema, body);
    parse(z.uuid(), id);
    return this.locked(b, async (tx) => {
      const old = await tx.medicalFormAssignment.findFirst({
        where: { id, organizationId: o, branchId: b },
      });
      if (!old) throw new NotFoundException();
      if (old.revision !== v.revision) throw new ConflictException();
      const { revision, ...data } = v;
      const next = { ...old, ...data };
      const version = await this.assignmentValid(tx, o, b, next, a.member.role.permissions);
      if (version.templateId !== old.templateId)
        throw new BadRequestException('Assignment template is immutable');
      const row = await tx.medicalFormAssignment.update({
        where: { id },
        data: { ...data, revision: { increment: 1 } },
      });
      await audit(tx, o, a.user.id, 'medical_form.assignment.updated', id, { branchId: b });
      return row;
    });
  }
  @Get('visits/:id/medical-form') async answers(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
  ) {
    const actor = await this.scope(r, o, b, 'forms.view');
    parse(z.uuid(), id);
    const visit = await this.db.visit.findFirst({ where: { id, organizationId: o, branchId: b } });
    if (!visit) throw new NotFoundException();
    mentalAccess(visit.mentalHealth, actor.member.role.permissions);
    const row = await this.db.visitMedicalForm.findUnique({ where: { visitId: id } });
    const attachments = await this.db.clinicalAttachment.findMany({
      where: { organizationId: o, branchId: b, patientId: visit.patientId },
      select: { id: true, filename: true, mime: true },
      take: 100,
    });
    const growthHistory: GrowthValue = [];
    const definition = row && c.medicalFormSchema.parse(row.definitionSnapshot);
    const weight = definition && tracksWeight(definition);
    const blood = definition && tracksBlood(definition);
    const growth = definition && definition.fields.some((f) => f.type === 'growth_chart');
    const tracking: SpecialtyTracking | undefined = weight || blood
      ? { day: baghdadDay(visit.createdAt), visitId: visit.id,
          ...(weight ? { weights: [] } : {}), ...(blood ? { blood: [] } : {}) }
      : undefined;
    if (growth || tracking) {
      const previous = await this.db.visitMedicalForm.findMany({
        where: {
          organizationId: o,
          branchId: b,
          visit: {
            patientId: visit.patientId,
            completedAt: { lt: visit.completedAt ?? new Date() },
            createdAt: { lt: visit.createdAt },
            ...mentalFilter(actor.member.role.permissions),
          },
        },
        select: {
          definitionSnapshot: true,
          values: true,
          visit: { select: { id: true, createdAt: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      for (const old of previous) {
        const schema = c.medicalFormSchema.safeParse(old.definitionSnapshot);
        if (!schema.success) continue;
        const values = old.values as c.MedicalValues;
        if (growth) for (const f of schema.data.fields.filter((f) => f.type === 'growth_chart')) {
          const v = growthValue.safeParse(values[f.id]);
          if (v.success) growthHistory.push(...v.data);
        }
        tracking?.weights?.push(...weightPoints(
          schema.data, values, baghdadDay(old.visit.createdAt), old.visit.id,
        ));
        tracking?.blood?.push(...bloodPoints(schema.data, values, old.visit.id));
      }
    }
    if (tracking?.weights) tracking.weights = tracking.weights.slice(0, 100);
    if (tracking?.blood) tracking.blood = tracking.blood.slice(0, 1200);
    const legacyDefinition = row
      ? c.generalMedicalForm
      : parse(
          c.medicalFormSchema,
          (
            await this.db.medicalFormVersion.findUniqueOrThrow({
              where: { id: c.generalVersionId },
            })
          ).definition,
        );
    return {
      form: row || {
        id: null,
        visitId: id,
        templateId: c.generalTemplateId,
        versionId: c.generalVersionId,
        definitionSnapshot: legacyDefinition,
        values: legacyValues(visit, legacyDefinition),
        revision: 0,
      },
      growthHistory: growthHistory.slice(0, 100),
      tracking,
      visitVersion: visit.version,
      completed: !!visit.completedAt,
      legacy: !row,
      attachments: visit.mentalHealth
        ? []
        : attachments.map((f) => ({
            ...f,
            url: `/api/organizations/${o}/clinic/${b}/attachments/${f.id}`,
          })),
    };
  }
  @Patch('visits/:id/medical-form') async saveAnswers(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const a = await this.scope(r, o, b, 'forms.use'),
      v = parse(c.answerSchema, body);
    parse(z.uuid(), id);
    return this.locked(b, async (tx) => {
      const visit = await tx.visit.findFirst({ where: { id, organizationId: o, branchId: b } });
      if (!visit) throw new NotFoundException();
      mentalAccess(visit.mentalHealth, a.member.role.permissions, true);
      const form = await tx.visitMedicalForm.findUnique({ where: { visitId: id } });
      if (
        !form ||
        visit.completedAt ||
        visit.version !== v.visitVersion ||
        form.revision !== v.revision
      )
        throw new ConflictException('Form changed, completed or uses legacy compatibility; reload');
      if (form.assignmentId) await usableAssignment(tx, o, b, form.assignmentId, a.user.id, 'savedVisit');
      const patch = checkedValues(form.definitionSnapshot, v.values);
      const { definition, values } = checkedValues(form.definitionSnapshot, {
        ...(form.values as c.MedicalValues),
        ...patch.values,
      });
      await validateFormAttachments(tx, visit, definition, values);
      const legacy: Record<string, unknown> = {};
      for (const f of definition.fields)
        if (f.legacyKey)
          legacy[f.legacyKey] =
            f.legacyKey === 'followUpDay' ? values[f.id] || null : (values[f.id] ?? '');
      if (
        typeof legacy.followUpDay === 'string' &&
        legacy.followUpDay &&
        legacy.followUpDay < baghdadDay()
      )
        throw new BadRequestException('Follow-up date is in the past');
      const updated = await tx.visit.update({
        where: { id },
        data: { ...legacy, version: { increment: 1 } },
      });
      const saved = await tx.visitMedicalForm.update({
        where: { id: form.id },
        data: { values: asJson(values), revision: { increment: 1 }, updatedBy: a.user.id },
      });
      await audit(tx, o, a.user.id, 'medical_form.answers.updated', id, { branchId: b });
      return { form: saved, visitVersion: updated.version };
    });
  }
}
