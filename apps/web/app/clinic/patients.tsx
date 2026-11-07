'use client';
import { useState } from 'react';
import { Plus, Search, Paperclip } from 'lucide-react';
import {
  type Actions,
  type Patient,
  type Visit,
  Panel,
  Field,
  ErrorBox,
  Empty,
  Pages,
  Age,
  Status,
  useLoad,
  num,
  date,
  baghdadDay,
  addDays,
} from './shared';
export default function PatientsPanel(a: Actions) {
  const [q, setQ] = useState(''),
    [day, setDay] = useState(''),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState(''),
    [creating, setCreating] = useState(false),
    [editing, setEditing] = useState(false),
    [duplicates, setDuplicates] = useState<Patient[]>([]);
  const { value: rows, error } = useLoad<Patient[]>(
    a.api,
    `patients?q=${encodeURIComponent(q)}${day ? `&day=${day}` : ''}&page=${page}`,
    a.tick,
  );
  const { value: patient, error: detailError } = useLoad<Patient>(
    a.api,
    selected ? `patients/${selected}` : 'patients?page=10000',
    a.tick,
  );
  const createVisit = (p: Patient) =>
    void a.run(async () => {
      const queue = await a.api<{ id: string; status: string; visit?: { id: string } }>('queue', {
        patientId: p.id,
        day: baghdadDay(),
        walkIn: true,
      });
      if (queue.status === 'booked')
        await a.api(`queue/${queue.id}`, { status: 'arrived' }, 'PATCH');
      if (queue.status === 'in_progress') {
        const current = await a.api<{ current: { visit: { id: string } } }>('queue');
        a.openVisit(current.current.visit.id);
        return;
      }
      const visit = await a.api<Visit>(`queue/${queue.id}/start`, {});
      a.openVisit(visit.id);
    });
  return (
    <>
      <div className="clinic-filters">
        <Field
          label="بحث بالاسم أو الهاتف أو رقم الملف"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <button
          className="button primary"
          onClick={() => {
            setCreating(true);
            setEditing(false);
          }}
        >
          {' '}
          <Plus size={17} />
          تسجيل مريض
        </button>
      </div>
      <ErrorBox message={error || detailError} />
      <Panel title="مراجعة يوم سابق">
        <div className="clinic-filters">
          <button
            className="button secondary"
            onClick={() => {
              setDay(baghdadDay());
              setPage(1);
            }}
          >
            اليوم
          </button>
          <button
            className="button secondary"
            onClick={() => {
              setDay(addDays(baghdadDay(), -1));
              setPage(1);
            }}
          >
            أمس
          </button>
          <Field
            label="اختر تاريخ المراجعة"
            type="date"
            max={baghdadDay()}
            value={day}
            onChange={(e) => {
              setDay(e.target.value);
              setPage(1);
            }}
          />
          <button
            className="button secondary"
            onClick={() => {
              setDay('');
              setPage(1);
            }}
          >
            كل المرضى
          </button>
        </div>
        <p>
          {day
            ? `المرضى أصحاب الزيارات المكتملة في ${date(day)}. افتح ملف المريض لعرض زيارات ذلك اليوم.`
            : 'عرض كل ملفات المرضى في هذه العيادة.'}{' '}
          عدد الزيارات يبقى إجمالي المكتمل عبر كل التواريخ.
        </p>
      </Panel>
      {duplicates.length > 0 && (
        <div className="notice warning" role="status">
          تم الحفظ. توجد ملفات مشابهة؛ رقم الهاتف المشترك بين أفراد الأسرة مسموح:{' '}
          {duplicates.map((p) => `${p.name} (ملف ${num(p.fileNumber)})`).join('، ')}
        </div>
      )}
      {creating && (
        <Panel
          title="تسجيل مريض جديد"
          action={
            <button className="text-button" onClick={() => setCreating(false)}>
              إلغاء
            </button>
          }
        >
          <ContactForm
            busy={a.busy}
            onSave={(values) =>
              void a.run(async () => {
                const p = await a.api<Patient & { possibleDuplicates: Patient[] }>(
                  'patients',
                  values,
                );
                setSelected(p.id);
                setCreating(false);
                setDuplicates(p.possibleDuplicates);
              })
            }
          />
        </Panel>
      )}
      <div className="clinic-patient-layout">
        <Panel title={`قائمة المرضى${day ? ' · ' + date(day) : ''}`}>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>المريض</th>
                  <th>رقم الملف</th>
                  <th>عدد الزيارات</th>
                  <th>الملف</th>
                </tr>
              </thead>
              <tbody>
                {rows?.map((p) => (
                  <tr key={p.id} className={selected === p.id ? 'selected-row' : ''}>
                    <td>
                      {p.name}
                      <small dir="ltr">{p.phone || '—'}</small>
                    </td>
                    <td>{num(p.fileNumber)}</td>
                    <td>{num(p.totalVisits || 0)}</td>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => {
                          setSelected(p.id);
                          setEditing(false);
                        }}
                      >
                        عرض الملف
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows?.length && <Empty />}
          <Pages page={page} setPage={setPage} count={rows?.length || 0} />
        </Panel>
        <div>
          {selected && patient && 'id' in patient ? (
            <>
              <Panel
                title={patient.name}
                action={<span className="clinic-tag">ملف {num(patient.fileNumber)}</span>}
              >
                <p>
                  <Age patient={patient} /> · {patient.phone || 'الهاتف غير مسجّل'}
                </p>
                <p>{patient.address || 'العنوان غير مسجّل'}</p>
                <div className="clinic-actions">
                  <button className="button secondary" onClick={() => setEditing((v) => !v)}>
                    تعديل بيانات الاتصال
                  </button>
                  {a.can('queue.manage') && (
                    <button className="button secondary" onClick={() => a.book(patient)}>
                      حجز دور للمريض
                    </button>
                  )}
                  {a.can('clinical.manage') && (
                    <button
                      className="button primary"
                      disabled={a.busy}
                      onClick={() => createVisit(patient)}
                    >
                      زيارة جديدة
                    </button>
                  )}
                </div>
                {editing && (
                  <ContactForm
                    key={patient.id}
                    patient={patient}
                    busy={a.busy}
                    onSave={(values) =>
                      void a.run(async () => {
                        const p = await a.api<Patient & { possibleDuplicates: Patient[] }>(
                          `patients/${patient.id}`,
                          values,
                          'PATCH',
                        );
                        setDuplicates(p.possibleDuplicates);
                        setEditing(false);
                      })
                    }
                  />
                )}
              </Panel>
              {a.can('clinical.manage') && (
                <>
                  <Panel title="ملخّص الملف الطبي">
                    <HealthForm key={patient.id} patient={patient} actions={a} />
                  </Panel>
                  <Panel title={day ? `زيارات ${date(day)}` : 'سجل الزيارات والوصفات'}>
                    {patient.visits
                      ?.filter((v) => !day || v.completedDay === day)
                      .map((v) => (
                        <div key={v.id} className="clinic-list-row">
                          <div>
                            <b>{v.completedAt ? date(v.completedAt) : 'مسودة كشف'}</b>
                            <p>{v.diagnosis || v.reason || 'لم يسجّل التشخيص'}</p>
                            {v.prescription && (
                              <small className="preserve-lines">الوصفة: {v.prescription}</small>
                            )}
                          </div>
                          <button className="text-button" onClick={() => a.openVisit(v.id)}>
                            {v.completedAt ? 'تفاصيل الزيارة' : 'إكمال المسودة'}
                          </button>
                        </div>
                      ))}
                    {!patient.visits?.filter((v) => !day || v.completedDay === day).length && (
                      <Empty />
                    )}
                  </Panel>
                  <Panel title="المرفقات الطبية الخاصة">
                    <p>
                      PDF أو صورة PNG/JPEG، بحد أقصى ١٨ كيلوبايت في هذه النسخة. التحميل للمخوّلين
                      فقط.
                    </p>
                    <label className="button secondary">
                      <Paperclip size={16} />
                      إرفاق ملف
                      <input
                        aria-label="إرفاق ملف طبي"
                        type="file"
                        accept="application/pdf,image/png,image/jpeg"
                        className="visually-hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          void a.run(async () => {
                            if (file.size > 18000) throw new Error('Attachment too large');
                            const contentBase64 = await new Promise<string>((resolve, reject) => {
                              const reader = new FileReader();
                              reader.onload = () => resolve(String(reader.result).split(',')[1]);
                              reader.onerror = reject;
                              reader.readAsDataURL(file);
                            });
                            await a.api(`patients/${patient.id}/attachments`, {
                              filename: file.name,
                              mime: file.type,
                              contentBase64,
                            });
                          });
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {patient.attachments?.map((file) => (
                      <div key={file.id} className="clinic-list-row">
                        <span>
                          {file.filename}
                          <small>{date(file.createdAt)}</small>
                        </span>
                        <PrivateDownload api={a.api} file={file} />
                      </div>
                    ))}
                  </Panel>
                </>
              )}
              <Panel title="الحجوزات">
                <div className="clinic-list">
                  {patient.bookings?.map((b) => (
                    <div className="clinic-list-row" key={b.id}>
                      <span>
                        {date(b.day)} · دور {num(b.number)}
                      </span>
                      <Status value={b.status} />
                    </div>
                  ))}
                  {!patient.bookings?.length && <Empty />}
                </div>
              </Panel>
            </>
          ) : (
            <Panel title="ملف المريض">
              <Search size={30} />
              <p className="clinic-empty">اختر مريضاً لعرض الملف.</p>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
function ContactForm({
  patient,
  busy,
  onSave,
}: {
  patient?: Patient;
  busy: boolean;
  onSave: (values: unknown) => void;
}) {
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget));
        onSave({ ...f, birthDate: f.birthDate || null });
      }}
    >
      <div className="clinic-form-grid">
        <Field
          label="اسم المريض"
          name="name"
          required
          minLength={2}
          maxLength={120}
          defaultValue={patient?.name}
        />
        <Field
          label="رقم الهاتف"
          name="phone"
          type="tel"
          maxLength={40}
          defaultValue={patient?.phone}
        />
        <Field
          label="تاريخ الميلاد"
          name="birthDate"
          type="date"
          max={baghdadDay()}
          defaultValue={patient?.birthDate || ''}
        />
        <label className="field">
          <span>الجنس</span>
          <select name="sex" defaultValue={patient?.sex || 'unspecified'}>
            <option value="unspecified">غير مسجّل</option>
            <option value="male">ذكر</option>
            <option value="female">أنثى</option>
          </select>
        </label>
        <Field label="العنوان" name="address" maxLength={300} defaultValue={patient?.address} />
      </div>
      <button className="button primary" disabled={busy}>
        حفظ بيانات المريض
      </button>
    </form>
  );
}
function HealthForm({ patient, actions: a }: { patient: Patient; actions: Actions }) {
  const [status, setStatus] = useState(patient.allergyStatus || 'unknown');
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void a.run(() =>
          a.api(
            `patients/${patient.id}/health`,
            {
              allergyStatus: status,
              allergies: status === 'known' ? String(f.get('allergies') || '') : '',
              chronicConditions: String(f.get('chronicConditions') || ''),
              currentMedications: String(f.get('currentMedications') || ''),
            },
            'PATCH',
          ),
        );
      }}
    >
      <label className="field">
        <span>حالة الحساسية</span>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="unknown">الحساسية غير مسجّلة</option>
          <option value="none">لا توجد حساسية معروفة</option>
          <option value="known">توجد حساسية مسجّلة</option>
        </select>
      </label>
      {status === 'known' && (
        <Field
          label="تفاصيل الحساسية"
          name="allergies"
          required
          maxLength={4000}
          defaultValue={patient.allergies}
        />
      )}
      <Field
        label="الأمراض المزمنة"
        name="chronicConditions"
        maxLength={4000}
        defaultValue={patient.chronicConditions}
      />
      <Field
        label="الأدوية الحالية"
        name="currentMedications"
        maxLength={4000}
        defaultValue={patient.currentMedications}
      />
      <button className="button secondary" disabled={a.busy}>
        حفظ الملخّص الطبي
      </button>
    </form>
  );
}
function PrivateDownload({
  api,
  file,
}: {
  api: Actions['api'];
  file: { id: string; filename: string };
}) {
  const [error, setError] = useState('');
  return (
    <>
      <button
        className="text-button"
        onClick={() => {
          setError('');
          void api<{ downloadBase64: string; mime: string }>(`attachments/${file.id}?format=json`)
            .then((data) => {
              const url = URL.createObjectURL(
                new Blob([Uint8Array.from(atob(data.downloadBase64), (c) => c.charCodeAt(0))], {
                  type: data.mime,
                }),
              );
              const a = document.createElement('a');
              a.href = url;
              a.download = file.filename;
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            })
            .catch(() => setError('تعذّر تنزيل المرفق.'));
        }}
      >
        تنزيل
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  );
}
