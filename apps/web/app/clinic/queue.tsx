'use client';
import { useState } from 'react';
import { CalendarDays, Clock3, Stethoscope, CircleCheck } from 'lucide-react';
import OrderAdministration from './order-administration';
import VisitStartOptions from './visit-start-options';
import { nextPatient } from './visit-actions';
import BookingForm, { type BookingSelection } from './booking-form';
import Intercom from './intercom';
import BookingTicket, {
  type BookingTicketAction,
  type BookingTicketContext,
} from './booking-ticket';
import {
  type Actions,
  type QueueData,
  type QueueRow,
  type FollowUp,
  type Visit,
  Panel,
  Field,
  ErrorBox,
  Empty,
  Status,
  useLoad,
  useSearchReady,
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
  waitingUrl,
  clinicOS = false,
  ticketContext,
  initialDay,
  initialEntry,
  selection,
  clearSelection,
  ...a
}: Actions & {
  enableDocuments?: boolean;
  waitingUrl?: string;
  clinicOS?: boolean;
  ticketContext: BookingTicketContext;
  initialDay?: string;
  initialEntry?: string;
  selection?: BookingSelection | null;
  clearSelection: () => void;
}) {
  const [administration, setAdministration] = useState('');
  const [lastBooking, setLastBooking] = useState<QueueRow>();
  const [ticketAction, setTicketAction] = useState<BookingTicketAction>();
  const [day, setDay] = useState(initialDay || baghdadDay()),
    [entry, setEntry] = useState(initialEntry),
    [q, setQ] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1),
    [serviceName, setServiceName] = useState(''),
    [formAssignmentId, setFormAssignmentId] = useState<string>();
  const searchReady = useSearchReady(q);
  const filters = `schedule?day=${day}&q=${encodeURIComponent(q)}${status ? '&status=' + status : ''}${entry ? `&entry=${entry}` : ''}`;
  const {
    value: data,
    error,
    loading,
  } = useLoad<Schedule>(
    a.api,
    searchReady ? `${filters}&page=${page}&throughPage=1` : '',
    a.tick,
    filters,
  );
  const { value: followUps, error: followError } = useLoad<FollowUp[]>(a.api, 'follow-ups', a.tick);
  const startNext = () =>
    void a.run(async () => {
      const visit = await nextPatient(a.api, a.can('forms.view') && a.can('forms.use'), {
        serviceName,
        formAssignmentId,
      });
      a.openVisit(visit.id);
    });
  const metrics = [
    ['الحجوزات المطابقة', data?.summary.bookings, CalendarDays, 'teal'],
    ['بانتظار الكشف', data?.summary.waiting, Clock3, 'gold'],
    ['قيد الكشف', data?.summary.current, Stethoscope, 'blue'],
    ['زيارات مكتملة', data?.summary.completed, CircleCheck, 'green'],
  ] as const;
  const receptionIntercom = clinicOS && !a.can('clinical.manage');
  const setStatusFilter = (value: string) => {
    setStatus(value);
    setPage(1);
  };
  const listTools = (
    <div className="reception-list-actions" role="group" aria-label="أدوات جدول المراجعين">
      {receptionIntercom && <Intercom api={a.api} doctor={false} />}
      <a className="button secondary reception-booking-jump" href="#reception-booking">
        نموذج الحجز
      </a>
      {waitingUrl && (
        <a className="button secondary" href={waitingUrl} target="_blank" rel="noopener noreferrer">
          شاشة الانتظار
        </a>
      )}
    </div>
  );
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
        {metrics.map(([label, value, Icon, tone]) => (
          <section className="clinic-card" data-tone={tone} key={label}>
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
        <div className="reception-list">
          <Panel title="قائمة المراجعين" action={receptionIntercom ? undefined : listTools}>
            {entry && (
              <button
                className="button secondary"
                onClick={() => {
                  setEntry(undefined);
                  setPage(1);
                }}
              >
                عرض كل مواعيد اليوم المحدد
              </button>
            )}
            <div className="reception-filter-controls">
              <div className="reception-filters">
                <Field
                  label="يوم جدول المراجعين"
                  type="date"
                  value={day}
                  onChange={(e) => {
                    setDay(e.target.value || baghdadDay());
                    setEntry(undefined);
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
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="">كل الحالات</option>
                    <option value="present">الحاضرون</option>
                    <option value="booked">بانتظار الحضور</option>
                    <option value="arrived">بانتظار الكشف</option>
                    <option value="called">تم النداء</option>
                    <option value="in_progress">قيد الكشف</option>
                    <option value="completed">مكتمل</option>
                    <option value="cancelled">ملغي</option>
                    <option value="no_show">لم يحضر</option>
                  </select>
                </label>
              </div>
              <div
                className="clinic-actions reception-quick-filters"
                role="group"
                aria-label="تصفية سريعة لحالة الحجز"
              >
                {[
                  ['present', 'الحاضرون'],
                  ['arrived', 'بانتظار الكشف'],
                  ['in_progress', 'قيد الكشف'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`button ${status === value ? 'primary' : 'secondary'}`}
                    aria-pressed={status === value}
                    onClick={() => setStatusFilter(status === value ? '' : value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {!clinicOS && a.can('clinical.manage') && (
              <VisitStartOptions
                actions={a}
                serviceName={serviceName}
                setServiceName={setServiceName}
                formAssignmentId={formAssignmentId}
                setFormAssignmentId={setFormAssignmentId}
              />
            )}
            {!clinicOS &&
              a.can('clinical.manage') &&
              day === baghdadDay() &&
              (data?.next || data?.current) && (
                <div className="clinic-actions">
                  {data.current?.visit ? (
                    <button
                      className="button secondary"
                      onClick={() => a.openVisit(data.current!.visit!.id)}
                    >
                      فتح الكشف الحالي
                    </button>
                  ) : (
                    <button className="button secondary" disabled={a.busy} onClick={startNext}>
                      بدء كشف التالي
                    </button>
                  )}
                </div>
              )}
            {receptionIntercom && listTools}
            <div
              className="table-wrap reception-scroll"
              role="region"
              tabIndex={0}
              aria-label="قائمة المراجعين"
            >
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
                        <Status
                          value={row.status === 'arrived' && row.calledAt ? 'called' : row.status}
                        />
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
                                  تسجيل الوصول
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
                              {day === baghdadDay() && (
                                <button
                                  className="button secondary"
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
                              )}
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
            {data && !data.rows.length && <Empty />}
            <div className="reception-pagination">
              <span role="status">
                {data
                  ? `عرض ${num(data.rows.length)} من ${num(data.total)} مراجعاً`
                  : error
                    ? ''
                    : 'جارٍ تحميل القائمة…'}
              </span>
              {data && data.page < data.pages && (
                <button
                  className="button secondary"
                  disabled={loading}
                  onClick={() => setPage(data.page + 1)}
                >
                  تحميل المزيد
                </button>
              )}
            </div>
          </Panel>
        </div>
        <div className="reception-booking" id="reception-booking" tabIndex={-1}>
          <BookingForm
            key={(selection?.patient?.id || '') + (selection?.followUp?.id || '')}
            actions={a}
            clinicOS={clinicOS}
            selection={selection}
            done={(booking) => {
              if (booking) setLastBooking(booking);
              clearSelection();
            }}
            lastBooking={lastBooking}
            openTicket={setTicketAction}
            hours={data?.hours}
          />
          {ticketAction && lastBooking && (
            <BookingTicket
              booking={lastBooking}
              context={ticketContext}
              action={ticketAction}
              close={() => setTicketAction(undefined)}
            />
          )}
        </div>
      </div>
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
