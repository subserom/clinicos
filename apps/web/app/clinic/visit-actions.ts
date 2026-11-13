import type { Api, Visit } from './shared';
/** Resolve a preference afresh; the start endpoint remains the authorization authority. */
export async function nextPatient(api: Api, canUseForms: boolean): Promise<Visit> {
  let formAssignmentId: string | undefined;
  if (canUseForms) {
    const preference = await api<{ assignmentId: string | null }>('medical-forms/preference');
    if (preference.assignmentId) {
      const allowed = await api<{ id: string }[]>('medical-forms/assignments?available=1');
      if (allowed.some((r) => r.id === preference.assignmentId))
        formAssignmentId = preference.assignmentId;
    }
  }
  return api<Visit>('call-next', formAssignmentId ? { formAssignmentId } : {});
}
