'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Clock, LoaderCircle, Printer } from 'lucide-react';
import {
  type MedicalField,
  type MedicalFormDefinition,
  type MedicalValues,
} from '../../../../packages/contracts/src/medical-forms';
import type { GrowthValue } from '../../../../packages/contracts/src/specialty-fields';
import { MedicalFormRenderer } from './forms/renderer';
import {
  Age,
  date,
  describeError,
  ErrorBox,
  Field,
  num,
  useLoad,
  type Actions,
  type Visit,
  type QueueData,
  type QueueRow,
  type Stock,
} from './shared';
import {
  ExamsList,
  ExamResult,
  RequestExams,
  PreviousExamResults,
  type ResultNotice,
  type ResultSelection,
} from './workbench-orders';
import { useWorkbenchDraft } from './use-workbench-draft';
import PrescriptionEditor from './prescription-editor';
import PrescriptionLines from './prescription-lines';
import PrintSheet from './print-sheet';
import VisitHistoryDialog from './visit-history-dialog';
import VisitMaterials from './visit-materials';
import VisitCorrections from './visit-corrections';
import ClinicalOrders from './clinical-orders';
import ConnectedTransfers from './connected-transfers';
import type { PrescriptionDocument } from './documents-types';
import './workbench.css';

const fields = [
  ['reason', 'التاريخ المرضي'],
  ['examination', 'الفحص السريري'],
  ['diagnosis', 'التشخيص'],
  ['plan', 'العلاج'],
] as const;
function coreAlias(field: MedicalField) {
  if (field.legacyKey || !['short_text', 'long_text'].includes(field.type)) return undefined;
  if (['history', 'entHistory'].includes(field.id) || field.label === 'التاريخ المرضي')
    return 'reason';
  if (field.id === 'clinicalExamination' || field.label === 'الفحص السريري') return 'examination';
  if (field.label === 'التشخيص') return 'diagnosis';
  if (field.label === 'العلاج') return 'plan';
}

const states: Record<string, string> = {
  booked: 'بانتظار الحضور',
  arrived: 'منتظر',
  in_progress: 'جارٍ الكشف',
  completed: 'تم الكشف',
  cancelled: 'أُلغي',
  no_show: 'لم يحضر',
};
type Props = Actions & {
  visitId: string;
  setVisitId: (id: string) => void;
  registerFlush: (save: (() => Promise<unknown>) | null) => void;
  requestedResult?: ResultSelection;
  consumeResult: () => void;
};

export default function DoctorWorkbench(a: Props) {
  const layout = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const update = () => {
      const node = layout.current;
      if (node) {
        node.style.setProperty(
          '--workbench-sticky-top',
          (header?.getBoundingClientRect().height ?? 0) + 10 + 'px',
        );
        node.style.setProperty(
          '--workbench-top',
          Math.max(0, node.getBoundingClientRect().top + window.scrollY) + 'px',
        );
      }
    };
    const observer = new ResizeObserver(update);
    const header = document.querySelector('.global-theme');
    if (header) observer.observe(header);
    window.addEventListener('resize', update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);
  const queue = useLoad<QueueData>(a.api, 'work-queue', a.tick);
  useEffect(() => {
    if (a.visitId) return;
    const open = queue.value?.rows.filter((row) => row.status === 'in_progress' && row.visit) ?? [];
    if (open.length === 1) a.setVisitId(open[0].visit!.id);
  }, [a.visitId, a.setVisitId, queue.value]);
  const [noticeTick, setNoticeTick] = useState(0);
  const notices = useLoad<ResultNotice[]>(
    a.api,
    'notifications/clinical-unread',
    a.tick + noticeTick,
  );
  const [readIds, setReadIds] = useState<string[]>([]);
  const unread = (notices.value ?? []).filter((notice) => !readIds.includes(notice.id));
  useEffect(() => {
    if (!notices.value) return;
    setReadIds((ids) => ids.filter((id) => notices.value?.some((notice) => notice.id === id)));
  }, [notices.value]);
  const [result, setResult] = useState<ResultSelection>();
  const [opened, setOpened] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const opening = useRef(false);
  const flushes = useRef(new Map<string, () => Promise<void>>());
  const setFlush = useCallback((id: string, flush: (() => Promise<void>) | null) => {
    if (flush) flushes.current.set(id, flush);
    else flushes.current.delete(id);
  }, []);
  useEffect(() => {
    a.registerFlush(async () => {
      await Promise.all([...flushes.current.values()].map((flush) => flush()));
    });
    return () => a.registerFlush(null);
  }, [a.registerFlush]);
  useEffect(() => {
    if (a.visitId) setOpened((ids) => (ids.includes(a.visitId) ? ids : [...ids, a.visitId]));
  }, [a.visitId]);
  useEffect(() => {
    if (!a.requestedResult) return;
    setResult(a.requestedResult);
    a.consumeResult();
  }, [a.requestedResult, a.consumeResult]);
  const read = useCallback((id: string) => {
    setReadIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
    setNoticeTick((n) => n + 1);
    window.dispatchEvent(new Event('clinicos:notifications-read'));
  }, []);
  async function select(row: QueueRow) {
    if (opening.current) return;
    if (row.visit) {
      a.setVisitId(row.visit.id);
      return;
    }
    if (row.status !== 'arrived') return;
    opening.current = true;
    setSelecting(true);
    try {
      await a.run(async () => {
        const started = await a.api<{ id: string }>(`queue/${row.id}/start`, {
          useDefaultForm: true,
        });
        a.setVisitId(started.id);
      });
    } finally {
      opening.current = false;
      setSelecting(false);
    }
  }
  // A mounted editor remains bound to its original visit while its draft drains in the background.
  const editors = a.visitId && !opened.includes(a.visitId) ? [...opened, a.visitId] : opened;
  return (
    <>
      <div className="doctor-workbench" ref={layout}>
        <aside className="clinic-card workbench-queue" id="workbench-reviewers" tabIndex={-1}>
          <h2>قائمة المراجعين</h2>
          <div className="workbench-scroll">
            <ErrorBox message={queue.error} />
            <ErrorBox message={notices.error} />
            {!queue.value && !queue.error && <p>جارٍ تحميل قائمة المراجعين…</p>}
            {queue.value?.rows.length === 0 && <p>لا يوجد مراجعون في القائمة.</p>}
            {queue.value?.rows
              .filter((row) => row.day === queue.value?.day)
              .map((row) => (
                <div
                  key={row.id}
                  className={`workbench-queue-row ${a.visitId && row.visit?.id === a.visitId ? 'selected' : ''}`}
                >
                  <button
                    className="text-button workbench-queue-name"
                    title={row.patient.name}
                    aria-label={
                      num(row.number) +
                      ' - ' +
                      row.patient.name +
                      '، ملف ' +
                      num(row.patient.fileNumber) +
                      (unread.some((notice) => notice.patientId === row.patientId)
                        ? '، نتائج جديدة'
                        : '')
                    }
                    aria-current={a.visitId && row.visit?.id === a.visitId ? 'true' : undefined}
                    disabled={selecting || (!row.visit && row.status !== 'arrived')}
                    onClick={() => void select(row)}
                  >
                    {unread.some((notice) => notice.patientId === row.patientId) && (
                      <span className="workbench-unread-dot" role="img" aria-label="نتائج جديدة" />
                    )}
                    <span>
                      {num(row.number)} -{' '}
                      {row.patient.name.trim().split(/\s+/u).slice(0, 2).join(' ')}
                    </span>
                    <small className="workbench-file-number">#{num(row.patient.fileNumber)}</small>
                  </button>
                  {row.status === 'arrived' ? (
                    <button
                      className="button secondary workbench-call"
                      disabled={a.busy}
                      onClick={() =>
                        void a.run(() =>
                          a.api(`queue/${row.id}/call`, {
                            previousCalledAt: row.calledAt ?? undefined,
                          }),
                        )
                      }
                    >
                      {row.calledAt ? 'إعادة النداء' : 'نداء'}
                    </button>
                  ) : (
                    <small
                      className={row.status === 'in_progress' ? 'workbench-in-progress' : undefined}
                    >
                      {states[row.status]}
                    </small>
                  )}
                </div>
              ))}
          </div>
        </aside>
        <div className="workbench-editors">
          {!a.visitId && (
            <section className="clinic-card">
              <h2>الزيارة الحالية</h2>
              <p>اختر مراجعًا من القائمة لفتح زيارته.</p>
            </section>
          )}
          {editors.map((id) => (
            <div key={id} hidden={id !== a.visitId} className="workbench-visit">
              <VisitLoader
                key={id}
                id={id}
                actions={a}
                setFlush={setFlush}
                unread={id === a.visitId ? unread : []}
                openResult={setResult}
                active={id === a.visitId}
              />
            </div>
          ))}
        </div>
      </div>
      {result && (
        <ExamResult
          key={result.resultId}
          api={a.api}
          selection={result}
          notice={notices.value?.find(
            (notice) => notice.resultId === result.resultId && notice.visitId === result.visitId,
          )}
          read={read}
          close={() => setResult(undefined)}
        />
      )}
    </>
  );
}

type SessionProps = {
  actions: Actions;
  setFlush: (id: string, save: (() => Promise<void>) | null) => void;
  unread: ResultNotice[];
  openResult: (result: ResultSelection) => void;
  active: boolean;
};
function VisitLoader({ id, ...props }: SessionProps & { id: string }) {
  const { value, error } = useLoad<Visit>(props.actions.api, `visits/${id}`);
  return value ? (
    <VisitSession initial={value} {...props} />
  ) : (
    <section className="clinic-card">
      <h2>الزيارة الحالية</h2>
      {error ? <ErrorBox message={error} /> : <p>جارٍ فتح الزيارة…</p>}
    </section>
  );
}

function VisitSession({
  initial,
  actions: a,
  setFlush,
  unread,
  openResult,
  active,
}: SessionProps & { initial: Visit }) {
  const [visit, setVisit] = useState(initial);
  const state = useWorkbenchDraft(a.api, initial);
  const { save, draft, current } = state;
  const formBody = useRef<HTMLDivElement>(null);
  const position = useRef(0);
  useLayoutEffect(() => {
    if (active && formBody.current) formBody.current.scrollTop = position.current;
  }, [active]);
  const [finalizing, setFinalizing] = useState(false);
  const [request, setRequest] = useState(false);
  const [output, setOutput] = useState<'preview' | 'print'>();
  const [rxPending, setRxPending] = useState(false);
  const [ordersPending, setOrdersPending] = useState(false);
  const [transfersPending, setTransfersPending] = useState(false);
  const [detailsUsed, setDetailsUsed] = useState(false);
  const [managementUsed, setManagementUsed] = useState(false);
  const [examsTick, setExamsTick] = useState(0);
  const [examsSignal, setExamsSignal] = useState(0);
  const customized = visit.medicalForm && visit.medicalForm.template.builtInKey !== 'general-v1';
  const form = useLoad<{
    form: { definitionSnapshot: MedicalFormDefinition; values: MedicalValues };
    growthHistory?: GrowthValue;
    tracking?: import('../../../../packages/contracts/src/specialty-tracking').SpecialtyTracking;
    attachments: { id: string; filename: string; mime?: string; url?: string }[];
  }>(a.api, customized && a.can('forms.view') ? `visits/${visit.id}/medical-form` : '');
  const stock = useLoad<Stock[]>(a.api, 'materials');
  const writable = !visit.completedAt && (!visit.mentalHealth || a.can('clinical.mental.write'));
  const canSave = writable && (!customized || a.can('forms.use'));
  const pending = rxPending || ordersPending || transfersPending;
  useEffect(() => {
    setFlush(visit.id, async () => {
      if (pending) throw new Error('احفظ تغييرات الوصفة أو الطلب المعلّقة قبل مغادرة مساحة العمل.');
      await save();
    });
    return () => setFlush(visit.id, null);
  }, [visit.id, pending, save, setFlush]);

  async function complete() {
    setFinalizing(true);
    try {
      try {
        await save();
      } catch {
        return;
      }
      await a.run(async () => {
        const completed = await a.api<{ completedAt: string; version: number }>(
          `visits/${visit.id}/complete`,
          {
            version: current.current.version,
          },
        );
        current.current.completed = true;
        setVisit((value) => ({ ...value, ...completed }));
      });
    } finally {
      setFinalizing(false);
    }
  }
  const captions = {
    saved: 'تم الحفظ',
    pending: 'تغييرات بانتظار الحفظ',
    saving: 'جارٍ الحفظ…',
    error: 'تعذّر الحفظ',
  };
  const SaveIcon = { saved: CircleCheck, pending: Clock, saving: LoaderCircle, error: CircleAlert }[
    state.status
  ];
  return (
    <>
      <section className="clinic-card workbench-main">
        <header className="workbench-visit-title">
          <div>
            <h2>الزيارة الحالية — {visit.patient.name}</h2>
            <small>رقم الملف {num(visit.patient.fileNumber)}</small>
            {visit.completedAt && <span className="autosave save-saved">تم الكشف</span>}
          </div>
          {!visit.completedAt && (
            <div className="workbench-visit-actions">
              <span
                role="status"
                title={captions[state.status]}
                className={`autosave workbench-save-status save-${state.status}`}
              >
                <SaveIcon size={16} aria-hidden="true" />
                <span className="visually-hidden">{captions[state.status]}</span>
              </span>
              {state.status === 'error' && (
                <button className="text-button" onClick={() => void save().catch(() => {})}>
                  إعادة المحاولة
                </button>
              )}
              <button
                className="button primary"
                disabled={!canSave || finalizing || pending || a.busy}
                onClick={complete}
              >
                إكمال الزيارة
              </button>
            </div>
          )}
          <nav className="workbench-jumps" aria-label="أقسام مساحة العمل">
            <a href="#workbench-reviewers">المراجعون</a>
            <a href={`#workbench-patient-${visit.id}`}>ملف المريض</a>
            <a
              href={`#workbench-patient-${visit.id}`}
              onClick={() => setExamsSignal((value) => value + 1)}
            >
              الفحوص
            </a>
          </nav>
        </header>
        <div
          className="workbench-scroll workbench-form-body"
          ref={formBody}
          onScroll={(event) => {
            if (active) position.current = event.currentTarget.scrollTop;
          }}
        >
          <ErrorBox message={state.error || form.error || stock.error} />
          {visit.health.allergyStatus === 'known' && (
            <p className="allergy-banner known">الحساسية: {visit.health.allergies}</p>
          )}
          {(visit.health.chronicConditions || visit.health.currentMedications) && (
            <details>
              <summary>المعلومات الصحية المسجلة</summary>
              {visit.health.chronicConditions && (
                <p>الأمراض المزمنة: {visit.health.chronicConditions}</p>
              )}
              {visit.health.currentMedications && (
                <p>الأدوية الحالية: {visit.health.currentMedications}</p>
              )}
            </details>
          )}
          <fieldset className="form" disabled={!canSave || finalizing}>
            {fields.map(([key, label]) => {
              const aliases =
                form.value?.form.definitionSnapshot.fields.filter(
                  (field) => coreAlias(field) === key,
                ) ?? [];
              const answers = state.answers ?? form.value?.form.values ?? {};
              const oldValue = aliases
                .map((field) => answers[field.id])
                .find((value): value is string => typeof value === 'string' && value.length > 0);
              return (
                <label className="field" key={key}>
                  <span>{label}</span>
                  <textarea
                    dir="auto"
                    aria-label={label}
                    rows={1}
                    maxLength={4000}
                    value={draft[key] || String(oldValue ?? '')}
                    onChange={(event) => {
                      const value = event.target.value;
                      state.change(key, value);
                      if (aliases.length)
                        state.changeAnswers({
                          ...answers,
                          ...Object.fromEntries(aliases.map((field) => [field.id, value])),
                        });
                    }}
                  />
                  {draft[key] && oldValue && draft[key] !== oldValue && (
                    <details>
                      <summary>النص المحفوظ سابقًا في القالب</summary>
                      <p className="preserve-lines">{String(oldValue)}</p>
                    </details>
                  )}
                </label>
              );
            })}
          </fieldset>
          {customized && form.value && (
            <section className="dynamic-medical-form">
              <MedicalFormRenderer
                definition={{
                  ...form.value.form.definitionSnapshot,
                  title: 'حقول الزيارة الإضافية',
                  fields: form.value.form.definitionSnapshot.fields.filter(
                    (field) =>
                      !field.legacyKey &&
                      !coreAlias(field) &&
                      !(
                        field.type === 'note' &&
                        !field.text.trim() &&
                        (field.id === 'visitSection' ||
                          field.id === 'specialtySection' ||
                          field.label.trim() === form.value?.form.definitionSnapshot.title.trim() ||
                          field.label.trim() === 'بيانات الزيارة المسجلة')
                      ),
                  ),
                }}
                values={state.answers ?? form.value.form.values}
                onChange={state.changeAnswers}
                disabled={!canSave || finalizing}
                attachments={form.value.attachments}
                growthHistory={form.value.growthHistory}
                tracking={form.value.tracking}
              />
              {form.value.form.definitionSnapshot.fields.some((field) =>
                field.type === 'note' && field.collapsible,
              ) && <PreviousExamResults api={a.api} visitId={visit.id} openResult={openResult} />}
            </section>
          )}
          <details
            onToggle={(event) => {
              if (event.currentTarget.open) setDetailsUsed(true);
            }}
          >
            <summary>الوصفة والمتابعة والمواد</summary>
            {detailsUsed && (
              <>
                <fieldset className="form" disabled={!canSave || finalizing}>
                  <label className="field">
                    <span>الوصفة</span>
                    <textarea
                      dir="auto"
                      aria-label="الوصفة"
                      rows={1}
                      maxLength={4000}
                      value={draft.prescription}
                      onChange={(e) => state.change('prescription', e.target.value)}
                    />
                  </label>
                  <Field
                    label="فترة المتابعة المطلوبة للسكرتير"
                    maxLength={120}
                    value={draft.followUpPeriod}
                    onChange={(e) => state.change('followUpPeriod', e.target.value)}
                  />
                  <Field
                    label="يوم المتابعة المطلوب (اختياري)"
                    type="date"
                    value={draft.followUpDay || ''}
                    onChange={(e) => state.change('followUpDay', e.target.value || null)}
                  />
                  <VisitMaterials
                    visit={visit}
                    materials={draft.materials}
                    stock={stock.value}
                    onChange={(value) => state.change('materials', value)}
                  />
                </fieldset>
                <PrescriptionEditor
                  api={a.api}
                  visitId={visit.id}
                  completed={!!visit.completedAt}
                  writable={writable && a.can('prescriptions.manage')}
                  onPending={setRxPending}
                  blockWhileLoading={false}
                />
              </>
            )}
          </details>
          <details
            onToggle={(event) => {
              if (event.currentTarget.open) setManagementUsed(true);
            }}
          >
            <summary>إدارة الطلبات والربط بالجهات</summary>
            {managementUsed && (
              <>
                <ClinicalOrders
                  api={a.api}
                  visitId={visit.id}
                  patientId={visit.patient.id}
                  writable={
                    (!visit.mentalHealth || a.can('clinical.mental.write')) &&
                    a.can('orders.manage')
                  }
                  canDispatch={a.can('orders.dispatch')}
                  onPending={setOrdersPending}
                  refreshTick={a.tick + examsTick}
                  resultsInWorkbench
                />
                <ConnectedTransfers
                  api={a.api}
                  visit={visit}
                  can={a.can}
                  onPending={setTransfersPending}
                />
              </>
            )}
          </details>
          {pending && <p role="status">توجد تغييرات معلّقة في الوصفة أو الطلبات.</p>}
          <VisitCorrections
            visit={visit}
            actions={a}
            refresh={() => {
              void a.api<Visit>(`visits/${visit.id}`).then(setVisit);
            }}
          />
        </div>
      </section>
      <PatientRecord
        api={a.api}
        visit={visit}
        unread={unread.filter((item) => item.patientId === visit.patient.id)}
        tick={a.tick + examsTick}
        canOrder={writable && a.can('orders.manage')}
        can={a.can}
        examsSignal={examsSignal}
        request={() => setRequest(true)}
        openResult={openResult}
        renderPrescription={(mode) =>
          void a.run(async () => {
            await save();
            setOutput(mode);
          })
        }
      />
      {request && (
        <RequestExams
          api={a.api}
          visit={visit}
          close={() => setRequest(false)}
          submitted={() => {
            setExamsTick((n) => n + 1);
            setExamsSignal((n) => n + 1);
          }}
        />
      )}
      {output && (
        <PrintSheet
          api={a.api}
          visit={{ ...visit, ...draft }}
          clinic={visit.clinic}
          patient={visit.patient}
          printOnReady={output === 'print'}
          close={() => setOutput(undefined)}
        />
      )}
    </>
  );
}

function PatientRecord({
  api,
  visit,
  unread,
  tick,
  examsSignal,
  canOrder,
  can,
  request,
  openResult,
  renderPrescription,
}: {
  api: Actions['api'];
  visit: Visit;
  unread: ResultNotice[];
  tick: number;
  examsSignal: number;
  canOrder: boolean;
  can: Actions['can'];
  request: () => void;
  openResult: (result: ResultSelection) => void;
  renderPrescription: (mode: 'preview' | 'print') => void;
}) {
  const [tab, setTab] = useState(visit.previous ? 'summary' : 'exams');
  const [historical, setHistorical] = useState<Visit>();
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    if (examsSignal) setTab('exams');
  }, [examsSignal]);
  const history = useLoad<{ total: number; rows: { id: string; completedAt: string }[] }>(
    api,
    tab === 'history' ? `visits/${visit.id}/patient-history?completed=1&page=${page}` : '',
  );
  const labels = visit.previous
    ? [
        ['summary', 'الملخّص'],
        ['history', 'الزيارات'],
        ['exams', 'الفحوص'],
      ]
    : [['exams', 'الفحوص']];
  return (
    <aside
      className="clinic-card workbench-patient"
      id={`workbench-patient-${visit.id}`}
      tabIndex={-1}
    >
      <header>
        <h2>ملف المريض</h2>
        <b>{visit.patient.name}</b>
        <p>
          <Age patient={visit.patient} />
        </p>
        <p>الزيارات المكتملة سابقًا: {num(visit.previousCompletedCount ?? 0)}</p>
        <p>
          {visit.previous
            ? `آخر زيارة مكتملة: ${date(visit.previous.completedAt)}`
            : 'الزيارة الأولى'}
        </p>
        {canOrder && (
          <button className="button primary" onClick={request}>
            طلب فحص
          </button>
        )}
        <nav className="clinic-tabs compact" aria-label="أقسام ملف المريض">
          {labels.map(([id, label]) => (
            <button
              key={id}
              className={tab === id ? 'active' : ''}
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
              {id === 'exams' && unread.length > 0 && (
                <>
                  {' '}
                  <span className="clinic-tag">{num(unread.length)}</span>
                </>
              )}
            </button>
          ))}
        </nav>
      </header>
      <div className="workbench-scroll">
        <ErrorBox message={error || history.error} />
        {tab === 'summary' && visit.previous && (
          <PreviousTreatment api={api} visit={visit.previous} />
        )}
        {tab === 'history' && (
          <>
            {history.value?.rows.map((row) => (
              <button
                className="button secondary"
                key={row.id}
                onClick={() =>
                  void api<Visit>(`visits/${row.id}`)
                    .then(setHistorical)
                    .catch((cause) => setError(describeError(cause)))
                }
              >
                {date(row.completedAt)}
              </button>
            ))}
            <div className="clinic-actions">
              {page > 1 && (
                <button className="text-button" onClick={() => setPage(page - 1)}>
                  السابق
                </button>
              )}
              {(history.value?.total ?? 0) > page * 10 && (
                <button className="text-button" onClick={() => setPage(page + 1)}>
                  المزيد
                </button>
              )}
            </div>
          </>
        )}
        {tab === 'exams' && (
          <>
            <ExamsList api={api} visit={visit} tick={tick} open={openResult} />
            {unread
              .filter((item) => item.visitId !== visit.id)
              .map((item) => (
                <button
                  key={item.resultId}
                  className="button secondary"
                  onClick={() => openResult(item)}
                >
                  عرض نتيجة من زيارة سابقة
                </button>
              ))}
          </>
        )}
      </div>
      <footer className="clinic-actions">
        <button className="button secondary" onClick={() => renderPrescription('preview')}>
          معاينة الوصفة
        </button>
        <button className="button secondary" onClick={() => renderPrescription('print')}>
          <Printer size={16} />
          الطباعة
        </button>
      </footer>
      {historical && (
        <VisitHistoryDialog
          api={api}
          visit={historical}
          can={can}
          canViewForm={can('forms.view')}
          enableDocuments
          close={() => setHistorical(undefined)}
        />
      )}
    </aside>
  );
}

function PreviousTreatment({
  api,
  visit,
}: {
  api: Actions['api'];
  visit: NonNullable<Visit['previous']>;
}) {
  const rx = useLoad<PrescriptionDocument>(api, `visits/${visit.id}/prescription`);
  const dispensed = useLoad<{ name: string; quantity: number; unit?: string }[]>(
    api,
    `visits/${visit.id}/dispensed`,
  );
  const items =
    rx.value?.changes.filter((change) => change.kind === 'correction').at(-1)?.items ??
    rx.value?.original?.items ??
    [];
  return (
    <section>
      <p>{date(visit.completedAt)}</p>
      <h3>التشخيص السابق</h3>
      <p className="preserve-lines">{visit.diagnosis || 'غير مسجّل'}</p>
      <ErrorBox message={rx.error || dispensed.error} />
      {dispensed.value && dispensed.value.length > 0 && (
        <>
          <h3>العلاج المصروف سابقًا</h3>
          <ul>
            {dispensed.value.map((item, index) => (
              <li key={index}>
                {item.name} · {num(item.quantity)} {item.unit}
              </li>
            ))}
          </ul>
        </>
      )}
      {rx.value && (
        <>
          <h3>
            {rx.value.legacyText || items.length
              ? 'العلاج الموصوف سابقًا'
              : 'العلاج المسجّل سابقًا'}
          </h3>
          {items.length ? (
            <PrescriptionLines items={items} />
          ) : (
            <p className="preserve-lines">{rx.value.legacyText || visit.plan || 'غير مسجّل'}</p>
          )}
        </>
      )}
    </section>
  );
}
