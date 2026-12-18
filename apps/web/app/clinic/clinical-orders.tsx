'use client';
import { maxAttachmentBytes } from '../../../../packages/contracts/src/attachments';
import { useEffect, useState } from 'react';
import { type Api, Panel, Field, ErrorBox, describeError, date } from './shared';
import {
  orderKinds,
  orderStates,
  transitions,
  type OrderState,
} from '../../../../packages/contracts/src/clinical-documents';
import type { OrderDocument } from './documents-types';
import { useDocumentIntent } from './use-document-intent';
type Listing = {
  rows: OrderDocument[];
  attachments: { id: string; filename: string }[];
  restricted: boolean;
};
export default function ClinicalOrders({
  api,
  visitId,
  patientId,
  writable,
  canDispatch,
  onPending,
  refreshTick = 0,
  resultsInWorkbench = false,
}: {
  api: Api;
  visitId: string;
  patientId: string;
  writable: boolean;
  canDispatch: boolean;
  onPending: (v: boolean) => void;
  refreshTick?: number;
  resultsInWorkbench?: boolean;
}) {
  const [data, setData] = useState<Listing>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [kind, setKind] = useState<keyof typeof orderKinds>('lab'),
    [title, setTitle] = useState(''),
    [details, setDetails] = useState(''),
    [children, setChildren] = useState<Record<string, boolean>>({});
  const intent = useDocumentIntent();
  const load = async () => {
    try {
      setData(await api<Listing>(`visits/${visitId}/orders`));
      setError('');
    } catch (e) {
      setError(describeError(e));
    }
  };
  useEffect(() => {
    void load();
  }, [api, visitId, refreshTick]);
  const dirty = !!(busy || title || details || Object.values(children).some(Boolean));
  useEffect(() => onPending(dirty), [dirty, onPending]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  return (
    <Panel title="طلبات الفحوص والنتائج">
      <ErrorBox message={error} />
      {dirty && <p role="status">تعديلات طلب أو نتيجة معلقة — احفظ قبل مغادرة الزيارة</p>}
      {!data && !error && <p role="status">جارٍ تحميل الطلبات…</p>}
      <button className="text-button" disabled={busy} onClick={() => void load()}>
        تحديث الطلبات
      </button>
      {writable && (
        <fieldset className="control-stack" disabled={busy}>
          <legend>طلب فحص جديد</legend>
          <label className="field">
            نوع الفحص
            <select
              aria-label="نوع طلب الفحص"
              value={kind}
              onChange={(e) => setKind(e.target.value as typeof kind)}
            >
              {Object.entries(orderKinds).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <Field
            label="اسم الفحص المطلوب"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
          />
          <label className="field">
            التفاصيل السريرية
            <textarea
              dir="auto"
              rows={1}
              aria-label="تفاصيل طلب الفحص"
              value={details}
              maxLength={4000}
              onChange={(e) => setDetails(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="button primary"
            disabled={!title.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await api(`visits/${visitId}/orders`, intent({ kind, title, details }));
                setTitle('');
                setDetails('');
                await load();
              } catch (e) {
                setError(describeError(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            حفظ مسودة طلب الفحص
          </button>
        </fieldset>
      )}
      {data && !data.rows.length && <p>لا توجد طلبات فحوص لهذه الزيارة.</p>}
      {data?.rows.map((row) => (
        <OrderCard
          key={row.id}
          row={row}
          api={api}
          visitId={visitId}
          patientId={patientId}
          data={data}
          resultsInWorkbench={resultsInWorkbench}
          writable={writable}
          canDispatch={canDispatch}
          refresh={load}
          onPending={(v) =>
            setChildren((old) => (old[row.id] === v ? old : { ...old, [row.id]: v }))
          }
        />
      ))}
    </Panel>
  );
}
function OrderCard({
  row,
  api,
  visitId,
  patientId,
  data,
  resultsInWorkbench,
  writable,
  canDispatch,
  refresh,
  onPending,
}: {
  row: OrderDocument;
  api: Api;
  visitId: string;
  patientId: string;
  data: Listing;
  resultsInWorkbench: boolean;
  writable: boolean;
  canDispatch: boolean;
  refresh: () => Promise<void>;
  onPending: (v: boolean) => void;
}) {
  const [text, setText] = useState(''),
    [measurement, setMeasurement] = useState(''),
    [unit, setUnit] = useState(''),
    [comment, setComment] = useState(''),
    [file, setFile] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [edit, setEdit] = useState(false),
    [editTitle, setEditTitle] = useState(row.title),
    [editDetails, setEditDetails] = useState(row.details);
  const intent = useDocumentIntent();
  const dirty = !!(
    busy ||
    text ||
    measurement ||
    unit ||
    comment ||
    file ||
    (edit && (editTitle !== row.title || editDetails !== row.details))
  );
  useEffect(() => onPending(dirty), [dirty, onPending]);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      setText('');
      setMeasurement('');
      setUnit('');
      setComment('');
      setFile('');
      setEdit(false);
      await refresh();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };
  const change = (status: OrderState) =>
    void run(() =>
      api(
        `visits/${visitId}/orders/${row.id}/status`,
        intent({ revision: row.revision, status, comment }),
        'PATCH',
      ),
    );
  return (
    <section className="clinic-card" aria-label={'طلب ' + row.title}>
      <h3>{row.title}</h3>
      <p>
        {orderKinds[row.kind as keyof typeof orderKinds]} · {orderStates[row.status]}
      </p>
      <p className="preserve-lines">{row.details}</p>
      <small>{date(row.createdAt)}</small>
      <ErrorBox message={error} />
      {writable && row.status === 'draft' && (
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => {
            if (!edit) {
              setEditTitle(row.title);
              setEditDetails(row.details);
            }
            if (edit && dirty && !window.confirm('إلغاء تعديلات مسودة الطلب غير المحفوظة؟')) return;
            setEdit((v) => !v);
          }}
        >
          تعديل مسودة الطلب
        </button>
      )}
      {edit && (
        <fieldset className="control-stack" disabled={busy}>
          <Field
            label={'تعديل اسم الفحص ' + row.title}
            value={editTitle}
            maxLength={200}
            onChange={(e) => setEditTitle(e.target.value)}
          />
          <Field
            label={'تعديل تفاصيل الفحص ' + row.title}
            value={editDetails}
            maxLength={4000}
            onChange={(e) => setEditDetails(e.target.value)}
          />
          <button
            className="button secondary"
            disabled={!editTitle.trim()}
            onClick={() =>
              void run(() =>
                api(
                  `visits/${visitId}/orders/${row.id}`,
                  intent({
                    revision: row.revision,
                    kind: row.kind,
                    title: editTitle,
                    details: editDetails,
                  }),
                  'PATCH',
                ),
              )
            }
          >
            حفظ تعديل الطلب
          </button>
        </fieldset>
      )}
      {!resultsInWorkbench &&
        row.results.map((result) => (
          <article className="clinic-correction" key={result.id}>
            <h4>النتيجة وصلت · {date(result.createdAt)}</h4>
            <p className="preserve-lines">{result.text}</p>
            {result.numericValue != null && result.unit && (
              <p>
                <bdi>
                  {result.numericValue} {result.unit}
                </bdi>
              </p>
            )}
            <p>تعليق الطبيب: {result.comment || '—'}</p>
            <small>سجّلها: {result.actorName}</small>
            {result.attachmentId && !data.restricted && (
              <button
                className="text-button"
                onClick={() => {
                  void api<{ downloadBase64: string; mime: string }>(
                    `attachments/${result.attachmentId}?format=json`,
                  )
                    .then((f) => {
                      const bytes = Uint8Array.from(atob(f.downloadBase64), (c) => c.charCodeAt(0));
                      const url = URL.createObjectURL(new Blob([bytes], { type: f.mime }));
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'clinical-result';
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(url), 1000);
                    })
                    .catch((e) => setError(describeError(e)));
                }}
              >
                تحميل المرفق الخاص
              </button>
            )}
          </article>
        ))}
      {writable && row.status !== 'cancelled' && (
        <fieldset className="control-stack" disabled={busy}>
          <legend>إجراءات الطلب والنتيجة</legend>
          {['requested', 'sent', 'result_received', 'reviewed'].includes(row.status) && (
            <>
              <label className="field">
                نص النتيجة
                <textarea
                  dir="auto"
                  rows={1}
                  aria-label={'نص النتيجة — ' + row.title}
                  maxLength={4000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
              {row.kind === 'lab' && (
                <div className="clinic-form-grid">
                  <Field
                    label="قيمة رقمية (اختيارية)"
                    type="number"
                    step="any"
                    value={measurement}
                    onChange={(e) => setMeasurement(e.target.value)}
                  />
                  <Field
                    label="وحدة القياس"
                    maxLength={40}
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                  />
                </div>
              )}
              {data.restricted ? (
                <p>هذا سجل مقيّد؛ إرفاق الملفات مؤجل. احفظ النتيجة النصية داخل الطلب المحمي.</p>
              ) : (
                <>
                  <label className="field">
                    المرفق الخاص
                    <select
                      aria-label={'مرفق النتيجة — ' + row.title}
                      value={file}
                      onChange={(e) => setFile(e.target.value)}
                    >
                      <option value="">بدون ملف</option>
                      {data.attachments.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.filename}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>رفع مرفق خاص · PDF أو PNG/JPEG حتى ٥ ميبيبايت</span>
                    <input
                      aria-label={'رفع مرفق النتيجة — ' + row.title}
                      type="file"
                      accept="application/pdf,image/png,image/jpeg"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        setBusy(true);
                        try {
                          if (f.size > maxAttachmentBytes) throw new Error('Attachment too large');
                          const contentBase64 = await new Promise<string>((resolve, reject) => {
                            const reader = new FileReader();
                            reader.onload = () => resolve(String(reader.result).split(',')[1]);
                            reader.onerror = reject;
                            reader.readAsDataURL(f);
                          });
                          const saved = await api<{ id: string }>(
                            `patients/${patientId}/attachments`,
                            { filename: f.name, mime: f.type, contentBase64 },
                          );
                          setFile(saved.id);
                          await refresh();
                        } catch (e) {
                          setError(describeError(e));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  </label>
                </>
              )}
            </>
          )}
          <label className="field">
            تعليق الطبيب
            <textarea
              dir="auto"
              rows={1}
              aria-label={'تعليق الطبيب — ' + row.title}
              maxLength={4000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
          {['requested', 'sent', 'result_received', 'reviewed'].includes(row.status) && (
            <button
              className="button primary"
              disabled={
                Boolean(measurement) !== Boolean(unit.trim()) ||
                (!text.trim() && !file && !measurement)
              }
              onClick={() =>
                void run(() =>
                  api(
                    `visits/${visitId}/orders/${row.id}/results`,
                    intent({
                      revision: row.revision,
                      text,
                      attachmentId: file || null,
                      comment,
                      ...(measurement
                        ? { measurement: { value: Number(measurement), unit: unit.trim() } }
                        : {}),
                    }),
                  ),
                )
              }
            >
              إضافة نتيجة مرتبطة بالطلب
            </button>
          )}
          <div className="clinic-actions">
            {transitions[row.status]
              .filter((s) => s !== 'sent' || canDispatch)
              .map((status) => (
                <button
                  key={status}
                  className="button secondary"
                  disabled={
                    !!text ||
                    !!file ||
                    !!measurement ||
                    !!unit ||
                    edit ||
                    (status === 'reviewed' && !comment.trim())
                  }
                  onClick={() => change(status)}
                >
                  {status === 'requested'
                    ? 'اعتماد الطلب'
                    : status === 'sent'
                      ? 'توثيق الإرسال اليدوي'
                      : status === 'reviewed'
                        ? 'توثيق مراجعة النتيجة'
                        : 'إلغاء الطلب'}
                </button>
              ))}
          </div>
          <p>
            توثيق الإرسال اليدوي لا ينقل البيانات. للإرسال الفعلي استخدم «إرسال طلب أو وصفة إلى جهة
            مرتبطة» واختر الجهة المقصودة.
          </p>
        </fieldset>
      )}
      <details>
        <summary>سجل تغييرات الطلب والنتائج</summary>
        {row.events.map((event) => (
          <div key={event.id} className="clinic-correction">
            <b>
              {event.actorName} · {date(event.createdAt)}
            </b>
            <p>
              {(
                {
                  created: 'إنشاء مسودة',
                  'draft.edited': 'تعديل المسودة',
                  'dispatched.manually': 'توثيق الإرسال اليدوي',
                  'dispatched.connected': 'إرسال إلى جهة مرتبطة',
                  'status.changed': 'تغيير الحالة',
                  'result.received': 'إضافة نتيجة',
                } as Record<string, string>
              )[event.action] || event.action}
            </p>
            <p>
              {typeof event.before.status === 'string'
                ? orderStates[event.before.status as OrderState]
                : '—'}{' '}
              ←{' '}
              {typeof event.after.status === 'string'
                ? orderStates[event.after.status as OrderState]
                : '—'}
            </p>
            {event.action === 'draft.edited' && (
              <>
                <p>
                  قبل: {String(event.before.title || '')} · {String(event.before.details || '')}
                </p>
                <p>
                  بعد: {String(event.after.title || '')} · {String(event.after.details || '')}
                </p>
              </>
            )}
            {!!event.after.doctorComment && (
              <p>تعليق المراجعة: {String(event.after.doctorComment)}</p>
            )}
          </div>
        ))}
      </details>
      <button className="text-button" disabled={busy} onClick={() => void refresh()}>
        إعادة تحميل حالة الطلب
      </button>
    </section>
  );
}
