'use client';
import { useState } from 'react';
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
export default function QueuePanel(a: Actions) {
  const [day, setDay] = useState(baghdadDay()),
    [serviceName, setServiceName] = useState('');
  const { value: data, error } = useLoad<QueueData>(a.api, `queue?day=${day}`, a.tick);
  const { value: followUps, error: followError } = useLoad<FollowUp[]>(a.api, 'follow-ups', a.tick);
  const start = (id?: string) =>
    void a.run(async () => {
      const visit = await a.api<Visit>(
        id ? `queue/${id}/start` : 'call-next',
        serviceName ? { serviceName } : {},
      );
      a.openVisit(visit.id);
    });
  return (
    <>
      <div className="clinic-filters">
        <Field
          label="يوم جدول المراجعين"
          type="date"
          value={day}
          onChange={(e) => setDay(e.target.value || baghdadDay())}
        />
        <button className="button secondary" onClick={() => setDay(baghdadDay())}>
          اليوم
        </button>
        <p>أرقام الحجز تبدأ من ١ لكل عيادة ولكل يوم.</p>
      </div>
      <ErrorBox message={error || followError} />
      {a.can('clinical.manage') && (
        <ServiceChoice actions={a} value={serviceName} setValue={setServiceName} />
      )}
      <div className="clinic-stat-grid">
        <Panel title="داخل الكشف">
          <strong className="clinic-big">{data?.current ? num(data.current.number) : '—'}</strong>
          <p>{data?.current?.patient.name || 'لا يوجد كشف جارٍ'}</p>
          {data?.current?.visit && a.can('clinical.manage') && (
            <button className="text-button" onClick={() => a.openVisit(data.current!.visit!.id)}>
              فتح الكشف الحالي
            </button>
          )}
        </Panel>
        <Panel title="التالي من الحاضرين">
          <strong className="clinic-big">{data?.next ? num(data.next.number) : '—'}</strong>
          <p>{data?.next?.patient.name || 'لا يوجد مريض حاضر'}</p>
          {a.can('clinical.manage') && (
            <button
              className="button primary"
              disabled={a.busy || !!data?.current || !data?.next || day !== baghdadDay()}
              onClick={() => start()}
            >
              نداء التالي وبدء الكشف
            </button>
          )}
        </Panel>
        <Panel title="رقم الحجز التالي">
          <strong className="clinic-big">{num(data?.nextNumber || 1)}</strong>
          <p>مستقل عن المريض التالي للكشف.</p>
        </Panel>
      </div>
      <Panel title={`جدول المراجعين · ${date(day)}`}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>الدور</th>
                <th>المريض / الملف</th>
                <th>الوصول الفعلي</th>
                <th>الحالة</th>
                <th>الإجراء</th>
              </tr>
            </thead>
            <tbody>
              {data?.rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <b>{num(row.number)}</b>
                  </td>
                  <td>
                    {row.patient.name}
                    <small>
                      ملف {num(row.patient.fileNumber)} · {row.patient.phone}
                    </small>
                  </td>
                  <td>
                    {row.arrivedAt
                      ? new Intl.DateTimeFormat('ar-IQ', {
                          timeStyle: 'short',
                          timeZone: 'Asia/Baghdad',
                        }).format(new Date(row.arrivedAt))
                      : 'لم يسجّل الوصول'}
                  </td>
                  <td>
                    <Status value={row.status} />
                  </td>
                  <td>
                    <div className="clinic-actions">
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
                        </>
                      )}
                      {a.can('clinical.manage') && row.status === 'arrived' && (
                        <button
                          className="button primary"
                          disabled={a.busy || !!data.current || day !== baghdadDay()}
                          onClick={() => start(row.id)}
                        >
                          بدء الزيارة
                        </button>
                      )}
                      {a.can('clinical.manage') && row.visit && (
                        <button className="text-button" onClick={() => a.openVisit(row.visit!.id)}>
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
      </Panel>
      <Panel title="متابعات تنتظر الحجز">
        <p>تصل فترة المتابعة وهوية المريض فقط؛ تفاصيل الكشف تبقى للطبيب.</p>
        {followUps?.map((f) => (
          <div key={f.id} className="clinic-list-row">
            <div>
              <b>{f.patient.name}</b>
              <p>
                {f.period}
                {f.requestedDay ? ` · ${date(f.requestedDay)}` : ''}
              </p>
            </div>
            <button className="button secondary" onClick={() => a.book(f.patient, f)}>
              حجز المتابعة
            </button>
          </div>
        ))}
        {!followUps?.length && <Empty />}
      </Panel>
    </>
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
