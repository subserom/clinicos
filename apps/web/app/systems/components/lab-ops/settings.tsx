'use client';
import { useLabOperations } from './use-operations';
import Catalog from './catalog';
import { LabSchedule } from './appointments';
import type { labFields } from '../../../../../../packages/contracts/src/specialist';
export default function LabSettings({
  base,
  specialty,
}: {
  base: string;
  specialty: keyof typeof labFields;
}) {
  const ops = useLabOperations(base, specialty, true);
  return (
    <div className="special-operations">
      {ops.error && (
        <p className="ui-error" role="alert">
          {ops.error}
          <button
            className="ui-button secondary"
            onClick={() => {
              void ops.reload().catch(() => {});
            }}
          >
            إعادة المحاولة
          </button>
        </p>
      )}
      {ops.message && <p role="status">{ops.message}</p>}
      {!ops.data && !ops.error && <p role="status">جارٍ تحميل إعدادات الاختصاص…</p>}
      {ops.data && (
        <>
          <Catalog ops={ops} specialty={specialty} />
          <LabSchedule key={ops.data.profile.version} ops={ops} />
        </>
      )}
    </div>
  );
}
