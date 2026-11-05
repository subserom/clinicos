import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword, digest, token } from '../apps/api/src/security';
import { inviteSchema, registerSchema, settingsSchema } from '../packages/contracts/src';
import { ar, en } from '../packages/localization/src';
describe('credential and contract controls', () => {
  it('salts password hashes and rejects an incorrect password', async () => {
    const a = await hashPassword('a-long-test-password');
    const b = await hashPassword('a-long-test-password');
    expect(a).not.toBe(b);
    expect(await verifyPassword('a-long-test-password', a)).toBe(true);
    expect(await verifyPassword('wrong', a)).toBe(false);
  });
  it('generates opaque tokens and digests', () => {
    const raw = token();
    expect(raw).toMatch(/^[a-f0-9]{64}$/);
    expect(digest(raw)).not.toBe(raw);
    expect(token()).not.toBe(raw);
  });
  it('rejects privilege injection and weak passwords', () => {
    expect(
      registerSchema.safeParse({
        name: 'Test',
        email: 'x@example.test',
        password: 'short',
        organizationName: 'Org',
        branchName: 'Main',
      }).success,
    ).toBe(false);
    expect(
      registerSchema.safeParse({
        name: 'Test',
        email: 'x@example.test',
        password: 'test-password-long',
        organizationName: 'Org',
        branchName: 'Main',
        platformAdmin: true,
      }).success,
    ).toBe(false);
  });
  it('requires an explicit branch scope and validates timezone', () => {
    expect(
      inviteSchema.safeParse({
        email: 'staff@example.test',
        roleId: crypto.randomUUID(),
        organizationWide: false,
        branchIds: [],
      }).success,
    ).toBe(false);
    expect(
      settingsSchema.safeParse({
        name: 'Test',
        timezone: 'Invalid/Zone',
        locale: 'ar',
        currency: 'IQD',
      }).success,
    ).toBe(false);
  });
  it('provides the complete Arabic/English dictionary', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  });
});
