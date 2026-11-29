import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { createApp } from '../apps/api/src/app';
import { ClinicService, createOrganization, audit } from '../apps/api/src/service';
import { ClinicalService } from '../apps/api/src/clinic-service';
import { hashPassword } from '../apps/api/src/security';
import { baghdadDay } from '../packages/config/src/clinic-time';
import { specialtyTemplates } from '../packages/contracts/src/specialty-templates';
import type { Request } from 'express';

/** Explicit synthetic clinic. Uses existing clinical services; never edits another tenant. */
async function main() {
  const u = new URL(process.env.DATABASE_URL || ''),
    password = process.env.DEMO_PASSWORD;
  if (
    process.env.NODE_ENV !== 'development' ||
    process.env.DEMO_SEED !== 'true' ||
    !['localhost', '127.0.0.1'].includes(u.hostname) ||
    !u.pathname.endsWith('_demo')
  )
    throw Error('Local development _demo database and DEMO_SEED=true required');
  if (!password || password.length < 4 || password.length > 12)
    throw Error('Caller-supplied DEMO_PASSWORD (4–12) required');
  const app = await createApp();
  await app.init();
  const foundation = app.get(ClinicService),
    clinical = app.get(ClinicalService),
    db = foundation.db;
  let session: string | undefined;
  try {
    const username = 'v1.demo.owner';
    const existing = await db.user.findUnique({ where: { username } });
    if (existing) {
      const marker = await db.auditLog.findFirst({
        where: { action: 'demo.v1.ready', actorId: existing.id },
      });
      if (!marker) throw Error('Incomplete synthetic dataset exists; inspect it before retrying');
      console.log('V1 synthetic demo already exists; no accounts or records changed.');
      return;
    }
    const owner = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { username, name: 'طبيب عرض صناعي V1', passwordHash: await hashPassword(password) },
      });
      const org = await createOrganization(
        tx,
        user.id,
        'عيادة عرض V1 — بيانات صناعية فقط',
        'الموقع الصناعي — بغداد',
      );
      await tx.organization.update({
        where: { id: org.id },
        data: { clinicMode: 'comprehensive' },
      });
      return { user, org };
    });
    const branch = await db.branch.findFirstOrThrow({ where: { organizationId: owner.org.id } });
    await db.clinicProfile.create({
      data: {
        organizationId: owner.org.id,
        branchId: branch.id,
        doctorName: owner.user.name,
        specialty: 'cardiology',
        defaultFee: 25000,
        workdays: [0, 1, 2, 3, 4, 5, 6],
      },
    });
    session = await foundation.newSession(owner.user.id);
    const req = { cookies: { clinicos_session: session } } as unknown as Request;
    const o = owner.org.id,
      b = branch.id,
      today = baghdadDay();
    const template = specialtyTemplates.find((t) => t.code === 'cardiology')!;
    const assignment = await db.medicalFormAssignment.create({
      data: {
        organizationId: o,
        branchId: b,
        templateId: template.templateId,
        versionId: template.versionId,
        doctorId: owner.user.id,
      },
    });
    const patient = await clinical.savePatient(req, o, b, {
      name: 'مراجع صناعي للعرض فقط',
      phone: '07000000000',
      ageValue: 35,
      ageUnit: 'years',
      sex: 'male',
    });
    const q = await clinical.booking(req, o, b, {
      patientId: patient.id,
      day: today,
      walkIn: true,
    });
    const v = await clinical.start(req, o, b, q.id, { formAssignmentId: assignment.id });
    // Save the existing visit fields; dynamic snapshot stays synchronized by the engine.
    const saved = await clinical.draft(req, o, b, v.id, {
      version: 0,
      reason: 'كشف صناعي للعرض فقط',
      examination: '',
      diagnosis: '',
      plan: '',
      prescription: 'وصفة نصية صناعية متوافقة',
      followUpPeriod: '',
      followUpDay: null,
      materials: [],
    });
    await clinical.complete(req, o, b, v.id, { version: saved.version });
    await clinical.pay(req, o, b, v.id, {
      requestKey: randomUUID(),
      amount: 10000,
      receivedOn: today,
      method: 'cash',
    });
    const expense = await clinical.expense(req, o, b, {
      requestKey: randomUUID(),
      description: 'مصروف صناعي للعرض',
      category: 'other',
      amount: 5000,
      dueOn: today,
    });
    await clinical.payExpense(req, o, b, expense.id, {
      requestKey: randomUUID(),
      amount: 2000,
      paidOn: today,
      method: 'cash',
    });
    await audit(db, o, owner.user.id, 'demo.v1.ready', o, { branchId: b });
    console.log(
      'Synthetic V1 demo ready: v1.demo.owner. No password displayed. Receipts 10,000; expenses paid 2,000; net 8,000 IQD.',
    );
  } finally {
    if (session) {
      const { digest } = await import('../apps/api/src/security');
      await db.session.deleteMany({ where: { tokenHash: digest(session) } });
    }
    await app.close();
  }
}
main().catch(() => {
  console.error(
    'V1 synthetic seed failed. Check local guard/settings or inspect an incomplete synthetic dataset; no other tenant was changed.',
  );
  process.exitCode = 1;
});
