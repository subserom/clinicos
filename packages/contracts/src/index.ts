import { z } from 'zod';
export const permissions = [
  'workspace.view',
  'branches.manage',
  'staff.manage',
  'roles.manage',
  'settings.manage',
  'audit.view',
] as const;
export type Permission = (typeof permissions)[number];
const name = z.string().trim().min(2).max(120);
const email = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
const password = z.string().min(12).max(128);
export const registerSchema = z.strictObject({
  name,
  email,
  password,
  organizationName: name,
  branchName: name,
});
export const loginSchema = z.strictObject({ email, password: z.string().min(1).max(128) });
export const signupSchema = z.strictObject({ name, email, password });
export const organizationSchema = z.strictObject({ name, branchName: name });
export const branchSchema = z.strictObject({
  name,
  address: z.string().trim().max(300).default(''),
});
export const roleSchema = z.strictObject({
  name,
  permissions: z
    .array(z.enum(permissions))
    .min(1)
    .max(permissions.length)
    .refine((v) => new Set(v).size === v.length),
});
export const inviteSchema = z
  .strictObject({
    email,
    roleId: z.uuid(),
    organizationWide: z.boolean(),
    branchIds: z.array(z.uuid()).max(100).default([]),
  })
  .refine((v) => (v.organizationWide ? v.branchIds.length === 0 : v.branchIds.length > 0));
export const acceptSchema = z.strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/) });
export const memberSchema = z.strictObject({ active: z.boolean() });
export const settingsSchema = z.strictObject({
  name,
  timezone: z
    .string()
    .max(100)
    .refine((v) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }),
  locale: z.enum(['ar', 'en']),
  currency: z.enum(['IQD', 'USD', 'EUR']),
});
export const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) });
export type BranchView = { id: string; name: string; address: string };
export type Workspace = {
  id: string;
  name: string;
  timezone: string;
  currency: string;
  locale: string;
  roleName: string;
  permissions: string[];
  organizationWide: boolean;
  branches: BranchView[];
};
export type Identity = {
  user: { id: string; name: string; email: string; platformAdmin: boolean };
  workspaces: Workspace[];
};
