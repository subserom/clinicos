import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword, digest, token } from '../apps/api/src/security';
import {
  inviteSchema,
  registerSchema,
  settingsSchema,
  passwordSchema,
  loginSchema,
} from '../packages/contracts/src';
import { ar, en } from '../packages/localization/src';
describe('credential and contract controls', () => {
  it('accepts passwords of exactly 4 through 12 characters and username-only credentials', () => {
    expect(passwordSchema.safeParse('abcd').success).toBe(true);
    expect(passwordSchema.safeParse('abcdefghijkl').success).toBe(true);
    expect(passwordSchema.safeParse('abc').success).toBe(false);
    expect(passwordSchema.safeParse('abcdefghijklm').success).toBe(false);
    expect(loginSchema.parse({ username: ' HaSn ', password: 'abcd' }).username).toBe('hasn');
    expect(loginSchema.safeParse({ email: 'user@example.test', password: 'abcd' }).success).toBe(
      false,
    );
  });
  it('salts password hashes and rejects an incorrect password', async () => {
    const a = await hashPassword('testpass');
    const b = await hashPassword('testpass');
    expect(a).not.toBe(b);
    expect(await verifyPassword('testpass', a)).toBe(true);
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
        username: 'tester',
        password: 'abc',
        organizationName: 'Org',
        branchName: 'Main',
      }).success,
    ).toBe(false);
    expect(
      registerSchema.safeParse({
        name: 'Test',
        username: 'tester',
        password: 'testpass',
        organizationName: 'Org',
        branchName: 'Main',
        platformAdmin: true,
      }).success,
    ).toBe(false);
  });
  it('requires an explicit branch scope and validates timezone', () => {
    expect(
      inviteSchema.safeParse({
        username: 'staff',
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
