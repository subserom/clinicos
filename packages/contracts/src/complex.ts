import { z } from 'zod';
import { scheduleSchema, clockSchema } from './schedules';
import { daySchema, labSpecialties } from './platform';
import { usernameSchema, passwordSchema, permissions } from './index';
export const destinationKinds = ['doctor', ...labSpecialties, 'pharmacy'] as const;
export const destinationLabels: Record<string, string> = {
  doctor: 'عيادة طبيب',
  pathology: 'التحاليل المرضية',
  radiology: 'الأشعة والسونار',
  dental: 'صناعة الأسنان',
  optics: 'البصريات',
  pharmacy: 'الصيدلية',
};
const text = z.string().trim().min(2).max(120),
  money = z.number().int().min(0).max(1000000000);
export const destinationSchema = z.strictObject({
  name: text,
  kind: z.enum(destinationKinds),
  memberId: z.uuid().nullable().default(null),
  specialty: z.string().trim().max(100).default(''),
  room: z.string().trim().max(60).default(''),
  schedule: z.string().trim().max(200).default(''),
  workSchedule: scheduleSchema.nullable().optional(),
  version: z.number().int().min(0).optional(),
  active: z.boolean().default(true),
});
export const personSchema = z.strictObject({
  requestKey: z.uuid().optional(),
  name: text,
  phone: z.string().trim().max(40).default(''),
});
export const queueSchema = z.strictObject({
  day: daySchema.optional(),
  walkIn: z.boolean().default(true),
  appointmentTime: clockSchema.nullable().optional(),
  personId: z.uuid(),
  destinationId: z.uuid(),
  requestKey: z.uuid(),
});
export const referralSchema = z.strictObject({
  personId: z.uuid(),
  fromId: z.uuid(),
  toId: z.uuid(),
  service: text,
  requestKey: z.uuid(),
});
export const teamSchema = z.strictObject({
  name: text,
  username: usernameSchema,
  password: passwordSchema,
  permissions: z.array(z.enum(permissions)).min(1),
  branchIds: z.array(z.uuid()).max(100),
  labScopes: z.array(z.enum(labSpecialties)).default([]),
  organizationWide: z.boolean().default(false),
});
export const teamUpdateSchema = teamSchema
  .omit({ name: true, username: true, password: true })
  .extend({ active: z.boolean() });
export const ledgerSchema = z.strictObject({
  kind: z.enum(['cash.receipt', 'cash.expense']),
  destinationId: z.uuid(),
  amount: money.refine((n) => n > 0),
  day: daySchema,
  description: text,
  requestKey: z.uuid(),
  visitId: z.uuid().optional(),
  purchaseId: z.uuid().optional(),
});
export const stockSchema = z.strictObject({
  kind: z.enum(['stock.purchase', 'stock.transfer']),
  destinationId: z.uuid(),
  name: text.optional(),
  quantity: z.number().int().min(1).max(1000000),
  unitCost: money.optional(),
  paid: money.optional(),
  supplier: z.string().trim().max(120).optional(),
  itemId: z.uuid().optional(),
  toId: z.uuid().optional(),
  expiresOn: daySchema.nullable().optional(),
  requestKey: z.uuid(),
});
export const profileSchema = z.strictObject({
  name: text,
  phone: z.string().trim().max(40),
  governorate: z.string().trim().max(100),
  rooms: z.string().trim().max(2000),
  hours: z.string().trim().max(1000),
  queueNote: z.string().trim().max(1000),
});
export type ComplexDestination = {
  id: string;
  branchId: string;
  name: string;
  kind: string;
  memberId: string | null;
  member?: string;
  specialty: string;
  room: string;
  schedule: string;
  workSchedule?: import('./schedules').WorkSchedule | null;
  version?: number;
  active: boolean;
  waiting: number;
  busy: boolean;
};
export type ComplexPerson = { id: string; fileNumber: number; name: string; phone: string };
export type ComplexMember = {
  id: string;
  active: boolean;
  organizationWide: boolean;
  labScopes: string[];
  user: { id: string; name: string; username: string; active: boolean };
  role: { name: string; systemKey: string | null; permissions: string[] };
  branches: { branchId: string }[];
};
export type ComplexEvent = {
  id: string;
  actorName: string;
  action: string;
  targetId: string;
  destinationId: string | null;
  day: string;
  createdAt: string;
  amount: number;
  before: unknown;
  after: unknown;
};
export type ComplexData = {
  queueDay?: string;
  organization: { id: string; name: string; phone: string; governorate: string };
  permissions: string[];
  owner: boolean;
  organizationWide: boolean;
  labScopes: string[];
  profile: { rooms: string; hours: string; queueNote: string } | null;
  destinations: ComplexDestination[];
  people: ComplexPerson[];
  queues: {
    id: string;
    personId: string;
    destinationId: string;
    appointmentTime?: string | null;
    number: number;
    status: string;
    day: string;
    person?: ComplexPerson;
  }[];
  referrals: {
    id: string;
    fromId: string;
    toId: string;
    personId: string;
    service: string;
    status: string;
    createdAt: string;
    labRequestId: string | null;
    person?: ComplexPerson;
  }[];
  staff: ComplexMember[];
  inventory: {
    id: string;
    branchId: string;
    name: string;
    quantity: number;
    unitCost: number;
    lowThreshold: number;
    expiresOn: string | null;
  }[];
  ledger: {
    id: string;
    kind: string;
    amount: number;
    day: string;
    destinationId?: string | null;
    description: string;
  }[];
  dues: { reference: string; description: string; total: number; paid: number; branchId: string }[];
  events: ComplexEvent[];
  departmentStats?: {
    destinationId: string;
    name: string;
    kind: string;
    label: string;
    total: number;
  }[];
  summary: {
    visitors?: number;
    waiting: number;
    completed: number;
    received: number | null;
    expenses: number | null;
  };
};
