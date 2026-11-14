'use client';
import { useEffect, useState } from 'react';
import type { Api, Visit } from './shared';
import { describeError } from './shared';
import { labLabels } from '../../../../packages/contracts/src/platform';
import { useDocumentIntent } from './use-document-intent';
import {
  transferStates,
  type TransferRow,
} from '../../../../packages/contracts/src/system-connections';
import type { PrescriptionDocument, OrderDocument } from './documents-types';
export default function ConnectedTransfers({
  api,
  visit,
  can,
  onPending,
}: {
  api: Api;
  visit: Visit;
  can: (p: string) => boolean;
  onPending: (v: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  if (visit.mentalHealth)
    return <p>السجل مقيّد؛ إرساله لجهة أخرى غير متاح. بياناته تبقى ضمن صلاحيات العيادة.</p>;
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>إرسال طلب أو وصفة إلى جهة مرتبطة</summary>
      {open && <Transfers api={api} visit={visit} can={can} onPending={onPending} />}
    </details>
  );
}
function Transfers({
  api,
  visit,
  can,
  onPending,
}: {
  api: Api;
  visit: Visit;
  can: (p: string) => boolean;
  onPending: (v: boolean) => void;
}) {
  const root = `visits/${visit.id}/transfers`;
  const [rows, setRows] = useState<TransferRow[]>([]),
    [connections, setConnections] = useState<
      { id: string; kind: string; specialty: string; targetName: string }[]
    >([]),
    [docs, setDocs] = useState<
      { id: string; title: string; revision: number; kind: string; specialty: string }[]
    >([]),
    [doc, setDoc] = useState(''),
    [connection, setConnection] = useState(''),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [loaded, setLoaded] = useState(false);
  const intent = useDocumentIntent();
  const load = async () => {
    const [incoming, links, orders, rx] = await Promise.all([
      api<TransferRow[]>(root),
      api<typeof connections>(root + '/connections'),
      api<{ rows: OrderDocument[] }>(`visits/${visit.id}/orders`),
      api<PrescriptionDocument>(`visits/${visit.id}/prescription`),
    ]);
    setRows(incoming);
    setConnections(links);
    setLoaded(true);
    const options =
      can('orders.manage') && can('orders.dispatch')
        ? orders.rows
            .filter((o) => ['requested', 'sent'].includes(o.status))
            .map((o) => ({
              id: o.id,
              title: o.title,
              revision: o.revision,
              kind: 'lab',
              specialty: o.kind === 'other' ? 'any' : o.kind === 'lab' ? 'pathology' : 'radiology',
            }))
        : [];
    if (can('prescriptions.manage') && rx.completed && rx.original)
      options.push({
        id: 'prescription',
        title: 'الوصفة المعتمدة — إصدار ' + rx.revision,
        revision: rx.revision,
        kind: 'pharmacy',
        specialty: '',
      });
    setDocs(options);
  };
  useEffect(() => {
    void load().catch((e) => setError(describeError(e)));
    return () => onPending(false);
  }, [api, visit.id]);
  useEffect(() => onPending(busy), [busy, onPending]);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setError(describeError(e) + ' إذا انقطع الرد، أعد نفس العملية دون تغيير الحقول.');
    } finally {
      setBusy(false);
    }
  };
  const selected = docs.find((d) => d.id === doc),
    targets = connections.filter(
      (c) =>
        c.kind === selected?.kind &&
        (selected?.specialty === 'any' || c.specialty === selected?.specialty),
    );
  return (
    <section className="ui-card" aria-label="إرسال واستلام بين الأنظمة">
      <h3>إرسال واستلام بين الأنظمة</h3>
      <p>
        تُشارك نسخة من الطلب أو الوصفة واسم المريض والعمر المسجل والجنس واسم الطبيب فقط. السجل الطبي
        الكامل والمرفقات لا تُشارك. الوصفة تُرسل بعد إكمال الزيارة.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!loaded && !error && <p role="status">جارٍ تحميل الجهات والتحويلات…</p>}
      <fieldset disabled={busy} className="special-ops-fields">
        <div className="ui-form">
          <label>
            الطلب أو الوصفة
            <select
              aria-label="مستند التحويل"
              value={doc}
              onChange={(e) => {
                setDoc(e.target.value);
                setConnection('');
                setConfirmed(false);
              }}
            >
              <option value="">اختر مستنداً معتمداً</option>
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            الجهة المستقبلة
            <select
              aria-label="جهة التحويل"
              value={connection}
              onChange={(e) => {
                setConnection(e.target.value);
                setConfirmed(false);
              }}
            >
              <option value="">اختر جهة مطابقة للاختصاص</option>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.targetName}{' '}
                  {t.specialty ? ' — ' + labLabels[t.specialty as keyof typeof labLabels] : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="full">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            أؤكد الجهة المختارة ومشاركة بيانات المريض والمستند معها.
          </label>
          <button
            type="button"
            className="ui-button"
            disabled={!selected || !connection || !confirmed}
            onClick={() =>
              void run(async () => {
                if (!selected) return;
                await api(
                  root,
                  intent({
                    connectionId: connection,
                    ...(doc === 'prescription' ? { prescription: true } : { orderId: doc }),
                    revision: selected.revision,
                    confirmed: true,
                  }),
                );
                await load();
                intent.reset();
                setConfirmed(false);
                setDoc('');
                setConnection('');
                setMessage('تم إرسال المستند إلى الجهة المختارة.');
              })
            }
          >
            إرسال إلى الجهة المرتبطة
          </button>
        </div>
        <button type="button" className="ui-button secondary" onClick={() => void run(load)}>
          تحديث التحويلات والنتائج
        </button>
        {loaded && !connections.length && (
          <p>لا توجد جهات مرتبطة. مالك العيادة يفعّل الربط من إعدادات هذا الموقع.</p>
        )}
        {loaded && !docs.length && (
          <p>اعتمد طلب الفحص، أو أكمل الزيارة مع وصفة محفوظة، لإظهاره ضمن خيارات الإرسال.</p>
        )}
        <ul>
          {rows.map((row) => (
            <li key={row.id}>
              <b>{row.payload?.order?.title || 'وصفة طبية'}</b> — {row.targetName} —{' '}
              {transferStates[row.status]}
              <p dir="ltr">{row.reference}</p>
              {['sent', 'accepted'].includes(row.status) &&
                can(row.kind === 'lab' ? 'orders.manage' : 'prescriptions.manage') && (
                  <button
                    type="button"
                    className="ui-button secondary"
                    onClick={() => {
                      if (
                        window.confirm(
                          'إلغاء إرسال واستلام هذا التحويل؟ يبقى السجل محفوظاً، ولا تُلغى طلبات المختبر أو فواتير الجهة المستقبلة تلقائياً.',
                        )
                      )
                        void run(async () => {
                          await api(
                            root + '/' + row.id + '/cancel',
                            intent({ version: row.version }),
                          );
                          await load();
                          intent.reset();
                        });
                    }}
                  >
                    إلغاء التحويل إلى {row.targetName}
                  </button>
                )}
              {row.kind === 'lab' && row.status === 'completed' && (
                <p>
                  النتيجة وصلت داخل طلب الفحص. حدّث الطلبات لعرضها ومراجعتها؛ إشعار الوصول متاح
                  للمخوّل.
                </p>
              )}
            </li>
          ))}
        </ul>
        {loaded && !rows.length && <p>لم تُرسل مستندات لهذه الزيارة بعد.</p>}
      </fieldset>
    </section>
  );
}
