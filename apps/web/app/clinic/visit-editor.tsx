'use client';
import { nextPatient } from './visit-actions';
import VisitHistoryDialog from './visit-history-dialog';
import PatientContext from './patient-context';
import VisitMedicalFormPanel from './forms/renderer';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Save, Check, Printer, ChevronDown } from 'lucide-react';
import {
  type Actions,
  type Visit,
  type QueueData,
  type Draft,
  type Stock,
  Panel,
  Field,
  ErrorBox,
  Age,
  Empty,
  useLoad,
  num,
  date,
  describeError,
} from './shared';
import PrintSheet from './print-sheet';
import ClinicalDocumentsPanel from './clinical-documents-panel';
const fields = [
  ['reason', 'سبب الزيارة'],
  ['examination', 'الفحص'],
  ['diagnosis', 'التشخيص'],
  ['plan', 'خطة العلاج'],
  ['prescription', 'الوصفة'],
] as const;
const empty: Draft = {
  reason: '',
  examination: '',
  diagnosis: '',
  plan: '',
  prescription: '',
  followUpPeriod: '',
  followUpDay: null,
  materials: [],
};
export default function VisitEditor(
  a: Actions & {
    visitId: string;
    enableDocuments?: boolean;
    setVisitId: (id: string) => void;
    registerFlush: (save: (() => Promise<unknown>) | null) => void;
  },
) {
  const { value: queue, error: queueError } = useLoad<QueueData>(a.api, 'queue', a.tick);
  const { value: stock, error: stockError } = useLoad<Stock[]>(a.api, 'materials', a.tick);
  const [visit, setVisit] = useState<Visit | null>(null),
    [draft, setDraft] = useState<Draft>(empty),
    [error, setError] = useState(''),
    [status, setStatus] = useState('loading'),
    [savedAt, setSavedAt] = useState(''),
    [collapsed, setCollapsed] = useState(false),
    [preview, setPreview] = useState(false),
    [previous, setPrevious] = useState<Visit | null>(null),
    [finalizing, setFinalizing] = useState(false),
    [formDirty, setFormDirty] = useState(false),
    [documentsPending, setDocumentsPending] = useState(false),
    [item, setItem] = useState(''),
    [quantity, setQuantity] = useState(1),
    [reload, setReload] = useState(0);
  const formSave = useRef<null | (() => Promise<void>)>(null);
  const latest = useRef<Draft>(empty),
    version = useRef(0),
    changes = useRef(0),
    savedChanges = useRef(0),
    completed = useRef(false),
    chain = useRef<Promise<unknown>>(Promise.resolve());
  const id = a.visitId || queue?.current?.visit?.id || '';
  useEffect(() => {
    if (!a.visitId && queue?.current?.visit?.id) a.setVisitId(queue.current.visit.id);
  }, [a.visitId, queue?.current?.visit?.id, a.setVisitId]);
  useEffect(() => {
    let active = true;
    setError('');
    setVisit(null);
    setStatus('loading');
    if (!id) return;
    void a
      .api<Visit>(`visits/${id}`)
      .then((v) => {
        if (!active) return;
        const values: Draft = {
          reason: v.reason,
          examination: v.examination,
          diagnosis: v.diagnosis,
          plan: v.plan,
          prescription: v.prescription,
          followUpPeriod: v.followUpPeriod,
          followUpDay: v.followUpDay,
          materials: v.materials.map((m) => ({ itemId: m.itemId, quantity: m.quantity })),
        };
        latest.current = values;
        version.current = v.version;
        changes.current = 0;
        savedChanges.current = 0;
        completed.current = !!v.completedAt;
        setVisit(v);
        setDraft(values);
        setSavedAt(v.updatedAt);
        setStatus('saved');
      })
      .catch((e) => {
        if (active) {
          setError(describeError(e));
          setStatus('error');
        }
      });
    return () => {
      active = false;
    };
  }, [a.api, id, reload]);
  const save = useCallback(() => {
    const job = chain.current
      .catch(() => {})
      .then(async () => {
        if (!id || completed.current) return;
        let lastResult;
        // Drain edits made while a save is in flight before allowing navigation.
        while (changes.current !== savedChanges.current && !completed.current) {
          const sequence = changes.current;
          const values = structuredClone(latest.current);
          setStatus('saving');
          setError('');
          try {
            const result = await a.api<{ version: number; updatedAt: string }>(
              `visits/${id}`,
              { ...values, version: version.current },
              'PATCH',
            );
            version.current = result.version;
            savedChanges.current = sequence;
            setSavedAt(result.updatedAt);
            setStatus(changes.current === sequence ? 'saved' : 'pending');
            lastResult = result;
          } catch (e) {
            setStatus((e as { status?: number }).status === 409 ? 'conflict' : 'error');
            setError(describeError(e));
            throw e;
          }
        }
        return lastResult;
      });
    chain.current = job;
    return job;
  }, [a.api, id]);
  useEffect(() => {
    a.registerFlush(async () => {
      if (formDirty) throw new Error('احفظ النموذج الطبي قبل مغادرة الزيارة.');
      if (documentsPending)
        throw new Error('احفظ النموذج والوصفة والطلبات المعلقة قبل مغادرة الزيارة.');
      return save();
    });
    return () => a.registerFlush(null);
  }, [save, a.registerFlush, formDirty, documentsPending]);
  useEffect(() => {
    if (!visit || visit.completedAt) return;
    const timer = setTimeout(() => {
      void save().catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [draft, visit, save]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (changes.current !== savedChanges.current || formDirty || documentsPending) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [formDirty, documentsPending]);
  const change = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    const next = { ...latest.current, [key]: value };
    latest.current = next;
    changes.current++;
    setDraft(next);
    setStatus('pending');
  };
  const complete = () => {
    if (documentsPending) return;
    setFinalizing(true);
    void a
      .run(async () => {
        await save();
        await a.api(`visits/${id}/complete`, { version: version.current });
        completed.current = true;
        setReload((v) => v + 1);
      })
      .finally(() => setFinalizing(false));
  };
  const allergy =
    visit?.health.allergyStatus === 'none'
      ? 'لا توجد حساسية معروفة'
      : visit?.health.allergyStatus === 'known'
        ? visit.health.allergies
        : 'الحساسية غير مسجّلة';
  return (
    <>
      <ErrorBox message={error || queueError || stockError} />
      <div className={`clinic-work-layout ${collapsed ? 'queue-collapsed' : ''}`}>
        <aside className="work-queue">
          <Panel
            title="قائمة الدور"
            action={
              <button
                className="icon-button"
                aria-label={collapsed ? 'توسيع قائمة الدور' : 'طي قائمة الدور'}
                onClick={() => setCollapsed((v) => !v)}
              >
                <ChevronDown />
              </button>
            }
          >
            {!collapsed && (
              <>
                {queue?.rows
                  .filter((r) => ['arrived', 'in_progress'].includes(r.status))
                  .map((row) => (
                    <button
                      key={row.id}
                      disabled={
                        a.busy ||
                        documentsPending ||
                        (!!queue.current && row.status !== 'in_progress')
                      }
                      className={`work-queue-patient ${row.status === 'in_progress' ? 'selected' : ''}`}
                      onClick={() => {
                        if (row.visit) a.openVisit(row.visit.id);
                        else
                          void a.run(async () => {
                            await save();
                            const v = await a.api<Visit>(`queue/${row.id}/start`, {});
                            a.openVisit(v.id);
                          });
                      }}
                    >
                      <span className="queue-number">{num(row.number)}</span>
                      <span>
                        <b>{row.patient.name}</b>
                        <small>
                          {row.status === 'in_progress' ? 'قيد الكشف' : 'بانتظار الكشف'}
                        </small>
                      </span>
                    </button>
                  ))}
                {!queue?.rows.some((r) => ['arrived', 'in_progress'].includes(r.status)) && (
                  <Empty />
                )}
                <button className="text-button" onClick={() => a.go('queue')}>
                  فتح جدول المراجعين
                </button>
              </>
            )}
          </Panel>
        </aside>
        <section>
          {!visit ? (
            <Panel title={id ? 'جارٍ فتح الزيارة…' : 'لا يوجد كشف مفتوح'}>
              <p>اختر مريضاً حاضراً من جدول المراجعين لبدء الكشف، أو افتح مسودة من سجل الزيارات.</p>
              <button className="button primary" onClick={() => a.go('queue')}>
                فتح جدول المراجعين
              </button>
            </Panel>
          ) : (
            <Panel
              title={visit.completedAt ? 'زيارة مكتملة · الأصل محفوظ' : 'الزيارة الحالية'}
              action={
                <span className={`autosave save-${formDirty ? 'pending' : status}`} role="status">
                  {visit.completedAt
                    ? 'مكتملة'
                    : formDirty
                      ? 'إجابات نموذج غير محفوظة'
                      : (
                          {
                            loading: 'جارٍ التحميل',
                            saving: 'جارٍ الحفظ…',
                            saved: 'تم الحفظ',
                            pending: 'تغييرات تنتظر الحفظ',
                            error: 'فشل الحفظ',
                            conflict: 'تعارض بالإصدار',
                          } as Record<string, string>
                        )[status]}
                  {savedAt &&
                    status === 'saved' &&
                    !formDirty &&
                    ` · ${new Intl.DateTimeFormat('ar-IQ', { timeStyle: 'short', timeZone: 'Asia/Baghdad' }).format(new Date(savedAt))}`}
                </span>
              }
            >
              <p>
                الطبيب: {visit.doctorName} · التاريخ: {date(visit.createdAt)} · حالة السجل:{' '}
                {visit.completedAt ? 'مكتملة' : 'مسودة'}
              </p>
              {visit.mentalHealth && (
                <p className="notice">
                  سجل طب نفسي خاص ·{' '}
                  {a.can('clinical.mental.write')
                    ? 'وصول سريري مصرح'
                    : 'عرض فقط — لا تملك صلاحية التعديل'}
                </p>
              )}
              <div className="patient-banner">
                <b>{visit.patient.name}</b>
                <span>
                  <Age patient={visit.patient} />
                </span>
                <span>ملف {num(visit.patient.fileNumber)}</span>
                <span>
                  {visit.patient.phone || 'الهاتف غير مسجل'} ·{' '}
                  {visit.patient.sex === 'male'
                    ? 'ذكر'
                    : visit.patient.sex === 'female'
                      ? 'أنثى'
                      : 'الجنس غير مسجل'}
                </span>
                <span className={`allergy-banner ${visit.health.allergyStatus}`}>{allergy}</span>
              </div>
              {visit.medicalForm &&
                visit.medicalForm.template.builtInKey !== 'general-v1' &&
                (a.can('forms.view') ? (
                  <VisitMedicalFormPanel
                    api={a.api}
                    onDirtyChange={setFormDirty}
                    registerSave={(save) => {
                      formSave.current = save;
                    }}
                    visitVersion={version.current}
                    savingOtherChanges={finalizing || status !== 'saved'}
                    visitId={visit.id}
                    completed={
                      !!visit.completedAt ||
                      !a.can('forms.use') ||
                      (!!visit.mentalHealth && !a.can('clinical.mental.write'))
                    }
                    onSaved={() => {
                      return a
                        .api<Visit>(`visits/${id}`)
                        .then((v) => {
                          if (v.version < version.current) return;
                          version.current = v.version;
                          const next = {
                            ...latest.current,
                            reason: v.reason,
                            examination: v.examination,
                            diagnosis: v.diagnosis,
                            plan: v.plan,
                            prescription: v.prescription,
                            followUpDay: v.followUpDay,
                            followUpPeriod: v.followUpPeriod,
                          };
                          latest.current = next;
                          setDraft(next);
                          setVisit(v);
                          setSavedAt(v.updatedAt);
                        })
                        .catch((e) => setError(describeError(e)));
                    }}
                  />
                ) : (
                  <p>لا تملك صلاحية عرض النموذج الطبي لهذه الزيارة.</p>
                ))}
              <div className="clinic-actions">
                <button
                  className="button secondary"
                  onClick={() =>
                    document.querySelector<HTMLElement>('[aria-label="الوصفة"]')?.focus()
                  }
                >
                  كتابة وصفة
                </button>
                <button
                  className="button secondary"
                  onClick={() =>
                    document
                      .querySelector<HTMLElement>('[aria-label="فترة المتابعة المطلوبة للسكرتير"]')
                      ?.focus()
                  }
                >
                  إضافة متابعة
                </button>
                {visit.completedAt && (
                  <button
                    className="button primary"
                    disabled={a.busy || documentsPending}
                    onClick={() =>
                      void a.run(async () => {
                        const v = await nextPatient(
                          a.api,
                          a.can('forms.view') && a.can('forms.use'),
                        );
                        a.openVisit(v.id);
                      })
                    }
                  >
                    الانتقال للمريض التالي
                  </button>
                )}
              </div>
              <fieldset
                disabled={
                  !!visit.completedAt ||
                  finalizing ||
                  formDirty ||
                  (!!visit.mentalHealth && !a.can('clinical.mental.write'))
                }
                className="visit-fields"
              >
                {(!visit.medicalForm || visit.medicalForm.template.builtInKey === 'general-v1') && (
                  <>
                    {fields.map(([key, label]) => (
                      <label className="field" key={key}>
                        <span>{label}</span>
                        <textarea
                          aria-label={label}
                          rows={key === 'plan' || key === 'prescription' ? 4 : 2}
                          maxLength={4000}
                          value={draft[key]}
                          onChange={(e) => change(key, e.target.value)}
                        />
                      </label>
                    ))}
                    <div className="clinic-form-grid">
                      <Field
                        label="فترة المتابعة المطلوبة للسكرتير"
                        maxLength={120}
                        placeholder="مثلاً: بعد أسبوعين، بدون تفاصيل طبية"
                        value={draft.followUpPeriod}
                        onChange={(e) => change('followUpPeriod', e.target.value)}
                      />
                      <Field
                        label="يوم المتابعة المطلوب (اختياري)"
                        type="date"
                        value={draft.followUpDay || ''}
                        onChange={(e) => change('followUpDay', e.target.value || null)}
                      />
                    </div>
                  </>
                )}
                {visit.medicalForm && visit.medicalForm.template.builtInKey !== 'general-v1' && (
                  <>
                    <label className="field">
                      <span>الوصفة</span>
                      <textarea
                        aria-label="الوصفة"
                        maxLength={4000}
                        rows={4}
                        value={draft.prescription}
                        onChange={(e) => change('prescription', e.target.value)}
                      />
                    </label>
                    <Field
                      label="فترة المتابعة المطلوبة للسكرتير"
                      maxLength={120}
                      value={draft.followUpPeriod}
                      onChange={(e) => change('followUpPeriod', e.target.value)}
                    />
                    <Field
                      label="يوم المتابعة المطلوب (اختياري)"
                      type="date"
                      value={draft.followUpDay || ''}
                      onChange={(e) => change('followUpDay', e.target.value || null)}
                    />
                  </>
                )}
                <h3>المواد المستهلكة داخل العيادة</h3>
                <p>
                  يُخصم المخزون عند إكمال الزيارة فقط. أدوية الوصفة الخارجية لا تدخل ضمن الاستهلاك.
                </p>
                <div className="clinic-filters">
                  <label className="field">
                    <span>المادة</span>
                    <select value={item} onChange={(e) => setItem(e.target.value)}>
                      <option value="">اختر مادة من المخزون</option>
                      {stock?.map((s) => (
                        <option value={s.id} key={s.id}>
                          {s.name} · متوفر {num(s.quantity)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Field
                    label="الكمية المستهلكة"
                    type="number"
                    value={quantity}
                    min={1}
                    max={1000000}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                  />
                  <button
                    type="button"
                    className="button secondary"
                    disabled={!item || quantity < 1 || !Number.isInteger(quantity)}
                    onClick={() => {
                      change('materials', [
                        ...draft.materials.filter((m) => m.itemId !== item),
                        { itemId: item, quantity },
                      ]);
                      setItem('');
                    }}
                  >
                    إضافة المادة
                  </button>
                </div>
                {draft.materials.map((m) => (
                  <div key={m.itemId} className="clinic-list-row">
                    <span>
                      {stock?.find((s) => s.id === m.itemId)?.name ||
                        visit.materials.find((v) => v.itemId === m.itemId)?.item?.name}{' '}
                      · {num(m.quantity)}
                    </span>
                    {!visit.completedAt && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() =>
                          change(
                            'materials',
                            draft.materials.filter((v) => v.itemId !== m.itemId),
                          )
                        }
                      >
                        إزالة
                      </button>
                    )}
                  </div>
                ))}
              </fieldset>
              {a.enableDocuments && (
                <ClinicalDocumentsPanel
                  key={visit.id}
                  api={a.api}
                  visit={visit}
                  can={a.can}
                  onPending={setDocumentsPending}
                />
              )}
              {documentsPending && (
                <p className="notice" role="status">
                  تغييرات وصفة أو طلب معلقة؛ احفظها قبل إكمال الزيارة أو الانتقال.
                </p>
              )}
              <div className="clinic-actions">
                {!visit.completedAt && (
                  <>
                    <button
                      className="button primary"
                      disabled={
                        finalizing ||
                        a.busy ||
                        formDirty ||
                        documentsPending ||
                        (!!visit.mentalHealth && !a.can('clinical.mental.write'))
                      }
                      onClick={complete}
                    >
                      <Check size={17} />
                      إنهاء الزيارة
                    </button>
                    <button
                      className="button secondary"
                      disabled={
                        finalizing || (!!visit.mentalHealth && !a.can('clinical.mental.write'))
                      }
                      onClick={() =>
                        void (async () => {
                          await formSave.current?.();
                          await save();
                        })().catch(() => {})
                      }
                    >
                      <Save size={17} />
                      حفظ المسودة
                    </button>
                  </>
                )}
                <button className="button secondary" onClick={() => setPreview(true)}>
                  <Printer size={17} />
                  معاينة الوصفة
                </button>
                {(status === 'error' || status === 'conflict') && (
                  <button
                    className="text-button"
                    onClick={() => {
                      if (
                        window.confirm('إعادة تحميل النسخة المحفوظة وإلغاء التغييرات غير المحفوظة؟')
                      )
                        setReload((v) => v + 1);
                    }}
                  >
                    إعادة تحميل النسخة المحفوظة
                  </button>
                )}
              </div>
              {visit.completedAt && (
                <>
                  <p className="notice success">
                    تم إكمال الزيارة وتحديث الدور والمخزون. التعديلات التالية تُحفظ كتصحيح موثّق.
                  </p>
                  {visit.corrections.map((c) => (
                    <div className="clinic-correction" key={c.id}>
                      <b>
                        {c.doctorName} · {date(c.createdAt)}
                      </b>
                      <p>{c.text}</p>
                    </div>
                  ))}
                  <form
                    className="form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      const text = String(new FormData(form).get('text'));
                      void a.run(async () => {
                        await a.api(`visits/${id}/corrections`, { text });
                        form.reset();
                        setReload((v) => v + 1);
                      });
                    }}
                  >
                    <label className="field">
                      <span>إضافة تصحيح مع حفظ الأصل</span>
                      <textarea
                        aria-label="إضافة تصحيح مع حفظ الأصل"
                        name="text"
                        required
                        minLength={2}
                        maxLength={4000}
                      />
                    </label>
                    <button
                      className="button secondary"
                      disabled={a.busy || (!!visit.mentalHealth && !a.can('clinical.mental.write'))}
                    >
                      حفظ التصحيح الموثّق
                    </button>
                  </form>
                </>
              )}
            </Panel>
          )}
        </section>
        <aside>
          {visit && (
            <>
              <PatientContext api={a.api} visit={visit} open={setPrevious} />
              <Panel title="ملخّص ملف المريض">
                <h3>الحساسية</h3>
                <p className={`allergy-banner ${visit.health.allergyStatus}`}>{allergy}</p>
                <h3>الأمراض المزمنة</h3>
                <p>{visit.health.chronicConditions || 'غير مسجّلة'}</p>
                <h3>الأدوية الحالية</h3>
                <p>{visit.health.currentMedications || 'غير مسجّلة'}</p>
              </Panel>
              <Panel title="آخر زيارة مكتملة">
                {visit.previous ? (
                  <>
                    <p>{date(visit.previous.completedAt)}</p>
                    <p>{visit.previous.diagnosis || 'لا يوجد تشخيص مسجّل'}</p>
                    <button
                      className="button secondary"
                      onClick={() =>
                        void a.run(async () =>
                          setPrevious(await a.api<Visit>(`visits/${visit.previous!.id}`)),
                        )
                      }
                    >
                      عرض تفاصيل آخر زيارة
                    </button>
                  </>
                ) : (
                  <Empty />
                )}
              </Panel>
            </>
          )}
        </aside>
      </div>
      {preview && visit && (
        <PrintSheet
          api={a.enableDocuments ? a.api : undefined}
          visit={{ ...visit, ...draft }}
          clinic={visit.clinic}
          patient={visit.patient}
          close={() => setPreview(false)}
        />
      )}
      {previous && (
        <VisitHistoryDialog
          api={a.api}
          visit={previous}
          enableDocuments={a.enableDocuments}
          can={a.can}
          canViewForm={a.can('forms.view')}
          close={() => setPrevious(null)}
        />
      )}
    </>
  );
}
