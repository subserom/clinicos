'use client';
import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { baghdadDay } from '../../../../packages/config/src/clinic-time';
import {
  surgeryStatuses,
  type SurgeryPatient,
  type SurgeryRecord,
} from '../../../../packages/contracts/src/clinic-surgery';
import { type Actions, date, ErrorBox, Field, num, Panel, useLoad } from './shared';

const statuses: Record<SurgeryRecord['status'], string> = {
  scheduled: 'مجدولة',
  completed: 'مكتملة',
  cancelled: 'ملغاة',
};
type Editor = {
  record?: SurgeryRecord;
  requestKey: string;
  patient?: SurgeryPatient;
  title: string;
  day: string;
  time: string;
  notes: string;
};

export default function Surgeries({ api, run, tick, busy }: Actions) {
  const [day, setDay] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<Editor>();
  const [search, setSearch] = useState('');
  const [transition, setTransition] = useState<{
    record: SurgeryRecord;
    action: 'complete' | 'cancel';
  }>();
  const pending = useRef(false);

  const filters = new URLSearchParams({ page: String(page) });
  if (day) filters.set('day', day);
  if (status) filters.set('status', status);
  const list = useLoad<{ rows: SurgeryRecord[]; hasMore: boolean }>(
    api,
    'surgeries?' + filters,
    tick,
  );
  const patients = useLoad<SurgeryPatient[]>(
    api,
    editor && !editor.patient && search.trim()
      ? 'surgeries/patients?q=' + encodeURIComponent(search.trim())
      : '',
  );

  function open(record?: SurgeryRecord) {
    setSearch('');
    setTransition(undefined);
    setEditor({
      record,
      requestKey: crypto.randomUUID(),
      patient: record?.patient,
      title: record?.title || '',
      day: record?.day || day || baghdadDay(),
      time: record?.time || '',
      notes: record?.notes || '',
    });
  }
  function save(operation: () => Promise<SurgeryRecord>, onSaved: () => void) {
    if (pending.current) return;
    pending.current = true;
    void run(operation)
      .then((saved) => {
        if (saved) onSaved();
      })
      .finally(() => {
        pending.current = false;
      });
  }

  return (
    <div className="form">
      <Panel
        title="سجل العمليات"
        action={
          <button
            type="button"
            className="button primary"
            disabled={busy || !!editor}
            onClick={() => open()}
          >
            <Plus size={17} /> إضافة عملية
          </button>
        }
      >
        <div className="clinic-form-grid">
          <Field
            label="تاريخ العمليات"
            type="date"
            value={day}
            onChange={(e) => {
              setDay(e.target.value);
              setPage(1);
            }}
          />
          <label className="field">
            <span>حالة العملية</span>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">كل الحالات</option>
              {surgeryStatuses.map((value) => (
                <option key={value} value={value}>
                  {statuses[value]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Panel>

      {editor && (
        <Panel title={editor.record ? 'تعديل العملية' : 'إضافة عملية للمريض'}>
          <form
            className="form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!editor.patient) return;
              const details = {
                title: editor.title,
                day: editor.day,
                time: editor.time || null,
                notes: editor.notes,
              };
              const current = editor.record;
              save(
                () =>
                  current
                    ? api(
                        'surgeries/' + current.id,
                        { ...details, action: 'edit', version: current.version },
                        'PATCH',
                      )
                    : api('surgeries', {
                        ...details,
                        patientId: editor.patient!.id,
                        requestKey: editor.requestKey,
                      }),
                () => {
                  setDay(editor.day);
                  setStatus('');
                  setPage(1);
                  setEditor(undefined);
                },
              );
            }}
          >
            <fieldset className="form" disabled={busy}>
              {editor.patient ? (
                <div className="clinic-actions">
                  <strong>
                    {editor.patient.name} · ملف {num(editor.patient.fileNumber)}
                  </strong>
                  {!editor.record && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        setSearch('');
                        setEditor({ ...editor, patient: undefined });
                      }}
                    >
                      تغيير المريض
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <Field
                    label="ابحث عن المريض بالاسم أو رقم الملف"
                    type="search"
                    maxLength={120}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  <ErrorBox message={patients.error} />
                  {patients.value?.length === 0 && <p>لم يُعثر على مريض مطابق في هذه العيادة.</p>}
                  <div className="clinic-actions">
                    {patients.value?.map((patient) => (
                      <button
                        key={patient.id}
                        className="button secondary"
                        type="button"
                        onClick={() => setEditor({ ...editor, patient })}
                      >
                        {patient.name} · ملف {num(patient.fileNumber)}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <div className="clinic-form-grid">
                <Field
                  label="اسم العملية"
                  required
                  minLength={2}
                  maxLength={160}
                  value={editor.title}
                  onChange={(e) => setEditor({ ...editor, title: e.target.value })}
                />
                <Field
                  label="تاريخ العملية"
                  type="date"
                  required
                  value={editor.day}
                  onChange={(e) => setEditor({ ...editor, day: e.target.value })}
                />
                <Field
                  label="وقت العملية (اختياري)"
                  type="time"
                  value={editor.time}
                  onChange={(e) => setEditor({ ...editor, time: e.target.value })}
                />
              </div>
              <label className="field">
                <span>ملاحظات العملية (اختياري)</span>
                <textarea
                  dir="auto"
                  rows={1}
                  maxLength={4000}
                  value={editor.notes}
                  onChange={(e) => setEditor({ ...editor, notes: e.target.value })}
                />
              </label>
              <div className="clinic-actions">
                <button type="submit" className="button primary" disabled={!editor.patient}>
                  حفظ العملية
                </button>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setEditor(undefined)}
                >
                  إغلاق النموذج
                </button>
              </div>
            </fieldset>
          </form>
        </Panel>
      )}

      {transition && (
        <Panel
          title={transition.action === 'complete' ? 'تأكيد إكمال العملية' : 'تأكيد إلغاء العملية'}
        >
          <p>
            {transition.record.title} · {transition.record.patient.name}
          </p>
          <div className="clinic-actions">
            <button
              type="button"
              className="button primary"
              disabled={busy}
              onClick={() =>
                save(
                  () =>
                    api(
                      'surgeries/' + transition.record.id,
                      {
                        action: transition.action,
                        version: transition.record.version,
                      },
                      'PATCH',
                    ),
                  () => setTransition(undefined),
                )
              }
            >
              تأكيد
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => setTransition(undefined)}
            >
              رجوع
            </button>
          </div>
        </Panel>
      )}

      <Panel>
        <ErrorBox message={list.error} />
        {list.loading && <p role="status">جارٍ تحميل العمليات…</p>}
        {list.value?.rows.length === 0 && <p>لا توجد عمليات مطابقة.</p>}
        {!!list.value?.rows.length && (
          <div className="table-wrap">
            <table aria-label="العمليات">
              <thead>
                <tr>
                  <th>المريض</th>
                  <th>العملية</th>
                  <th>التاريخ والوقت</th>
                  <th>الحالة</th>
                  <th>الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {list.value.rows.map((record) => (
                  <tr key={record.id}>
                    <td>
                      {record.patient.name}
                      <br />
                      <small>ملف {num(record.patient.fileNumber)}</small>
                    </td>
                    <td>
                      <bdi>{record.title}</bdi>
                      {record.notes && (
                        <details>
                          <summary>الملاحظات</summary>
                          <p dir="auto" className="preserve-lines">
                            {record.notes}
                          </p>
                        </details>
                      )}
                    </td>
                    <td>
                      {date(record.day)}
                      {record.time && (
                        <>
                          {' '}
                          · <bdi>{record.time}</bdi>
                        </>
                      )}
                    </td>
                    <td>{statuses[record.status]}</td>
                    <td>
                      {record.status === 'scheduled' && (
                        <div className="clinic-actions">
                          <button
                            type="button"
                            className="text-button"
                            disabled={busy || !!editor || !!transition}
                            onClick={() => open(record)}
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            className="text-button"
                            disabled={busy || !!editor || !!transition}
                            onClick={() => setTransition({ record, action: 'complete' })}
                          >
                            إكمال
                          </button>
                          <button
                            type="button"
                            className="text-button"
                            disabled={busy || !!editor || !!transition}
                            onClick={() => setTransition({ record, action: 'cancel' })}
                          >
                            إلغاء العملية
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(page > 1 || list.value?.hasMore) && (
          <div className="clinic-actions">
            <button
              type="button"
              className="button secondary"
              disabled={page <= 1 || list.loading}
              onClick={() => setPage(page - 1)}
            >
              السابق
            </button>
            <span>صفحة {num(page)}</span>
            <button
              type="button"
              className="button secondary"
              disabled={!list.value?.hasMore || list.loading}
              onClick={() => setPage(page + 1)}
            >
              التالي
            </button>
          </div>
        )}
      </Panel>
    </div>
  );
}
