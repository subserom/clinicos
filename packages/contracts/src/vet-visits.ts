import { z } from 'zod';
import { medicalFormSchema, type MedicalValues } from './medical-forms';
import { species } from './vet-animals';
import { vetVisitAddons, vetTemplateSettingsSchema } from './vet-visit-templates';

const addons = z.array(z.enum(vetVisitAddons)).max(vetVisitAddons.length);
export const vetVisitDefinition = z.strictObject({
  catalogVersion: z.literal(1),
  settings: vetTemplateSettingsSchema,
  species: z.enum(species),
  addons,
  forms: z.strictObject({ ar: medicalFormSchema, en: medicalFormSchema }),
});
const version = z.number().int().nonnegative();
const answers = z.record(z.string(), z.unknown());
const requestKey = z.uuid();
export const vetVisitSave = z.strictObject({ version, answers, requestKey });
export const vetVisitFinish = z.strictObject({ version, requestKey });
export const vetVisitCorrect = vetVisitSave.extend({ reason: z.string().trim().min(3).max(500) });
export const vetVisitAddonsChange = z.strictObject({ version, addons });
export type VetVisitDefinition = z.infer<typeof vetVisitDefinition>;
export type VetVisitDocument = {
  id: string;
  appointmentId: string;
  animalId: string;
  ownerId: string;
  doctorId: string;
  startedAt: string;
  completedAt: string | null;
  version: number;
  definition: VetVisitDefinition;
  answers: MedicalValues;
  weightRecordId: string | null;
};
