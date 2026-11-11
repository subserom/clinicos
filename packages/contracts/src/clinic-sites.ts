import { z } from 'zod';
export const clinicModeSchema = z.enum(['comprehensive', 'separate']);
export const siteInput = z.strictObject({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(2).max(300),
});
export const addSiteSchema = siteInput.extend({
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
    .array(z.strictObject({ memberId: z.uuid(), branchIds: z.array(z.uuid()).max(20) }))
    .max(100),
});
export type SiteDirectory = {
  organizations: {
    id: string;
    name: string;
    mode: 'comprehensive' | 'separate' | null;
    version: number;
    canManage: boolean;
    sites: {
      id: string;
      name: string;
      address: string;
      waiting: number | null;
      visitors?: number | null;
    }[];
    staff: { id: string; name: string; username: string | null; branchIds: string[] }[];
  }[];
};
