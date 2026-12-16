'use client';
import { useEffect, useState } from 'react';
import { type Api, Panel, Field, ErrorBox, describeError, date } from './shared';
import {
  prescriptionItems,
  type Medication,
} from '../../../../packages/contracts/src/clinical-documents';
import type { PrescriptionDocument } from './documents-types';
import PrescriptionLines from './prescription-lines';
import { useDocumentIntent } from './use-document-intent';
const labels: Record<Exclude<keyof Medication, 'id'>, string> = {
  name: 'اسم الدواء',
  form: 'الشكل الدوائي',
  strength: 'التركيز',
  dose: 'الجرعة المكتوبة من الطبيب',
  frequency: 'التكرار',
  duration: 'المدة',
  instructions: 'التعليمات',
};
export default function PrescriptionEditor({
  api,
  visitId,
  completed,
  writable,
  onPending,
  blockWhileLoading = true,
}: {
  api: Api;
  visitId: string;
  completed: boolean;
  writable: boolean;
  onPending: (v: boolean) => void;
  blockWhileLoading?: boolean;
}) {
  const [doc, setDoc] = useState<PrescriptionDocument>(),
    [items, setItems] = useState<Medication[]>([]),
    [reason, setReason] = useState(''),
    [dirty, setDirty] = useState(false),
    [correcting, setCorrecting] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [status, setStatus] = useState('loading');
  const intent = useDocumentIntent();
  const load = async () => {
    setStatus('loading');
    try {
      const d = await api<PrescriptionDocument>(`visits/${visitId}/prescription`);
      setDoc(d);
      setItems(
        d.changes.filter((c) => c.kind === 'correction').at(-1)?.items || d.original?.items || [],
      );
      setReason('');
      setDirty(false);
      setCorrecting(false);
      setError('');
      setStatus('saved');
    } catch (e) {
      setError(describeError(e));
      setStatus('error');
    }
  };
  useEffect(() => {
    void load();
  }, [api, visitId, completed]);
  useEffect(() => {
    onPending(dirty || busy || (blockWhileLoading && !doc));
  }, [dirty, busy, doc, onPending, blockWhileLoading]);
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
  const change = (v: Medication[]) => {
    setItems(v);
    setDirty(true);
    setStatus('pending');
  };
  return (
    <Panel title="الوصفة المنظمة">
      <p>
        كل جرعة وتكرار ومدة تُكتب من الطبيب؛ لا توجد اقتراحات آلية. الوصفة النصية تبقى محفوظة بشكل
        مستقل.
      </p>
      <p role="status">
        {
          {
            loading: 'جارٍ تحميل الوصفة…',
            pending: 'تعديلات وصفة معلقة — احفظ قبل مغادرة الزيارة',
            saving: 'جارٍ حفظ الوصفة…',
            saved: 'تم حفظ الوصفة',
            error: 'فشل حفظ الوصفة — يمكنك إعادة المحاولة',
            conflict: 'تعارض بإصدار الوصفة — راجع النسخة المحفوظة',
          }[status]
        }
      </p>
      <ErrorBox message={error} />
      {!doc && (
        <button className="button secondary" onClick={() => void load()}>
          إعادة تحميل الوصفة
        </button>
      )}
      {doc && completed && (
        <>
          <h3>أصل الوصفة المحفوظ</h3>
          {doc.original?.items.length ? (
            <PrescriptionLines items={doc.original.items} />
          ) : (
            <p>لا توجد عناصر منظمة بالأصل؛ الوصفة النصية الأصلية باقية.</p>
          )}
          {doc.changes
            .filter((c) => c.kind === 'correction')
            .map((c) => (
              <section className="clinic-correction" key={c.id}>
                <b>
                  تصحيح منفصل · {c.actorName} · {date(c.createdAt)}
                </b>
                <p>{c.reason}</p>
                <PrescriptionLines items={c.items} />
              </section>
            ))}
          {writable && !correcting && (
            <button className="button secondary" onClick={() => setCorrecting(true)}>
              إضافة تصحيح للوصفة المنظمة
            </button>
          )}
        </>
      )}
      {doc && (!completed || correcting) && (
        <fieldset className="control-stack" disabled={!writable || busy}>
          {items.map((item, i) => (
            <div className="clinic-card control-stack" key={item.id}>
              <h3>دواء {i + 1}</h3>
              <div className="clinic-form-grid">
                {Object.entries(labels).map(([key, label]) => (
                  <Field
                    key={key}
                    label={`${label} ${i + 1}`}
                    value={item[key as keyof Medication]}
                    maxLength={
                      key === 'instructions'
                        ? 500
                        : key === 'name'
                          ? 160
                          : key === 'dose'
                            ? 200
                            : key === 'form' || key === 'strength'
                              ? 80
                              : 120
                    }
                    onChange={(e) =>
                      change(
                        items.map((v) => (v.id === item.id ? { ...v, [key]: e.target.value } : v)),
                      )
                    }
                  />
                ))}
              </div>
              <button
                type="button"
                className="text-button"
                onClick={() => change(items.filter((v) => v.id !== item.id))}
              >
                حذف الدواء {i + 1}
              </button>
            </div>
          ))}
          {!items.length && <p>لا توجد أدوية منظمة مسجلة.</p>}
          <button
            type="button"
            className="button secondary"
            disabled={items.length >= 30}
            onClick={() =>
              change([
                ...items,
                {
                  id: crypto.randomUUID(),
                  name: '',
                  form: '',
                  strength: '',
                  dose: '',
                  frequency: '',
                  duration: '',
                  instructions: '',
                },
              ])
            }
          >
            إضافة دواء
          </button>
          {completed && (
            <Field
              label="سبب تصحيح الوصفة"
              value={reason}
              maxLength={1000}
              onChange={(e) => {
                setReason(e.target.value);
                setDirty(true);
                setStatus('pending');
              }}
            />
          )}
          <button
            type="button"
            className="button primary"
            disabled={
              !dirty ||
              !prescriptionItems.safeParse(items).success ||
              (completed && reason.trim().length < 2)
            }
            onClick={async () => {
              setBusy(true);
              setStatus('saving');
              setError('');
              try {
                const body = intent({
                  revision: doc.revision,
                  items,
                  ...(completed ? { reason } : {}),
                });
                await api(
                  `visits/${visitId}/prescription${completed ? '/corrections' : ''}`,
                  body,
                  completed ? 'POST' : 'PATCH',
                );
                await load();
              } catch (e) {
                setStatus((e as { status?: number }).status === 409 ? 'conflict' : 'error');
                setError(describeError(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {completed ? 'حفظ تصحيح الوصفة' : 'حفظ الوصفة المنظمة'}
          </button>
        </fieldset>
      )}
      {doc && (
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => {
            if (!dirty || window.confirm('إلغاء تعديلات الوصفة غير المحفوظة وتحميل نسخة الخادم؟'))
              void load();
          }}
        >
          إعادة تحميل الوصفة
        </button>
      )}
    </Panel>
  );
}
