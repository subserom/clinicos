'use client';
import { useEffect, useState } from 'react';
import type {
  ReconciliationMapping,
  ReconciliationPreview,
  ReconciliationRecord,
} from '../../../../../../packages/contracts/src/pharmacy-reconciliation';
import { api, money, date } from '../shared';
import type { OpsProps } from './context';
import ReconciliationLine from './reconciliation-line';

type MappingLine = ReconciliationMapping['lines'][number];
export default function Reconciliation({ a }: { a: OpsProps }) {
  const [id, setId] = useState(''),
    [lines, setLines] = useState<MappingLine[]>([]),
    [sourceReference, setSource] = useState(''),
    [reason, setReason] = useState(''),
    [review, setReview] = useState<ReconciliationPreview | null>(null),
    [confirmed, setConfirmed] = useState(false),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(''),
    [history, setHistory] = useState<ReconciliationRecord[]>([]),
    [historyError, setHistoryError] = useState(''),
    [retry, setRetry] = useState(0);
  const root = '/api/specialist/PharmaOS/' + a.data.branch.id + '/operations/reconciliations',
    invoice = a.data.invoices.find((i) => i.id === id),
    candidates = a.data.invoices.filter(
      (i) =>
        ['sale', 'purchase'].includes(i.kind) && !a.ops.lines.some((l) => l.invoiceId === i.id),
    );
  useEffect(() => {
    let alive = true;
    api(root)
      .then((v) => {
        if (alive) {
          setHistory(v);
          setHistoryError('');
        }
      })
      .catch((e) => {
        if (alive) setHistoryError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [root, a.ops, retry]);
  const invalidate = () => {
    setReview(null);
    setConfirmed(false);
    setError('');
  };
  const updateLine = (position: number, line: MappingLine) => {
    invalidate();
    setLines((v) => v.map((l) => (l.position === position ? line : l)));
  };
  const mapping = { invoiceId: id, sourceReference, reason, lines };
  return (
    <section className="ui-card" aria-label="مطابقة الفواتير التاريخية">
      <h3>مطابقة الفواتير التاريخية</h3>
      <p>
        للمالك فقط. طابق الأصناف والوحدات والتشغيلات مع مستندك الأصلي. لا نستنتجها من الاسم أو
        الرصيد الحالي. تثبيت المطابقة يتيح حساب الكلفة والمرتجع، ولا يغيّر أصل الفاتورة أو الدفعات
        أو كمية المخزون.
      </p>
      <p>
        إذا ما عندك دليل على التشغيلة والكلفة التاريخية، اترك الفاتورة بدون مطابقة. لا توجد إمكانية
        لتعديل المطابقة بعد تثبيتها.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <fieldset disabled={a.busy || loading} className="special-ops-fields">
        <form
          className="ui-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setLoading(true);
            invalidate();
            try {
              setReview(await api(root + '/preview', mapping));
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setLoading(false);
            }
          }}
        >
          <label>
            الفاتورة التاريخية
            <select
              required
              value={id}
              onChange={(e) => {
                const v = a.data.invoices.find((i) => i.id === e.target.value);
                setId(e.target.value);
                invalidate();
                setLines(
                  v?.lines.map((_, position) => ({
                    position,
                    productId: '',
                    unitLabel: '',
                    factor: 1,
                    allocations: [{ batchId: '', quantity: 0 }],
                  })) || [],
                );
              }}
            >
              <option value="">اختر فاتورة غير مطابقة</option>
              {candidates.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.reference} — {i.kind === 'sale' ? 'بيع' : 'شراء'} — {money(i.total)}
                </option>
              ))}
            </select>
          </label>
          <label>
            مرجع مستند المطابقة
            <input
              dir="auto"
              required
              minLength={3}
              maxLength={200}
              value={sourceReference}
              onChange={(e) => {
                setSource(e.target.value);
                invalidate();
              }}
            />
          </label>
          <label>
            سبب المطابقة
            <input
              dir="auto"
              required
              minLength={3}
              maxLength={500}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                invalidate();
              }}
            />
          </label>
          {!candidates.length && <p role="status">ماكو فواتير تاريخية تحتاج مطابقة.</p>}
          {invoice && (
            <div className="full">
              {lines.map((l) => {
                return (
                  <ReconciliationLine
                    key={l.position}
                    l={l}
                    original={invoice.lines[l.position]}
                    products={a.data.products}
                    updateLine={updateLine}
                  />
                );
              })}
            </div>
          )}
          <button className="ui-button secondary" disabled={!id}>
            {loading ? 'جارٍ فحص المطابقة…' : 'معاينة المطابقة'}
          </button>
        </form>
        {review && (
          <section aria-label="معاينة المطابقة" className="ui-card">
            <h4>{review.reference}: معاينة قبل التثبيت</h4>
            <p>
              إجمالي الفاتورة {money(review.total)} · الكلفة المطابقة {money(review.cost)}
            </p>
            <ul>
              {review.lines.map((l) => (
                <li key={l.position}>
                  {l.originalName} ← {l.productName} · {l.quantity} {l.unitLabel} · التحويل{' '}
                  {l.factor} · الكلفة {money(l.cost)}
                  <ul>
                    {l.allocations.map((b) => (
                      <li key={b.batchId}>
                        {b.batch}: {b.quantity} وحدة أساسية × {money(b.unitCost)}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              أؤكد مطابقة جميع السطور والتشغيلات وكلفها للمستند الأصلي، وأفهم أن السجل نهائي ولا
              يغيّر المخزون أو الدفعات.
            </label>
            <button
              type="button"
              className="ui-button"
              disabled={!confirmed}
              onClick={async () => {
                if (
                  await a.run('reconciliations', {
                    ...mapping,
                    previewHash: review.previewHash,
                    confirmed: true,
                  })
                ) {
                  setId('');
                  setLines([]);
                  setSource('');
                  setReason('');
                  invalidate();
                }
              }}
            >
              تثبيت المطابقة الموثقة
            </button>
          </section>
        )}
      </fieldset>
      <details>
        <summary>سجل المطابقات</summary>
        {historyError && (
          <p role="alert">
            {historyError}{' '}
            <button
              type="button"
              className="ui-button secondary"
              onClick={() => setRetry((v) => v + 1)}
            >
              إعادة تحميل السجل
            </button>
          </p>
        )}
        {!historyError && !history.length && <p>لا توجد مطابقات مثبتة.</p>}
        <ul>
          {history.map((r) => (
            <li key={r.id}>
              {a.data.invoices.find((i) => i.id === r.invoiceId)?.reference || 'فاتورة محفوظة'} ·{' '}
              {date(r.createdAt)} · مرجع {r.sourceReference} · {r.reason} · مؤكدة من المالك
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
