import type { Api, Visit } from './shared';
/** Resolve a preference afresh; the start endpoint remains the authorization authority. */
export async function nextPatient(
  api: Api,
  canUseForms: boolean,
  options: { queueId?: string; serviceName?: string; formAssignmentId?: string } = {},
): Promise<Visit> {
  let formAssignmentId = options.formAssignmentId;
  if (canUseForms && formAssignmentId === undefined) {
    const preference = await api<{ assignmentId: string | null }>('medical-forms/preference');
    if (preference.assignmentId) {
      const allowed = await api<{ id: string }[]>('medical-forms/assignments?available=1');
      if (allowed.some((r) => r.id === preference.assignmentId))
        formAssignmentId = preference.assignmentId;
    }
  }
  return api<Visit>(options.queueId ? `queue/${options.queueId}/start` : 'call-next', {
    ...(options.serviceName ? { serviceName: options.serviceName } : {}),
    ...(canUseForms && formAssignmentId ? { formAssignmentId } : {}),
  });
}
