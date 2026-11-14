import type { Prisma } from '@prisma/client';
export async function syncComplexPatient(
  tx: Prisma.TransactionClient,
  org: string,
  branch: string,
  p: { id: string; name: string; phone: string },
) {
  if (
    (await tx.organization.findUnique({ where: { id: org }, select: { system: true } }))?.system !==
    'ClinicOS+'
  )
    return null;
  const d = await tx.complexDestination.findFirst({
    where: { organizationId: org, branchId: branch },
  });
  if (!d) return null;
  const link =
    (await tx.complexPatientLink.findUnique({
      where: { personId_branchId: { personId: p.id, branchId: branch } },
    })) ||
    (await tx.complexPatientLink.findUnique({
      where: { branchId_patientId: { branchId: branch, patientId: p.id } },
    }));
  if (link) return link;
  const max = await tx.complexPerson.aggregate({
      where: { organizationId: org },
      _max: { fileNumber: true },
    }),
    person = await tx.complexPerson.create({
      data: {
        organizationId: org,
        name: p.name,
        phone: p.phone,
        fileNumber: (max._max.fileNumber || 0) + 1,
      },
    });
  return tx.complexPatientLink.create({
    data: { organizationId: org, personId: person.id, branchId: branch, patientId: p.id },
  });
}
export async function syncComplexQueue(
  tx: Prisma.TransactionClient,
  org: string,
  branch: string,
  q: {
    id: string;
    patientId: string;
    day: string;
    number: number;
    status: string;
    appointmentTime?: string | null;
  },
) {
  if (
    (await tx.organization.findUnique({ where: { id: org }, select: { system: true } }))?.system !==
    'ClinicOS+'
  )
    return;
  const d = await tx.complexDestination.findFirst({
    where: { organizationId: org, branchId: branch },
  });
  if (!d) return;
  const p = await tx.patient.findUniqueOrThrow({ where: { id: q.patientId } }),
    link = await syncComplexPatient(tx, org, branch, p);
  if (!link) return;
  await tx.complexQueue.upsert({
    where: { clinicalQueueId: q.id },
    update: {},
    create: {
      organizationId: org,
      personId: link.personId,
      destinationId: d.id,
      clinicalQueueId: q.id,
      day: q.day,
      number: q.number,
      status: q.status,
      appointmentTime: q.appointmentTime,
      requestKey: 'clinical-' + q.id,
    },
  });
}
