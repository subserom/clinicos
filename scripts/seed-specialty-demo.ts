import 'dotenv/config';
import { database } from '../apps/api/src/database';
import { createOrganization, audit } from '../apps/api/src/service';
import { asJson, checkedValues } from '../apps/api/src/medical-forms-core';
import {
  specialtyTemplates,
  specialtyPreviewValues,
} from '../packages/contracts/src/specialty-templates';
async function main() {
  const url = new URL(process.env.DATABASE_URL || '');
  if (
    process.env.NODE_ENV !== 'development' ||
    process.env.DEMO_SEED !== 'true' ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    !url.pathname.endsWith('_demo')
  )
    throw Error('Local synthetic _demo database and development/DEMO_SEED=true required');
  const db = database();
  try {
    const user = await db.user.findUniqueOrThrow({
      where: { username: process.env.SPECIALTY_DEMO_OWNER || '' },
    });
    if (!user.active || user.platformAdmin)
      throw Error('Choose an existing active non-platform clinic owner');
    const name = 'معاينة الاختصاصات — بيانات صناعية';
    const exists = await db.organization.findFirst({
      where: { name, memberships: { some: { userId: user.id, role: { systemKey: 'owner' } } } },
    });
    if (exists) {
      console.log('Synthetic specialty preview already exists; no records changed.');
      return;
    }
    await db.$transaction(
      async (tx) => {
        const org = await createOrganization(tx, user.id, name, 'العيادة الصناعية المشتركة');
        const branch = await tx.branch.findFirstOrThrow({ where: { organizationId: org.id } });
        for (const [i, t] of specialtyTemplates.entries()) {
          const p = await tx.patient.create({
            data: {
              organizationId: org.id,
              branchId: branch.id,
              fileNumber: i + 1,
              name: 'مراجع صناعي — ' + t.name,
              phone: '07000000000',
            },
          });
          const q = await tx.queueEntry.create({
            data: {
              organizationId: org.id,
              branchId: branch.id,
              patientId: p.id,
              day: '2026-11-01',
              number: i + 1,
              status: 'completed',
            },
          });
          const assignment = await tx.medicalFormAssignment.create({
            data: {
              organizationId: org.id,
              branchId: branch.id,
              templateId: t.templateId,
              versionId: t.versionId,
              doctorId: user.id,
            },
          });
          const values = checkedValues(
            t.definition,
            specialtyPreviewValues[t.code] || { reason: 'بيانات صناعية للمعاينة فقط' },
          ).values;
          const legacy = Object.fromEntries(
            t.definition.fields
              .filter((f) => f.legacyKey)
              .map((f) => [f.legacyKey!, values[f.id] || '']),
          );
          const v = await tx.visit.create({
            data: {
              organizationId: org.id,
              branchId: branch.id,
              patientId: p.id,
              queueId: q.id,
              doctorId: user.id,
              doctorName: 'طبيب معاينة صناعي',
              mentalHealth: t.sensitivity === 'mental_health',
              reason: t.sensitivity === 'mental_health' ? '' : 'بيانات صناعية للمعاينة',
              ...legacy,
              createdAt: new Date('2026-11-01T09:00:00Z'),
              completedAt: new Date('2026-11-01T09:30:00Z'),
              completedDay: '2026-11-01',
            },
          });
          await tx.visitMedicalForm.create({
            data: {
              organizationId: org.id,
              branchId: branch.id,
              visitId: v.id,
              templateId: t.templateId,
              versionId: t.versionId,
              assignmentId: assignment.id,
              definitionSnapshot: asJson(t.definition),
              values: asJson(values),
              updatedBy: user.id,
            },
          });
        }
        await audit(tx, org.id, user.id, 'specialty.demo.seeded', org.id);
      },
      { timeout: 30000 },
    );
    console.log(
      `${specialtyTemplates.length} synthetic previews created in ONE clinic. No credentials created or displayed.`,
    );
  } finally {
    await db.$disconnect();
  }
}
main().catch(() => {
  console.error(
    'Specialty demo seed failed; verify development database and SPECIALTY_DEMO_OWNER.',
  );
  process.exitCode = 1;
});
