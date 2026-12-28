import { z } from 'zod';
export const permissions = [
  'workspace.view',
  'pharmacy.sell',
  'pharmacy.manage',
  'lab.requests',
  'lab.results',
  'lab.approve',
  'branches.manage',
  'staff.manage',
  'roles.manage',
  'settings.manage',
  'audit.view',
  'patients.manage',
  'queue.manage',
  'clinical.manage',
  'clinical.mental.read',
  'clinical.mental.write',
  'forms.view',
  'forms.edit',
  'forms.publish',
  'forms.use',
  'prescriptions.manage',
  'orders.manage',
  'orders.dispatch',
  'finance.manage',
  'vet.access',
  'vet.reports.view',
  'vet.owners.read',
  'vet.owners.create',
  'vet.owners.update',
  'vet.owners.archive',
  'vet.animals.read',
  'vet.animals.create',
  'vet.animals.update',
  'vet.animals.archive',
  'vet.animals.transferOwnership',
  'vet.animals.medical.read',
  'vet.animals.medical.write',
  'vet.animals.weights.read',
  'vet.animals.weights.write',
  'vet.animals.attachments.read',
  'vet.animals.attachments.write',
] as const;
export type Permission = (typeof permissions)[number];
const name = z.string().trim().min(2).max(120);
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9_.-]*$/);
const username = usernameSchema;
export const passwordSchema = z.string().min(4).max(12);
const password = passwordSchema;
export const registerSchema = z.strictObject({
  name,
  username,
  password,
  organizationName: name,
  branchName: name,
});
export const loginSchema = z.strictObject({ username, password });
export const signupSchema = z.strictObject({ name, username, password });
export const provisionClientSchema = z
  .strictObject({
    clientType: z.enum(['doctor', 'medical_complex']),
    organizationName: name,
    accountName: name,
    username,
    password,
    branchName: name,
    specialty: z.string().trim().max(120).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.clientType === 'doctor' && (!value.specialty || value.specialty.length < 2))
      ctx.addIssue({ code: 'custom', path: ['specialty'], message: 'Choose or enter a specialty' });
    if (value.clientType === 'medical_complex' && value.specialty)
      ctx.addIssue({
        code: 'custom',
        path: ['specialty'],
        message: 'Specialty belongs to individual doctor accounts',
      });
  });
export type PlatformClientView = {
  id: string;
  name: string;
  clientType: string | null;
  specialty: string | null;
  createdAt: string;
  ownerAccount: { name: string; username: string | null } | null;
  _count: { branches: number; memberships: number };
};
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
    username,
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
  labSpecialties?: string[];
  system?: string;
  clinicMode?: 'comprehensive' | 'separate' | null;
  roleKey?: string | null;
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
  user: {
    id: string;
    name: string;
    username: string;
    email: string | null;
    platformAdmin: boolean;
    mustChangePassword?: boolean;
  };
  workspaces: Workspace[];
};
