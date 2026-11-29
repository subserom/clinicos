import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  scheduleSchema,
  scheduleSlots,
  clockMinutes,
  slotIsPast,
  type WorkSchedule,
} from '../../../packages/contracts/src/schedules';
import { parse } from './service';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
type Tx = Prisma.TransactionClient;
export async function complexSlot(
  tx: Tx,
  org: string,
  branch: string,
  day: string,
  time: string | null | undefined,
  walkIn: boolean,
  now = new Date(),
) {
  const d = await tx.complexDestination.findFirst({
    where: { organizationId: org, branchId: branch, active: true },
  });
  if (!d?.workSchedule) return null;
  const schedule = parse(scheduleSchema, d.workSchedule),
    slots = scheduleSlots(schedule, day);
  let slot = time;
  if (walkIn) {
    if (day !== baghdadDay(now)) throw new BadRequestException('الحضور المباشر لليوم الحالي فقط.');
    const current = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Baghdad',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(now),
      minute = clockMinutes(current);
    slot = slots.find(
      (t) => clockMinutes(t) <= minute && minute < clockMinutes(t) + schedule.slotMinutes,
    );
  }
  if (!slot || !slots.includes(slot) || (!walkIn && slotIsPast(day, slot, now)))
    throw new ConflictException('الموعد خارج الدوام المحدد أو في الماضي.');
  const count =
    d.kind === 'doctor'
      ? await tx.queueEntry.count({
          where: {
            branchId: branch,
            day,
            appointmentTime: slot,
            status: { notIn: ['cancelled', 'no_show'] },
          },
        })
      : await tx.complexQueue.count({
          where: {
            destinationId: d.id,
            day,
            appointmentTime: slot,
            status: { notIn: ['cancelled', 'no_show'] },
          },
        });
  if (count >= schedule.capacity) throw new ConflictException('اكتملت سعة هذا الموعد.');
  return { slot, schedule };
}
export async function validateComplexSchedule(
  tx: Tx,
  d: { id: string; branchId: string; kind: string },
  schedule: WorkSchedule | null,
) {
  if (!schedule) return;
  const rows =
    d.kind === 'doctor'
      ? await tx.queueEntry.findMany({
          where: { branchId: d.branchId, day: { gte: baghdadDay() }, status: 'booked' },
          select: { day: true, appointmentTime: true },
        })
      : await tx.complexQueue.findMany({
          where: { destinationId: d.id, day: { gte: baghdadDay() }, status: 'booked' },
          select: { day: true, appointmentTime: true },
        });
  const counts = new Map<string, number>();
  for (const q of rows) {
    if (!q.appointmentTime || !scheduleSlots(schedule, q.day).includes(q.appointmentTime))
      throw new ConflictException('يوجد حجز قائم لا يطابق الدوام الجديد؛ عالجه أولاً.');
    const key = q.day + ' ' + q.appointmentTime,
      n = (counts.get(key) || 0) + 1;
    counts.set(key, n);
    if (n > schedule.capacity)
      throw new ConflictException('السعة الجديدة أقل من الحجوزات القائمة.');
  }
}
