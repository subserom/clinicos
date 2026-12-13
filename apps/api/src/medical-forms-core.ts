import { ar, en, type TranslationKey } from '../../../packages/localization/src';
import { specialtyTemplates } from '../../../packages/contracts/src/specialty-templates';
import { mentalAccess } from './medical-privacy';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, type Visit } from '@prisma/client';
import {
  medicalFormSchema,
  valuesSchema,
  generalMedicalForm,
  generalTemplateId,
  generalVersionId,
  legacyKeys,
  type MedicalFormDefinition,
  type MedicalValues,
} from '../../../packages/contracts/src/medical-forms';
type Tx = Prisma.TransactionClient;
export const asJson = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export function checkedValues(definition: unknown, values: unknown, complete = false) {
  const schema = medicalFormSchema.safeParse(definition);
  if (!schema.success) throw new BadRequestException('Invalid medical form schema');
  const parsed = valuesSchema(schema.data, complete).safeParse(values);
  if (!parsed.success)
    throw new BadRequestException({
      code: 'FORM_VALUES',
      message: 'Invalid medical form answers',
      fields: parsed.error.issues.map((i) => i.path.join('.')),
    });
  return { definition: schema.data, values: parsed.data as MedicalValues };
}
export function legacyValues(
  visit: Pick<Visit, (typeof legacyKeys)[number]>,
  definition: MedicalFormDefinition = generalMedicalForm,
) {
  return Object.fromEntries(
    definition.fields.filter((f) => f.legacyKey).map((f) => [f.id, visit[f.legacyKey!]]),
  );
}
export async function specialtyMatches(
  tx: Tx,
  org: string,
  branch: string,
  specialty: string | null,
) {
  if (!specialty) return true;
  const [o, p] = await Promise.all([
    tx.organization.findUnique({ where: { id: org }, select: { specialty: true } }),
    tx.clinicProfile.findUnique({ where: { branchId: branch }, select: { specialty: true } }),
  ]);
  const configured = p?.specialty?.trim() || o?.specialty?.trim();
  const canonicalize = (value: string) => {
    const normalized = value.trim().toLowerCase();
    const known = specialtyTemplates.find(({ code, name }) =>
      [code, name, ar[code as TranslationKey], en[code as TranslationKey]].some(
        (alias) => alias?.toLowerCase() === normalized,
      ),
    );
    return known?.code || normalized;
  };
  return Boolean(configured && canonicalize(configured) === canonicalize(specialty));
}
export async function usableAssignment(
  tx: Tx,
  org: string,
  branch: string,
  id: string,
  userId: string,
  use: 'newVisit' | 'savedVisit' = 'newVisit',
) {
  const row = await tx.medicalFormAssignment.findFirst({
    where: { id, organizationId: org, branchId: branch, active: true },
    include: { version: { include: { template: true } } },
  });
  if (!row) throw new NotFoundException();
  if (
    (row.doctorId && row.doctorId !== userId) ||
    (use === 'newVisit' && !(await specialtyMatches(tx, org, branch, row.specialty)))
  )
    throw new ForbiddenException('Medical form assignment is not available');
  if (row.version.template.sensitivity === 'mental_health') {
    const member = await tx.membership.findUnique({
      where: { organizationId_userId: { organizationId: org, userId } },
      include: { role: true },
    });
    mentalAccess(true, member?.role.permissions || [], true);
  }
  if (row.version.status !== 'published') throw new ForbiddenException();
  return row;
}
export async function attachMedicalForm(
  tx: Tx,
  visit: Visit,
  assignmentId?: string,
  userId?: string,
  permissions: string[] = [],
) {
  let templateId = generalTemplateId,
    versionId = generalVersionId,
    definition = generalMedicalForm;
  if (assignmentId) {
    if (!userId || !permissions.includes('forms.use')) throw new ForbiddenException();
    const a = await usableAssignment(
      tx,
      visit.organizationId,
      visit.branchId,
      assignmentId,
      userId,
    );
    templateId = a.templateId;
    versionId = a.versionId;
    definition = medicalFormSchema.parse(a.version.definition);
  }
  mentalAccess(definition.confidentiality === 'mental_health', permissions, true);
  if (definition.confidentiality === 'mental_health')
    await tx.visit.update({ where: { id: visit.id }, data: { mentalHealth: true } });
  const values = legacyValues(visit, definition);
  return tx.visitMedicalForm.create({
    data: {
      organizationId: visit.organizationId,
      branchId: visit.branchId,
      visitId: visit.id,
      templateId,
      versionId,
      assignmentId: assignmentId || null,
      definitionSnapshot: asJson(definition),
      values: asJson(values),
      updatedBy: userId,
    },
  });
}
export async function validateFormAttachments(
  tx: Tx,
  visit: Visit,
  definition: MedicalFormDefinition,
  values: MedicalValues,
) {
  for (const field of definition.fields)
    if (field.type === 'attachment' && values[field.id]) {
      if (
        !(await tx.clinicalAttachment.count({
          where: {
            id: String(values[field.id]),
            organizationId: visit.organizationId,
            branchId: visit.branchId,
            patientId: visit.patientId,
          },
        }))
      )
        throw new BadRequestException('Invalid attachment reference');
    }
  for (const f of definition.fields)
    if (f.type === 'image_pair' && values[f.id]) {
      const pair = values[f.id] as { beforeId: string | null; afterId: string | null };
      for (const id of [pair.beforeId, pair.afterId].filter(Boolean))
        if (
          !(await tx.clinicalAttachment.count({
            where: {
              id: id!,
              organizationId: visit.organizationId,
              branchId: visit.branchId,
              patientId: visit.patientId,
              mime: { in: ['image/png', 'image/jpeg'] },
            },
          }))
        )
          throw new BadRequestException('Invalid private image reference');
    }
}

export async function defaultMedicalAssignment(
  tx: Tx,
  org: string,
  branch: string,
  userId: string,
) {
  const preference = await tx.medicalFormPreference.findUnique({
    where: { userId_branchId: { userId, branchId: branch } },
  });
  if (preference) {
    if (!preference.assignmentId) return undefined;
    try {
      return (await usableAssignment(tx, org, branch, preference.assignmentId, userId)).id;
    } catch (error) {
      if (!(error instanceof ForbiddenException || error instanceof NotFoundException)) throw error;
    }
  }
  const assignments = await tx.medicalFormAssignment.findMany({
    where: {
      organizationId: org,
      branchId: branch,
      active: true,
      OR: [{ doctorId: userId }, { doctorId: null }],
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });
  for (const row of [
    ...assignments.filter((a) => a.doctorId),
    ...assignments.filter((a) => !a.doctorId),
  ]) {
    try {
      return (await usableAssignment(tx, org, branch, row.id, userId)).id;
    } catch (error) {
      if (!(error instanceof ForbiddenException || error instanceof NotFoundException)) throw error;
    }
  }
}

export async function syncMedicalForm(
  tx: Tx,
  visit: Visit,
  userId?: string,
  permissions: string[] = [],
  answers?: Record<string, unknown>,
) {
  mentalAccess(visit.mentalHealth, permissions, true);
  const current = await tx.visitMedicalForm.findUnique({ where: { visitId: visit.id } });
  if (answers && (!current || !userId || !permissions.includes('forms.use')))
    throw new ForbiddenException();
  if (!current) return attachMedicalForm(tx, visit);
  if (current.templateId !== generalTemplateId) {
    if (!userId || !permissions.includes('forms.use')) throw new ForbiddenException();
    if (current.assignmentId)
      await usableAssignment(
        tx,
        visit.organizationId,
        visit.branchId,
        current.assignmentId,
        userId,
        'savedVisit',
      );
  }
  const definition = medicalFormSchema.parse(current.definitionSnapshot);
  const extra = answers ? checkedValues(definition, answers).values : {};
  const { values } = checkedValues(definition, {
    ...(current.values as MedicalValues),
    ...extra,
    ...legacyValues(visit, definition),
  });
  if (answers) await validateFormAttachments(tx, visit, definition, values);
  if (JSON.stringify(values) !== JSON.stringify(current.values))
    await tx.visitMedicalForm.update({
      where: { id: current.id },
      data: { values: asJson(values), revision: { increment: 1 } },
    });
  return current;
}
export async function validateMedicalCompletion(
  tx: Tx,
  visit: Visit,
  userId: string,
  permissions: string[],
) {
  mentalAccess(visit.mentalHealth, permissions, true);
  const f = await tx.visitMedicalForm.findUnique({ where: { visitId: visit.id } });
  if (!f) {
    await attachMedicalForm(tx, visit);
    return false;
  }
  const custom = f.templateId !== generalTemplateId;
  if (custom) {
    if (!permissions.includes('forms.use')) throw new ForbiddenException();
    if (f.assignmentId)
      await usableAssignment(tx, visit.organizationId, visit.branchId, f.assignmentId, userId, 'savedVisit');
  }
  const { values } = checkedValues(f.definitionSnapshot, f.values, true);
  return (
    custom &&
    Object.values(values).some((v) => v != null && v !== '' && (!Array.isArray(v) || v.length > 0))
  );
}
