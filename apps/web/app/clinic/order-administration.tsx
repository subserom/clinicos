'use client';
import { useEffect, useState } from 'react';
import { type Api, ErrorBox, describeError, date } from './shared';
import {
  orderStates,
  type OrderState,
} from '../../../../packages/contracts/src/clinical-documents';
import { useDocumentIntent } from './use-document-intent';
export default function OrderAdministration({
  api,
  visitId,
  canDispatch,
  close,
}: {
  api: Api;
  visitId: string;
  canDispatch: boolean;
  close: () => void;
}) {
  const [rows, setRows] =
      useState<{ id: string; revision: number; status: OrderState; createdAt: string }[]>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const intent = useDocumentIntent();
  const load = async () => {
    try {
      setRows(await api(`visits/${visitId}/orders-administration`));
      setError('');
    } catch (e) {
      setError(describeError(e));
    }
  };
  useEffect(() => {
    void load();
  }, [api, visitId]);
  return (
    <div className="clinic-dialog-backdrop">
      <section
        className="clinic-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="متابعة الطلبات إدارياً"
      >
        <h2>متابعة الطلبات إدارياً</h2>
        <p>حالات إدارية فقط؛ المحتوى السريري والنتائج والوصفة خاصة بالطبيب.</p>
        <ErrorBox message={error} />
        {!rows && !error && <p>جارٍ تحميل الحالات…</p>}
        {rows && !rows.length && <p>لا توجد طلبات مرتبطة بهذه الزيارة.</p>}
        {rows?.map((row) => (
          <div className="clinic-card" key={row.id}>
            <b>طلب فحص · {orderStates[row.status]}</b>
            <p>{date(row.createdAt)}</p>
            <small>المرجع: {row.id}</small>
            {canDispatch && row.status === 'requested' && (
              <button
                className="button secondary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api(
                      `visits/${visitId}/orders/${row.id}/manual-dispatch`,
                      intent({ revision: row.revision }),
                    );
                    await load();
                  } catch (e) {
                    setError(describeError(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                توثيق الإرسال اليدوي
              </button>
            )}
          </div>
        ))}
        <div className="clinic-actions">
          <button className="button secondary" onClick={() => void load()}>
            إعادة المحاولة
          </button>
          <button className="button secondary" onClick={close}>
            إغلاق المتابعة الإدارية
          </button>
        </div>
      </section>
    </div>
  );
}
