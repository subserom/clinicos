import { z } from 'zod';
import { settingsSchema, type Permission } from './index';

export const vetSystem = 'VetOS';
export const vetClinicTypes = ['pets', 'livestock', 'equine', 'avian', 'general', 'other'] as const;
export const vetBookingModes = ['both', 'sequence', 'timed'] as const;
export type VetBookingMode = (typeof vetBookingModes)[number];
export const vetThemes = ['device', 'light', 'dark', 'glass', 'glass-dark'] as const;
export const vetEntryPermissions = ['workspace.view', 'vet.access'] as const;

const text = (max: number) => z.string().trim().min(2).max(max);
const phone = z.string().trim().min(3).max(40);

export const vetProvisionSchema = z.strictObject({
  city: text(100),
  address: text(300),
  whatsapp: phone,
  clinicType: z.enum(vetClinicTypes),
});

export const vetBranchSchema = vetProvisionSchema.extend({
  name: text(120),
  doctorName: text(120),
  governorate: text(100),
  phone,
});

export const vetSettingsSchema = vetBranchSchema.extend({
  logo: z
    .string()
    .max(18000)
    .regex(/^(?:data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+)?$/)
    .optional(),
  timezone: settingsSchema.shape.timezone,
  locale: settingsSchema.shape.locale,
  theme: z.enum(vetThemes),
  bookingMode: z.enum(vetBookingModes).optional(),
  farmsEnabled: z.boolean().nullable().optional(),
  version: z.number().int().min(0),
});

const appointments = [...vetEntryPermissions, 'queue.manage'] satisfies Permission[];
const leadership = [
  ...appointments,
  'settings.manage',
  'staff.manage',
  'branches.manage',
  'finance.manage',
  'vet.reports.view',
] satisfies Permission[];

const animalRead = ['vet.owners.read', 'vet.animals.read'] satisfies Permission[];
const registration = [
  'vet.owners.read',
  'vet.owners.create',
  'vet.owners.update',
  'vet.animals.read',
  'vet.animals.create',
  'vet.animals.update',
] satisfies Permission[];
const clinicalRecords = [
  'vet.animals.medical.read',
  'vet.animals.medical.write',
  'vet.animals.weights.read',
  'vet.animals.weights.write',
  'vet.animals.attachments.read',
  'vet.animals.attachments.write',
] satisfies Permission[];
const leadershipRecords = [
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
] satisfies Permission[];
export const vetRoles = [
  {
    systemKey: 'owner',
    name: 'vetOwner',
    permissions: [...leadership, ...leadershipRecords, 'roles.manage', 'audit.view'],
  },
  { systemKey: 'admin', name: 'vetManager', permissions: [...leadership, ...leadershipRecords] },
  {
    systemKey: 'doctor',
    name: 'veterinarian',
    permissions: [
      ...appointments,
      ...registration,
      ...clinicalRecords,
      'vet.animals.archive',
      'vet.reports.view',
    ],
  },
  {
    systemKey: 'vet_assistant',
    name: 'vetAssistant',
    permissions: [
      ...vetEntryPermissions,
      ...animalRead,
      'vet.animals.weights.read',
      'vet.animals.weights.write',
    ],
  },
  {
    systemKey: 'receptionist',
    name: 'vetReceptionist',
    permissions: [...appointments, ...registration],
  },
  {
    systemKey: 'accountant',
    name: 'vetAccountant',
    permissions: [...vetEntryPermissions, ...animalRead, 'finance.manage', 'vet.reports.view'],
  },
] satisfies { systemKey: string; name: string; permissions: Permission[] }[];

export const vetPermissions: readonly Permission[] = vetRoles[0].permissions;

export type VetClinicSettings = z.infer<typeof vetSettingsSchema>;
export type VetClinicOption = {
  organizationId: string;
  organizationName: string;
  branchId: string;
  branchName: string;
};
export type VetClinic = {
  settings: VetClinicSettings;
  subscription: 'active' | 'trial' | 'scheduled' | 'expired' | 'none';
  members: number;
  permissions: string[];
  organizationWide: boolean;
};
