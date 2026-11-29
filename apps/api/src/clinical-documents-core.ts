import type { Prisma, Visit } from '@prisma/client';
import { asJson } from './medical-forms-core';
export async function prescriptionContext(tx: Prisma.TransactionClient, v: Visit) {
  const branch = await tx.branch.findUniqueOrThrow({
      where: { id: v.branchId },
      include: { organization: true },
    }),
    profile = await tx.clinicProfile.findUnique({ where: { branchId: v.branchId } });
  const p = await tx.patient.findUniqueOrThrow({
    where: { id: v.patientId },
    select: {
      id: true,
      name: true,
      fileNumber: true,
      phone: true,
      sex: true,
      birthDate: true,
      ageValue: true,
      ageUnit: true,
      ageRecordedOn: true,
      address: true,
      createdAt: true,
    },
  });
  return asJson({
    clinic: {
      name: branch.organization.name,
      clinicName: branch.organization.name,
      branchName: branch.name,
      doctorName: v.doctorName,
      address: profile?.address || branch.address,
      phone: profile?.phone || '',
      specialty: profile?.specialty || branch.organization.specialty || '',
      logo: profile?.logo || '',
      printFooter: profile?.printFooter || '',
    },
    patient: p,
    visit: {
      id: v.id,
      doctorName: v.doctorName,
      createdAt: v.createdAt,
      completedAt: v.completedAt,
    },
  });
}
export async function freezePrescription(tx: Prisma.TransactionClient, visitId: string) {
  const rx = await tx.clinicPrescription.findUnique({ where: { visitId } });
  if (!rx || rx.finalizedAt) return;
  const visit = await tx.visit.findUniqueOrThrow({ where: { id: visitId } });
  await tx.clinicPrescription.update({
    where: { id: rx.id },
    data: {
      finalizedAt: visit.completedAt,
      context: await prescriptionContext(tx, visit),
      legacyText: visit.prescription,
    },
  });
}
