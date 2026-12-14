import { z } from 'zod';
export const clinicModeSchema = z.enum(['comprehensive', 'separate']);
export const siteInput = z.strictObject({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(2).max(300),
});
export const addSiteSchema = siteInput.extend({
  specialty: z.string().trim().max(120).optional(),
  mode: clinicModeSchema,
  version: z.number().int().min(0),
});
export const splitSitesSchema = z.strictObject({
  keepBranchId: z.uuid(),
  keeper: siteInput,
  others: z.array(siteInput).min(1).max(19),
  version: z.number().int().min(0),
  staff: z
    .array(
      z.strictObject({
        memberId: z.uuid(),
        sites: z.array(z.number().int().min(0).max(19)).max(20),
      }),
    )
    .max(100),
});
export const siteGrantsSchema = z.strictObject({
  version: z.number().int().min(0),
  grants: z
    .array(
      z.strictObject({
        memberId: z.uuid(),
        branchIds: z.array(z.uuid()).max(20),
        roleId: z.uuid().optional(),
      }),
    )
    .max(100),
});
export type SiteDirectory = {
  organizations: {
    id: string;
    name: string;
    mode: 'comprehensive' | 'separate' | null;
    version: number;
    canManage: boolean;
    permissions?: string[];
    sites: {
      id: string;
      name: string;
      address: string;
      waiting: number | null;
      visitors?: number | null;
      surgicalOperations?: boolean;
    }[];
    staff: { id: string; name: string; username: string | null; branchIds: string[] }[];
  }[];
};

export const clinicSections = ['sites', 'schedule', 'accounts', 'reports', 'team'] as const;
export type ClinicSection = (typeof clinicSections)[number];
export const clinicWorkspacePermissions = [
  'clinical.manage',
  'patients.manage',
  'queue.manage',
  'finance.manage',
  'staff.manage',
] as const;
export const comparisonMetrics = [
  'completed',
  'bookings',
  'cancelled',
  'noShow',
  'newPatients',
  'returningPatients',
  'received',
  'paid',
  'patientDebt',
  'net',
] as const;
export type ComparisonMetric = (typeof comparisonMetrics)[number];
export const comparisonPermission = (metric: ComparisonMetric) =>
  metric === 'bookings' || metric === 'cancelled' || metric === 'noShow'
    ? 'queue.manage'
    : metric === 'completed' || metric === 'newPatients' || metric === 'returningPatients'
      ? 'clinical.manage'
      : 'finance.manage';

export type ClinicDashboardSite = {
  id: string;
  org: string;
  name: string;
  organizationName: string;
  address: string;
};
export type ClinicDashboard = {
  sites: ClinicDashboardSite[];
  today: (ClinicDashboardSite & {
    waiting: number | null;
    bookings: number | null;
    completed: number | null;
  })[];
  schedules: (ClinicDashboardSite & {
    current: number | null;
    next: number | null;
    waiting: number;
    rows: { id: string; name: string; number: number; time: string | null; status: string }[];
  })[];
  accounts: (ClinicDashboardSite & {
    received: number;
    paid: number;
    patientDebt: number;
    net: number;
    rows: import('./clinic-reports').CashRow[];
  })[];
  comparison: (ClinicDashboardSite & { value: number })[];
  team: {
    org: string;
    id: string;
    name: string;
    roleId: string;
    roleName: string;
    active: boolean;
    branchIds: string[];
    editable: boolean;
  }[];
};
