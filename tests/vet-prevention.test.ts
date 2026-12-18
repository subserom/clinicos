import { expect, it } from 'vitest';
import {
  vetPreventionRecord,
  vetPreventionState,
  vetReminderDays,
} from '../packages/contracts/src/vet-prevention';

it('distinguishes vaccine administration, outside records and due prevention', () => {
  expect(vetPreventionState('scheduled', '2026-12-15', '2026-12-15')).toBe('due');
  expect(vetPreventionState('scheduled', '2026-12-14', '2026-12-15')).toBe('overdue');
  expect(vetPreventionState('external', '2026-12-14', '2026-12-15')).toBe('external');
  expect(vetPreventionState('scheduled', '2027-01-14', '2026-12-15', 'cancelled')).toBe(
    'cancelled',
  );
});
it('generates one reminder per configured offset across year boundaries', () => {
  expect(vetReminderDays('2027-01-02', '2026-12-31')).toEqual([
    { offset: -2, day: '2026-12-31' },
    { offset: -1, day: '2027-01-01' },
    { offset: 0, day: '2027-01-02' },
    { offset: 1, day: '2027-01-03' },
  ]);
});
it('requires route, positive quantities and a compatible lot expiry for administration', () => {
  const base = {
    requestKey: crypto.randomUUID(),
    animalId: crypto.randomUUID(),
    kind: 'vaccine',
    source: 'administered',
    day: '2026-12-15',
    product: 'Synthetic product',
  };
  expect(vetPreventionRecord.safeParse(base).success).toBe(false);
  const valid = {
    ...base,
    amount: '0.1',
    unit: 'mL',
    route: 'Recorded route',
    expiresOn: '2027-01-01',
  };
  expect(vetPreventionRecord.safeParse(valid).success).toBe(true);
  expect(vetPreventionRecord.safeParse({ ...valid, expiresOn: '2026-12-14' }).success).toBe(false);
  expect(vetPreventionRecord.safeParse({ ...valid, amount: '0' }).success).toBe(false);
  expect(vetPreventionRecord.safeParse({ ...valid, nextDay: '2026-12-15' }).success).toBe(false);
});
