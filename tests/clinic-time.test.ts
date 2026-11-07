import { describe, it, expect } from 'vitest';
import { baghdadDay, addDays, dayStart, isOpenDay } from '../packages/config/src/clinic-time';
import { daySchema } from '../packages/contracts/src/clinic';
describe('Baghdad calendar boundaries', () => {
  it('changes date/month at midnight in Baghdad independently of the host time zone', () => {
    expect(baghdadDay(new Date('2026-10-31T20:59:59Z'))).toBe('2026-10-31');
    expect(baghdadDay(new Date('2026-10-31T21:00:00Z'))).toBe('2026-11-01');
    expect(dayStart('2026-11-01').toISOString()).toBe('2026-10-31T21:00:00.000Z');
  });
  it('handles leap days, prior periods, holidays and strict date input', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(daySchema.safeParse('2026-02-29').success).toBe(false);
    expect(daySchema.safeParse('2028-02-29').success).toBe(true);
    expect(daySchema.safeParse('2026-11-07T00:00:00Z').success).toBe(false);
    expect(isOpenDay('2026-11-07', [6], [])).toBe(true);
    expect(isOpenDay('2026-11-07', [6], ['2026-11-07'])).toBe(false);
  });
});
