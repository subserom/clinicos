'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SpecialistData } from '../../../../../../packages/contracts/src/specialist';
import type { PharmacyOperationsData } from '../../../../../../packages/contracts/src/pharmacy-operations';
import { baghdadDay } from '../../../../../../packages/config/src/clinic-time';
import { useRequestIntent } from '../../../components/ui/use-request-intent';
import { api } from '../shared';
import ProductEditor from './product';
import StockCount, { InventoryMovements } from './stocktake';
import Returns from './returns';
import Finance from './finance';
import Shifts from './shifts';
import Reconciliation from './reconciliation';
export default function PharmacyOperations({
  data,
  view,
  base,
  refresh,
  can,
  onPending,
  salePane = 'shifts',
  returnInvoiceId,
  inventoryPane = 'products',
  inventoryProductId,
  onInventoryProductSelect,
  purchasePane = 'returns',
  reportPane = 'sales',
  reportFilter,
}: {
  data: SpecialistData;
  view: string;
  base: string;
  refresh: () => Promise<void>;
  can: (p: string) => boolean;
  onPending?: (pending: boolean) => void;
  salePane?: 'shifts' | 'returns';
  returnInvoiceId?: string | null;
  inventoryPane?: 'products' | 'batches' | 'stocktake' | 'movements';
  inventoryProductId?: string | null;
  onInventoryProductSelect?: (id: string | null) => void;
  purchasePane?: 'returns';
  reportPane?: 'sales' | 'profits' | 'inventory' | 'purchases' | 'debts';
  reportFilter?: { from: string; to: string; method: string };
}) {
  const [ops, setOps] = useState<PharmacyOperationsData | null>(null),
    [filter, setFilter] = useState({ from: baghdadDay(), to: baghdadDay(), method: 'all' }),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const intent = useRequestIntent(),
    inFlight = useRef(false),
    root = base + '/operations',
    activeFilter = reportFilter || filter,
    query = new URLSearchParams(activeFilter).toString();
  const reload = useCallback(async () => {
    const v = await api(root + '?' + query);
    setOps(v);
  }, [root, query]);
  useEffect(() => {
    setOps(null);
  }, [root, query]);
  useEffect(() => {
    let alive = true;
    api(root + '?' + query)
      .then((v) => {
        if (alive) {
          setOps(v);
          setError('');
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [root, query, data]);
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);
  const run = async (
    path: string,
    body: Record<string, unknown>,
    method: 'POST' | 'PATCH' = 'POST',
    keyed = true,
  ) => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    onPending?.(true);
    setError('');
    setMessage('');
    try {
      const envelope = intent({ path, body });
      await api(
        root + '/' + path,
        keyed ? { ...body, requestKey: envelope.requestKey } : body,
        method,
      );
      await refresh();
      await reload();
      intent.reset();
      setMessage('تم حفظ العملية وتحديث الأرصدة.');
      return true;
    } catch (e) {
      setError(
        (e as Error).message + ' إذا انقطع الرد، راجع السجل ثم أعد نفس الطلب دون تغيير الحقول.',
      );
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
      onPending?.(false);
    }
  };
  const a = ops
    ? {
        data,
        ops,
        busy,
        can,
        run,
        reload: async () => {
          await refresh();
          await reload();
        },
      }
    : null;
  return (
    <section className="special-operations" aria-label="عمليات الصيدلية" aria-busy={busy}>
      {view !== 'inventory' && view !== 'reports' && !(view === 'sales' && salePane === 'returns') && (
        <header className="card-heading">
          <h2>العمليات والسجلات الموثقة</h2>
          <button
            type="button"
            className="ui-button secondary"
            disabled={busy}
            onClick={() => {
              void reload().catch((e) => setError(e.message));
            }}
          >
            تحديث العمليات
          </button>
        </header>
      )}
      {view === 'reports' && !reportFilter && (
        <form
          className="ui-form"
          onSubmit={(e) => {
            e.preventDefault();
            const v = new FormData(e.currentTarget);
            setFilter({
              from: String(v.get('from')),
              to: String(v.get('to')),
              method: String(v.get('method')),
            });
          }}
        >
          <label>
            من تاريخ
            <input type="date" name="from" defaultValue={filter.from} required />
          </label>
          <label>
            إلى تاريخ
            <input type="date" name="to" defaultValue={filter.to} required />
          </label>
          <label>
            طريقة تحصيل الفترة
            <select name="method" defaultValue={filter.method}>
              <option value="all">كل الطرق</option>
              <option value="cash">نقداً</option>
              <option value="card">بطاقة</option>
              <option value="transfer">تحويل</option>
              <option value="unrecorded">غير مسجلة</option>
            </select>
          </label>
          <button className="ui-button">تطبيق فترة العمليات</button>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!ops && !error && <p role="status">جارٍ تحميل العمليات…</p>}
      {a && (
        <fieldset disabled={busy} className="special-ops-fields">
          {view === 'inventory' && inventoryPane === 'products' && can('pharmacy.manage') && (
            <ProductEditor
              a={a}
              selectedId={inventoryProductId}
              onSelect={onInventoryProductSelect}
            />
          )}
          {view === 'inventory' && inventoryPane === 'stocktake' && can('pharmacy.manage') && (
            <StockCount a={a} />
          )}
          {view === 'inventory' && inventoryPane === 'movements' && can('pharmacy.manage') && (
            <InventoryMovements a={a} />
          )}
          {((view === 'sales' && salePane === 'shifts') ||
            (view === 'reports' && reportPane === 'sales')) &&
            (can('pharmacy.sell') || can('finance.manage')) && <Shifts a={a} />}
          {((view === 'sales' && salePane === 'returns') ||
            (view === 'purchases' && purchasePane === 'returns')) && can('pharmacy.manage') && (
            <Returns a={a} kind={view === 'purchases' ? 'purchase' : 'sale'} initialInvoiceId={returnInvoiceId} />
          )}
          {view === 'reports' && reportPane === 'profits' && can('finance.manage') && (
            <Finance a={a} filter={activeFilter} />
          )}
          {view === 'reports' && reportPane === 'profits' && data.owner && <Reconciliation a={a} />}
        </fieldset>
      )}
    </section>
  );
}


