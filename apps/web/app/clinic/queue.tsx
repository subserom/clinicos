'use client';
import { useState } from 'react';
import { CalendarDays, Clock3, Stethoscope, CircleCheck } from 'lucide-react';
import OrderAdministration from './order-administration';
import MedicalFormPicker from './forms/picker';
import BookingForm, { type BookingSelection } from './booking-form';
import {
  type Actions,
  type QueueData,
  type FollowUp,
  type Visit,
  Panel,
  Field,
  ErrorBox,
  Empty,
  Status,
  useLoad,
  num,
  date,
  baghdadDay,
} from './shared';
type Schedule = QueueData & {
  total: number;
  page: number;
  pages: number;
  summary: { bookings: number; waiting: number; current: number; completed: number };
  hours: { opensAt: string; closesAt: string };
};
export default function QueuePanel({
  enableDocuments,
  selection,
  clearSelection,
  ...a
}: Actions & {
  enableDocuments?: boolean;
  selection?: BookingSelection | null;
  clearSelection: () => void;
}) {
  const [administration, setAdministration] = useState('');
  const [day, setDay] = useState(baghdadDay()),
    [q, setQ] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1),
    [serviceName, setServiceName] = useState(''),
    [formAssignmentId, setFormAssignmentId] = useState('');
  const { value: data, error } = useLoad<Schedule>(
    a.api,
    `schedule?day=${day}&q=${encodeURIComponent(q)}${status ? '&status=' + status : ''}&page=${page}`,
    a.tick,
  );
  const { value: followUps, error: followError } = useLoad<FollowUp[]>(a.api, 'follow-ups', a.tick);
  const start = (id?: string) =>
    void a.run(async () => {
      const v = await a.api<Visit>(id ? `queue/${id}/start` : 'call-next', {
        ...(serviceName ? { serviceName } : {}),
        ...(formAssignmentId ? { formAssignmentId } : {}),
      });
      a.openVisit(v.id);
    });
  const metrics = [
    ['حجوزات اليوم', data?.summary.bookings, CalendarDays],
    ['بانتظار الكشف', data?.summary.waiting, Clock3],
    ['قيد الكشف', data?.summary.current, Stethoscope],
    ['زيارات مكتملة', data?.summary.completed, CircleCheck],
  ] as const;
  return (
    <div className="reception-workspace">
      {administration && (
        <OrderAdministration
          api={a.api}
          visitId={administration}
          canDispatch={a.can('orders.dispatch')}
          close={() => setAdministration('')}
        />
      )}
      <div className="reception-stats">
        {metrics.map(([label, value, Icon]) => (
          <section className="clinic-card" key={label}>
            <Icon size={23} />
            <div>
              <span>{label}</span>
              <strong>{value === undefined ? '—' : num(value)}</strong>
            </div>
          </section>
        ))}
      </div>
      <ErrorBox message={error || followError} />
      <div className="reception-layout">
        <div className="reception-booking">
          <BookingForm
            key={(selection?.patient?.id || '') + (selection?.followUp?.id || '')}
            actions={a}
            selection={selection}
            done={clearSelection}
            hours={data?.hours}
          />
        </div>
        <div className="reception-list">
          <Panel title="قائمة المراجعين" action={<CalendarDays size={22} />}>
            <div className="reception-filters">
              <Field
                label="يوم جدول المراجعين"
                type="date"
                value={day}
                onChange={(e) => {
                  setDay(e.target.value || baghdadDay());
                  setPage(1);
                }}
              />
              <Field
                label="ابحث في قائمة المراجعين"
                value={q}
                maxLength={120}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
              <label className="field">
                <span>حالة الحجز</span>
                <select
                  aria-label="حالة الحجز"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">كل الحالات</option>
                  <option value="booked">بانتظار الحضور</option>
                  <option value="arrived">بانتظار الكشف</option>
                  <option value="in_progress">قيد الكشف</option>
                  <option value="completed">مكتمل</option>
                  <option value="cancelled">ملغي</option>
                  <option value="no_show">لم يحضر</option>
                </select>
              </label>
            </div>
            <div className="table-wrap">
              <table className="reception-table">
                <thead>
                  <tr>
                    <th>رقم الدور</th>
                    <th>اسم المراجع</th>
                    <th>الموعد</th>
                    <th>الحالة</th>
                    <th>الإجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.rows.map((row) => (
                    <tr key={row.id} className={row.status === 'in_progress' ? 'selected-row' : ''}>
                      <td>
                        <b>{num(row.number)}</b>
                      </td>
                      <td>
                        {row.patient.name}
                        <small>
                          ملف {num(row.patient.fileNumber)} ·{' '}
                          {row.visitType === 'follow_up' ? 'مراجعة' : 'كشف أول'}
                        </small>
                        {row.bookingNote && <small>{row.bookingNote}</small>}
                      </td>
                      <td>{row.appointmentTime || 'بالتسلسل'}</td>
                      <td>
                        <Status value={row.status} />
                      </td>
                      <td>
                        <div className="clinic-actions">
                          {a.can('patients.manage') && (
                            <button
                              className="text-button"
                              onClick={() => a.openPatient?.(row.patientId)}
                            >
                              فتح الملف
                            </button>
                          )}
                          {row.status === 'booked' && (
                            <>
                              {day === baghdadDay() && (
                                <button
                                  className="button secondary"
                                  disabled={a.busy}
                                  onClick={() =>
                                    void a.run(() =>
                                      a.api(`queue/${row.id}`, { status: 'arrived' }, 'PATCH'),
                                    )
                                  }
                                >
                                  تسجيل الحضور
                                </button>
                              )}
                              <details className="reception-more">
                                <summary>المزيد</summary>
                                <button
                                  className="text-button"
                                  disabled={a.busy}
                                  onClick={() =>
                                    void a.run(() =>
                                      a.api(`queue/${row.id}`, { status: 'cancelled' }, 'PATCH'),
                                    )
                                  }
                                >
                                  إلغاء الحجز
                                </button>
                                {day <= baghdadDay() && (
                                  <button
                                    className="text-button"
                                    disabled={a.busy}
                                    onClick={() =>
                                      void a.run(() =>
                                        a.api(`queue/${row.id}`, { status: 'no_show' }, 'PATCH'),
                                      )
                                    }
                                  >
                                    لم يحضر
                                  </button>
                                )}
                              </details>
                            </>
                          )}
                          {row.status === 'arrived' && (
                            <>
                              <button
                                className="text-button"
                                disabled={a.busy}
                                onClick={() =>
                                  void a.run(() =>
                                    a.api(`queue/${row.id}`, { status: 'cancelled' }, 'PATCH'),
                                  )
                                }
                              >
                                إلغاء الحجز
                              </button>
                              {a.can('clinical.manage') && (
                                <button
                                  className="button primary"
                                  disabled={a.busy || !!data.current || day !== baghdadDay()}
                                  onClick={() => start(row.id)}
                                >
                                  بدء الكشف
                                </button>
                              )}
                            </>
                          )}
                          {enableDocuments && row.visit && (
                            <button
                              className="text-button"
                              onClick={() => setAdministration(row.visit!.id)}
                            >
                              متابعة الطلبات إدارياً
                            </button>
                          )}
                          {a.can('clinical.manage') && row.visit && (
                            <button
                              className="text-button"
                              onClick={() => a.openVisit(row.visit!.id)}
                            >
                              عرض الكشف
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data?.rows.length && <Empty />}
            <div className="reception-pagination">
              <span>
                {data
                  ? `عرض ${num(data.rows.length)} من ${num(data.total)} مراجعاً`
                  : 'جارٍ تحميل القائمة…'}
              </span>
              <div className="pagination">
                <button
                  disabled={!data || data.page <= 1}
                  onClick={() => setPage((data?.page || 1) - 1)}
                >
                  السابق
                </button>
                <span>
                  الصفحة {num(data?.page || 1)} من {num(data?.pages || 1)}
                </span>
                <button
                  disabled={!data || data.page >= data.pages}
                  onClick={() => setPage((data?.page || 1) + 1)}
                >
                  التالي
                </button>
              </div>
            </div>
          </Panel>
        </div>
      </div>
      {a.can('clinical.manage') && (
        <Panel title="إدارة الكشف">
          <p>
            الحالي: {data?.current?.patient.name || 'لا يوجد كشف جارٍ'} · التالي:{' '}
            {data?.next?.patient.name || 'لا يوجد مراجع حاضر'}
          </p>
          <ServiceChoice actions={a} value={serviceName} setValue={setServiceName} />
          {a.can('forms.use') && a.can('forms.view') && (
            <MedicalFormPicker
              api={a.api}
              value={formAssignmentId}
              onChange={setFormAssignmentId}
            />
          )}
          <div className="clinic-actions">
            <button
              className="button primary"
              disabled={a.busy || !!data?.current || !data?.next || day !== baghdadDay()}
              onClick={() => start()}
            >
              نداء التالي وبدء الكشف
            </button>
            {data?.current?.visit && (
              <button
                className="button secondary"
                onClick={() => a.openVisit(data.current!.visit!.id)}
              >
                فتح الكشف الحالي
              </button>
            )}
          </div>
        </Panel>
      )}
      <Panel title="متابعات تنتظر الحجز">
        <p>تصل فترة المتابعة وهوية المريض فقط؛ تفاصيل الكشف تبقى للطبيب.</p>
        {followUps?.map((f) => (
          <div key={f.id} className="clinic-list-row">
            <div>
              <b>{f.patient.name}</b>
              <p>
                {f.period}
                {f.requestedDay ? ' · ' + date(f.requestedDay) : ''}
              </p>
            </div>
            <button className="button secondary" onClick={() => a.book(f.patient, f)}>
              حجز المتابعة
            </button>
          </div>
        ))}
        {!followUps?.length && <Empty />}
      </Panel>
    </div>
  );
}

function ServiceChoice({
  actions: a,
  value,
  setValue,
}: {
  actions: Actions;
  value: string;
  setValue: (v: string) => void;
}) {
  const { value: services, error } = useLoad<{ name: string; price?: number }[]>(
    a.api,
    'services',
    a.tick,
  );
  return (
    <>
      <ErrorBox message={error} />
      <label className="field clinic-service-choice">
        <span>الخدمة للزيارة الجديدة</span>
        <select
          aria-label="الخدمة للزيارة الجديدة"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        >
          <option value="">الكشف بالأجرة الافتراضية</option>
          {services?.map((s) => (
            <option key={s.name} value={s.name}>
              {s.name}
              {s.price !== undefined ? ' · ' + s.price + ' د.ع' : ''}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
