import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import {
  vetActiveAppointmentStatuses,
  type vetBookingDetails,
} from '../../../packages/contracts/src/vet-appointments';
import { digits, normalizeVetPhone } from '../../../packages/contracts/src/vet-animals';
import type { z } from 'zod';
import { audit } from './service';

type Tx = Prisma.TransactionClient;
type Branch = { organizationId: string; branchId: string };
type Actor = Branch & { userId: string };
type Details = z.output<typeof vetBookingDetails>;

export const vetAppointmentInclude = {
  animal: { select: { animalName: true, animalNumber: true, species: true, customSpecies: true } },
  owner: { select: { fullName: true } },
  doctor: { select: { name: true } },
} satisfies Prisma.VetAppointmentInclude;

export function vetAppointmentSearch(value: string): Prisma.VetAppointmentWhereInput {
  const contains = (input: string) => ({
    contains: input.replace(/[\\%_]/g, '\\$&'),
    mode: 'insensitive' as const,
  });
  const normalized = contains(digits(value));
  const phone = normalizeVetPhone(value);
  const matches: Prisma.VetAppointmentWhereInput[] = [
    { animal: { animalName: contains(value) } },
    { animal: { animalNumber: normalized } },
    { animal: { tagNumber: normalized } },
    { animal: { microchipNumber: normalized } },
    { owner: { fullName: contains(value) } },
  ];
  if (/^\d+$/.test(phone))
    matches.push(
      { owner: { phone: { contains: phone } } },
      { owner: { whatsappNumber: { contains: phone } } },
      { owner: { alternatePhone: { contains: phone } } },
    );
  if (/^\d{1,9}$/.test(digits(value))) matches.push({ number: Number(digits(value)) });
  return { OR: matches };
}

export function vetDoctorsWhere(
  { organizationId, branchId }: Branch,
  id?: string,
): Prisma.UserWhereInput {
  return {
    id,
    active: true,
    platformAdmin: false,
    memberships: {
      some: {
        active: true,
        organizationId,
        role: {
          permissions: { hasEvery: ['workspace.view', 'vet.access', 'vet.animals.medical.write'] },
        },
        OR: [{ organizationWide: true }, { branches: { some: { branchId } } }],
      },
    },
  };
}

export async function checkVetBooking(tx: Tx, scope: Branch, { doctorId, time, day }: Details) {
  const profile = await tx.vetClinicProfile.findFirst({
    where: { ...scope, branch: { clinicActive: true } },
    select: { bookingMode: true },
  });
  if (!profile) throw new NotFoundException();
  if (
    day < baghdadDay() ||
    (profile.bookingMode === 'timed' && !time) ||
    (profile.bookingMode === 'sequence' && time)
  )
    throw new BadRequestException();
  if (
    doctorId &&
    !(await tx.user.findFirst({ where: vetDoctorsWhere(scope, doctorId), select: { id: true } }))
  )
    throw new BadRequestException();
}

export async function ensureVetBookingSlot(
  tx: Tx,
  scope: Branch,
  animalId: string,
  day: string,
  exclude?: string,
) {
  if (
    await tx.vetAppointment.findFirst({
      where: {
        ...scope,
        animalId,
        day,
        id: exclude ? { not: exclude } : undefined,
        status: { in: [...vetActiveAppointmentStatuses] },
      },
      select: { id: true },
    })
  )
    throw new ConflictException('Animal already has an active appointment on this day');
}

export async function nextVetQueueNumber(tx: Tx, scope: Branch, day: string) {
  const { lastNumber } = await tx.vetAppointmentCounter.upsert({
    where: { organizationId_branchId_day: { ...scope, day } },
    create: { ...scope, day, lastNumber: 1 },
    update: { lastNumber: { increment: 1 } },
    select: { lastNumber: true },
  });
  return lastNumber;
}

export async function vetAppointmentEvent(
  tx: Tx,
  { organizationId, branchId, userId }: Actor,
  appointment: {
    id: string;
    version: number;
    status: string;
    day: string;
    time: string | null;
    number: number;
    doctorId: string | null;
    visitType: string;
    priority: string;
    fee: number;
    paymentMethod: string;
    notes: string;
  },
  action: string,
) {
  const { id, version, ...data } = appointment;
  const snapshot = {
    status: data.status,
    day: data.day,
    time: data.time,
    number: data.number,
    doctorId: data.doctorId,
    visitType: data.visitType,
    priority: data.priority,
    fee: data.fee,
    paymentMethod: data.paymentMethod,
    notes: data.notes,
  };
  await tx.vetAppointmentEvent.create({
    data: {
      organizationId,
      branchId,
      appointmentId: id,
      version,
      action,
      actorId: userId,
      snapshot,
    },
  });
  await audit(tx, organizationId, userId, 'vet.appointment.' + action, id, { branchId });
}

export function vetPriorityRank(details: Details) {
  if (details.visitType === 'emergency' || details.priority === 'emergency') return 2;
  return details.priority === 'urgent' ? 1 : 0;
}
