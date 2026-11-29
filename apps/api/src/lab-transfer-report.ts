import type { LabRequest } from '@prisma/client';
import type { LabSnapshot } from '../../../packages/contracts/src/laboratory';
import { labFields } from '../../../packages/contracts/src/specialist';
/** Formatting only: preserve recorded units and option meanings, never interpret a medical result. */
export function labTransferReport(
  request: Pick<
    LabRequest,
    'service' | 'specialty' | 'templateSnapshot' | 'details' | 'resultValues' | 'approvedAt'
  >,
  reference: string,
) {
  const snapshot = request.templateSnapshot as LabSnapshot | null;
  const details = request.details as Record<string, string>,
    values = request.resultValues as Record<string, unknown>;
  const fields = snapshot?.definition.fields || [];
  const value = (key: string, v: unknown) => {
    const field = fields.find((f) => f.id === key);
    if (field?.type === 'select')
      return field.options.find((o) => o.value === v)?.label || String(v);
    if (v && typeof v === 'object' && !Array.isArray(v) && 'value' in v && 'unit' in v)
      return String(v.value) + ' ' + String(v.unit);
    return typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
  };
  return [
    request.service,
    'مرجع التحويل: ' + reference,
    ...Object.entries(details)
      .filter(([, v]) => !!v)
      .map(
        ([k, v]) =>
          (labFields[request.specialty as keyof typeof labFields]?.find((f) => f.key === k)
            ?.label || k) +
          ': ' +
          v,
      ),
    ...Object.entries(values).map(
      ([k, v]) => (fields.find((f) => f.id === k)?.label || k) + ': ' + value(k, v),
    ),
    'اعتمد في: ' + request.approvedAt!.toISOString(),
  ].join('\n');
}
