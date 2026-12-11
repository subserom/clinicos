import type { Medication, OrderState } from '../../../../packages/contracts/src/clinical-documents';
import type { Patient, Profile } from './shared';
export type PrescriptionDocument = {
  original: {
    id: string;
    items: Medication[];
    revision: number;
    finalizedAt: string | null;
  } | null;
  changes: {
    id: string;
    sequence: number;
    kind: 'draft' | 'correction';
    items: Medication[];
    reason: string;
    actorName: string;
    createdAt: string;
  }[];
  revision: number;
  legacyText: string;
  context: {
    clinic: Profile;
    patient: Patient;
    visit: { id: string; doctorName: string; createdAt: string; completedAt: string | null };
  };
  completed: boolean;
  wordDocument?: string;
  wordTemplateError?: boolean;
};
export type OrderDocument = {
  visitId: string;
  id: string;
  kind: string;
  title: string;
  details: string;
  status: OrderState;
  revision: number;
  createdAt: string;
  results: {
    id: string;
    text: string;
    numericValue?: number | null;
    unit?: string | null;
    comment: string;
    attachmentId: string | null;
    actorName: string;
    createdAt: string;
  }[];
  events: {
    id: string;
    action: string;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
    actorName: string;
    createdAt: string;
  }[];
};
