'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { date, describeError, ErrorBox, Field, useLoad, type Api, type Visit } from './shared';
import type { OrderDocument } from './documents-types';

export type ResultNotice = { id: string; visitId: string; patientId: string; resultId: string };
export type ResultSelection = { visitId: string; resultId: string; noticeId?: string };
type Kind = 'lab' | 'xray' | 'ultrasound' | 'ct' | 'mri';
const kinds: Record<Kind, string> = {
  lab: 'تحاليل مختبرية',
  xray: 'أشعة سينية',
  ultrasound: 'تصوير بالموجات فوق الصوتية',
  ct: 'تصوير مقطعي',
  mri: 'تصوير بالرنين المغناطيسي',
};
const orderStatus = {
  draft: 'مسودة',
  requested: 'بانتظار النتيجة',
  sent: 'بانتظار النتيجة',
  result_received: 'النتيجة متاحة',
  reviewed: 'النتيجة متاحة',
  cancelled: 'ملغى',
};

export function WorkbenchDialog({
  title,
  close,
  children,
  busy = false,
  language = 'ar',
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
  busy?: boolean;
  language?: 'ar' | 'en';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    ref.current?.querySelector<HTMLElement>('[data-dialog-focus]')?.focus();
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      aria-label={title}
      className="ui-dialog workbench-dialog"
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="card-heading no-print">
        <h2>{title}</h2>
        <button className="icon-button" aria-label={language === 'ar' ? 'إغلاق' : 'Close'} disabled={busy} onClick={close}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>,
    document.body,
  );
}


export function PreviousExamResults({
  api, visitId, openResult,
}: { api: Api; visitId: string; openResult: (result: ResultSelection) => void }) {
  const [open, setOpen] = useState(false);
  const { value, error, loading } = useLoad<{ rows: OrderDocument[] }>(
    api, open ? `visits/${visitId}/orders?history=1` : '',
  );
  const prior = value?.rows.filter((row) => row.visitId !== visitId && row.results.length);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>نتائج الفحوص المسجّلة في زيارات سابقة</summary>
      <ErrorBox message={error} />
      {loading && open && <p role="status">جارٍ تحميل نتائج الفحوص…</p>}
      {prior?.length === 0 && <p>لا توجد نتائج سابقة متاحة لهذه الزيارة.</p>}
      <ul>
        {prior?.flatMap((row) => row.results.map((result) => (
          <li key={result.id}>
            <button type="button" className="text-button"
              onClick={() => openResult({ visitId: row.visitId, resultId: result.id })}>
              {row.title} · {date(result.createdAt)}
              {result.numericValue != null && result.unit && <bdi> · {result.numericValue} {result.unit}</bdi>}
            </button>
          </li>
        )))}
      </ul>
    </details>
  );
}
export function RequestExams({
  api,
  visit,
  close,
  submitted,
}: {
  api: Api;
  visit: Visit;
  close: () => void;
  submitted: () => void;
}) {
  const { value: catalog, error: catalogError } = useLoad<{ name: string; specialty: string }[]>(
    api,
    `visits/${visit.id}/orders/catalog`,
  );
  const [kind, setKind] = useState<Kind>('lab');
  const [query, setQuery] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<{ title: string; kind: Kind; requestKey: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const submission = useRef<{ signature: string; body: object[] } | null>(null);
  const filtered =
    catalog
      ?.filter(
        (item) =>
          (kind === 'lab') !== (item.specialty === 'radiology') &&
          item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      )
      .slice(0, 12) || [];
  function add(title: string) {
    const name = title.trim();
    if (
      !name ||
      items.length >= 30 ||
      items.some((item) => item.kind === kind && item.title === name)
    )
      return;
    setItems([...items, { kind, title: name, requestKey: crypto.randomUUID() }]);
    setQuery('');
  }
  return (
    <WorkbenchDialog title={`طلب فحص — ${visit.patient.name}`} close={close} busy={busy}>
      <form
        className="form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!items.length || pending.current) return;
          pending.current = true;
          setBusy(true);
          setError('');
          const signature = JSON.stringify({ items, notes });
          if (submission.current?.signature !== signature) {
            submission.current = {
              signature,
              body: items.map(({ kind, title }) => ({
                kind,
                title,
                details: notes,
                requestKey: crypto.randomUUID(),
              })),
            };
          }
          try {
            await api(`visits/${visit.id}/orders/request`, submission.current.body);
            submitted();
            close();
          } catch (cause) {
            setError(describeError(cause));
          } finally {
            pending.current = false;
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy} className="form">
          <label className="field">
            <span>نوع الفحص</span>
            <select
              value={kind === 'lab' ? 'lab' : 'imaging'}
              onChange={(e) => setKind(e.target.value === 'lab' ? 'lab' : 'xray')}
            >
              <option value="lab">تحاليل مختبرية</option>
              <option value="imaging">أشعة وتصوير</option>
            </select>
          </label>
          {kind !== 'lab' && (
            <label className="field">
              <span>طريقة التصوير</span>
              <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
                {Object.entries(kinds)
                  .filter(([key]) => key !== 'lab')
                  .map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <Field
            label="البحث في دليل الفحوص"
            data-dialog-focus
            value={query}
            maxLength={200}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add(query);
              }
            }}
          />
          <ErrorBox message={catalogError} />
          {filtered.length > 0 && (
            <div className="clinic-actions">
              {filtered.map((item) => (
                <button
                  type="button"
                  className="button secondary"
                  key={item.name}
                  onClick={() => add(item.name)}
                >
                  {item.name}
                </button>
              ))}
            </div>
          )}
          {query.trim() && (
            <button type="button" className="button secondary" onClick={() => add(query)}>
              إضافة الفحص المكتوب
            </button>
          )}
          <h3>الفحوص المطلوبة</h3>
          {items.map((item) => (
            <div key={item.requestKey} className="clinic-list-row">
              <span>
                {item.title} · {kinds[item.kind]}
              </span>
              <button
                type="button"
                className="text-button"
                aria-label={`إزالة ${item.title}`}
                onClick={() =>
                  setItems(items.filter((value) => value.requestKey !== item.requestKey))
                }
              >
                إزالة
              </button>
            </div>
          ))}
          <label className="field">
            <span>ملاحظات للجهة المنفّذة</span>
            <textarea
              dir="auto"
              rows={1}
              maxLength={4000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
        </fieldset>
        <ErrorBox message={error} />
        <div className="clinic-actions">
          <button className="button primary" disabled={busy || items.length === 0}>
            تأكيد الطلب
          </button>
          <button type="button" className="button secondary" disabled={busy} onClick={close}>
            إلغاء
          </button>
        </div>
      </form>
    </WorkbenchDialog>
  );
}

export function ExamsList({
  api,
  visit,
  tick,
  open,
}: {
  api: Api;
  visit: Visit;
  tick: number;
  open: (result: ResultSelection) => void;
}) {
  const { value, error } = useLoad<{ rows: OrderDocument[] }>(
    api,
    `visits/${visit.id}/orders?history=1`,
    tick,
  );
  const [print, setPrint] = useState<OrderDocument>();
  return (
    <>
      <ErrorBox message={error} />
      {!value && !error && <p>جارٍ تحميل الفحوص…</p>}
      {value?.rows.length === 0 && <p>لم تُطلب فحوص لهذه الزيارة بعد</p>}
      {value?.rows.map((row) => (
        <article key={row.id} className="clinic-card">
          <h3>{row.title}</h3>
          {row.visitId !== visit.id && <small>زيارة سابقة · {date(row.createdAt)}</small>}
          <p>{orderStatus[row.status]}</p>
          {row.results.map((result, index) => (
            <button
              key={result.id}
              className="button secondary"
              onClick={() => open({ visitId: row.visitId, resultId: result.id })}
            >
              عرض النتيجة{row.results.length > 1 ? ' ' + (index + 1).toLocaleString('ar-IQ') : ''}
            </button>
          ))}
          <button className="text-button" onClick={() => setPrint(row)}>
            تفاصيل الطلب
          </button>
        </article>
      ))}
      {print && (
        <WorkbenchDialog title="تفاصيل طلب الفحص" close={() => setPrint(undefined)}>
          <article className="workbench-print-body">
            <h3>{visit.clinic.name}</h3>
            <p>{visit.patient.name}</p>
            <h3>{print.title}</h3>
            <p>
              {date(print.createdAt)} · {orderStatus[print.status]}
            </p>
            <p className="preserve-lines">{print.details}</p>
          </article>
          <button className="button primary no-print" onClick={() => window.print()}>
            طباعة الطلب
          </button>
        </WorkbenchDialog>
      )}
    </>
  );
}

export function ExamResult({
  api,
  selection,
  notice,
  read,
  close,
}: {
  api: Api;
  selection: ResultSelection;
  notice?: ResultNotice;
  read: (id: string) => void;
  close: () => void;
}) {
  const { value, error } = useLoad<{ rows: OrderDocument[]; restricted: boolean }>(
    api,
    `visits/${selection.visitId}/orders`,
  );
  const order = value?.rows.find((item) =>
    item.results.some((result) => result.id === selection.resultId),
  );
  const result = order?.results.find((item) => item.id === selection.resultId);
  const eventId = selection.noticeId || notice?.id;
  const [markError, setMarkError] = useState('');
  const [retry, setRetry] = useState(0);
  const [attachment, setAttachment] = useState<string>();
  useEffect(() => {
    if (!result || !eventId) return;
    let active = true;
    void api(`notifications/${eventId}`, { read: true }, 'PATCH')
      .then(() => {
        if (active) {
          setMarkError('');
          read(eventId);
        }
      })
      .catch((e) => {
        if (active) setMarkError(describeError(e));
      });
    return () => {
      active = false;
    };
  }, [result, eventId, api, read, retry]);
  useEffect(
    () => () => {
      if (attachment) URL.revokeObjectURL(attachment);
    },
    [attachment],
  );
  return (
    <WorkbenchDialog title={order ? `نتيجة الفحص — ${order.title}` : 'نتيجة الفحص'} close={close}>
      <ErrorBox message={error || markError} />
      {markError && (
        <button className="text-button" onClick={() => setRetry((n) => n + 1)}>
          إعادة المحاولة
        </button>
      )}
      {!value && !error && <p>جارٍ تحميل النتيجة…</p>}
      {value && !result && <p>النتيجة غير متاحة لهذه الزيارة.</p>}
      {result && (
        <article>
          <p>{date(result.createdAt)}</p>
          <p className="preserve-lines">{result.text}</p>
          {result.numericValue != null && result.unit && (
            <p>
              <bdi>
                {result.numericValue} {result.unit}
              </bdi>
            </p>
          )}
          {result.comment && <p>تعليق الطبيب: {result.comment}</p>}
          {result.attachmentId && !value?.restricted && !attachment && (
            <button
              className="button secondary"
              onClick={() =>
                void api<{ downloadBase64: string; mime: string }>(
                  `attachments/${result.attachmentId}?format=json`,
                )
                  .then((file) => {
                    const bytes = Uint8Array.from(atob(file.downloadBase64), (c) =>
                      c.charCodeAt(0),
                    );
                    setAttachment(URL.createObjectURL(new Blob([bytes], { type: file.mime })));
                  })
                  .catch((e) => setMarkError(describeError(e)))
              }
            >
              عرض التقرير المرفق
            </button>
          )}
          {attachment && (
            <iframe title="التقرير المرفق" src={attachment} className="workbench-attachment" />
          )}
        </article>
      )}
    </WorkbenchDialog>
  );
}
