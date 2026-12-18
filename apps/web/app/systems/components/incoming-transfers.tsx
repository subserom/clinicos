'use client';
import { useEffect, useState } from 'react';
import { api } from './shared';
import IncomingRow from './incoming-transfer-row';
import { useRequestIntent } from '../../components/ui/use-request-intent';
import { type TransferRow } from '../../../../../packages/contracts/src/system-connections';
import type { SpecialistData } from '../../../../../packages/contracts/src/specialist';
import type { LabOperationsData } from '../../../../../packages/contracts/src/laboratory';
export default function IncomingTransfers({
  base,
  system,
  specialty,
  data,
  can,
  refresh,
  go,
  onPending,
}: {
  base: string;
  system: string;
  specialty?: string;
  data: SpecialistData;
  can: (p: string) => boolean;
  refresh: () => Promise<void>;
  go: (view: string) => void;
  onPending: (v: boolean) => void;
}) {
  const [rows, setRows] = useState<TransferRow[]>([]),
    [catalog, setCatalog] = useState<LabOperationsData['catalog']>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [loaded, setLoaded] = useState(false);
  const query = specialty ? '?specialty=' + specialty : '',
    root = base + '/transfers',
    intent = useRequestIntent();
  const load = async () => {
    setRows(await api(root + query));
    if (system === 'LabOS' && (can('lab.results') || can('lab.approve'))) {
      const v = await api(base + '/operations' + query);
      setCatalog(v.catalog);
    }
    setLoaded(true);
  };
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, [root, query, data]);
  useEffect(() => {
    onPending(busy);
    return () => onPending(false);
  }, [busy, onPending]);
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);
  const run = async (row: TransferRow, action: string, extra: Record<string, unknown> = {}) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api(
        root + '/' + row.id + '/' + action + query,
        intent({ version: row.version, ...extra }),
      );
      await refresh();
      await load();
      intent.reset();
      setMessage('تم حفظ حالة التحويل.');
    } catch (e) {
      setError((e as Error).message + ' إذا انقطع الرد، حدّث القائمة ثم أعد نفس الطلب.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className={loaded && !rows.length && !error ? 'ui-card transfers-empty' : 'ui-card'}
      aria-label="التحويلات الواردة من العيادات"
    >
      <h2>التحويلات الواردة من العيادات</h2>
      <p className="transfers-description">
        استلام مستند محدد من جهة مرتبطة؛ لا يتيح فتح ملف المريض الأصلي. آخر ١٠٠ تحويل لهذا الموقع
        والاختصاص.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!loaded && !error && <p role="status">جارٍ تحميل التحويلات…</p>}
      <button
        type="button"
        className="ui-button secondary"
        disabled={busy}
        onClick={() => {
          setError('');
          void load().catch((e) => setError(e.message));
        }}
      >
        تحديث التحويلات الواردة
      </button>
      {loaded && !rows.length && <p>لا توجد تحويلات واردة متاحة.</p>}
      <fieldset disabled={busy} className="special-ops-fields">
        {rows.map((row) => (
          <IncomingRow
            key={row.id}
            row={row}
            base={base}
            data={data}
            catalog={catalog}
            can={can}
            run={run}
            go={go}
          />
        ))}
      </fieldset>
    </section>
  );
}
