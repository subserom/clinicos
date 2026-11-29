import { z } from 'zod';
import { daySchema } from './clinic';
export const clockSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const scheduleSchema = z
  .strictObject({
    slotMinutes: z.number().int().min(5).max(240),
    capacity: z.number().int().min(1).max(100),
    windows: z
      .array(
        z.strictObject({
          weekday: z.number().int().min(0).max(6),
          start: clockSchema,
          end: clockSchema,
        }),
      )
      .min(1)
      .max(21),
  })
  .superRefine((v, ctx) => {
    for (const [i, w] of v.windows.entries()) {
      if (w.start >= w.end)
        ctx.addIssue({ code: 'custom', path: ['windows', i], message: 'End must follow start' });
      if (
        v.windows.some(
          (x, j) => j < i && x.weekday === w.weekday && x.start < w.end && w.start < x.end,
        )
      )
        ctx.addIssue({ code: 'custom', message: 'Overlapping schedule windows' });
      if (clockMinutes(w.end) - clockMinutes(w.start) < v.slotMinutes)
        ctx.addIssue({ code: 'custom', message: 'Window shorter than slot' });
    }
  });
export type WorkSchedule = z.infer<typeof scheduleSchema>;
export const clockMinutes = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3));
export function scheduleSlots(schedule: WorkSchedule, day: string) {
  daySchema.parse(day);
  const weekday = new Date(day + 'T12:00:00+03:00').getUTCDay();
  return schedule.windows
    .filter((w) => w.weekday === weekday)
    .flatMap((w) => {
      const out: string[] = [];
      for (
        let m = clockMinutes(w.start);
        m + schedule.slotMinutes <= clockMinutes(w.end);
        m += schedule.slotMinutes
      )
        out.push(
          String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'),
        );
      return out;
    })
    .sort();
}
export function slotIsPast(day: string, time: string, now = new Date()) {
  return new Date(day + 'T' + time + ':00+03:00').getTime() < now.getTime();
}
