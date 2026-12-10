'use client';
import { useState } from 'react';
import { baghdadDay, addDays } from '../../../../../../packages/config/src/clinic-time';
import {
  scheduleSlots,
  type WorkSchedule,
} from '../../../../../../packages/contracts/src/schedules';
import type { LabOperationsData } from '../../../../../../packages/contracts/src/laboratory';
import WorkScheduleFields from '../../../components/ui/work-schedule';
import { date, Empty } from '../shared';
import type { LabOps } from './use-operations';
export function LabSchedule({ ops }: { ops: LabOps }) {
  const [schedule, setSchedule] = useState<WorkSchedule | null>(ops.data?.profile.schedule || null);
  return (
    <section className="ui-card">
      <h2>مواعيد الاختصاص</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ops.run('/schedule', { version: ops.data!.profile.version, schedule }, 'PATCH');
        }}
      >
        <WorkScheduleFields value={schedule} onChange={setSchedule} disabled={ops.busy} />
        <button className="ui-button" disabled={ops.busy}>
          حفظ دوام المختبر
        </button>
      </form>
    </section>
  );
}
export default function Appointments({
  ops,
  onRegister,
}: {
  ops: LabOps;
  onRegister: (a: LabOperationsData['appointments'][number]) => void;
}) {
  const [day, setDay] = useState(addDays(baghdadDay(), 1)),
    [time, setTime] = useState(''),
    [service, setService] = useState(''),
    [status, setStatus] = useState('booked');
  if (!ops.data) return null;
  const { catalog, profile, appointments } = ops.data,
    slots = profile.schedule ? scheduleSlots(profile.schedule, day) : [],
    selected = slots.includes(time) ? time : slots[0] || '';
  return (
    <div className="special-operations">
      <section className="ui-card">
        <h2>حجز موعد</h2>
        {!profile.schedule ? (
          <Empty>
            اضبط دوام الاختصاص من الإعدادات قبل تسجيل الحجوزات. يبقى تسجيل الطلب المباشر متاحاً.
          </Empty>
        ) : (
          <form
            className="ui-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget,
                d = new FormData(form);
              if (
                await ops.run(
                  '/appointments',
                  {
                    reference: String(d.get('reference')),
                    phone: String(d.get('phone')),
                    serviceVersionId: service,
                    day,
                    time: selected,
                  },
                  'POST',
                  true,
                )
              )
                form.reset();
            }}
          >
            <label>
              اسم أو رمز صاحب الموعد
              <input
                dir="auto"
                name="reference"
                aria-label="اسم أو رمز صاحب الموعد"
                minLength={2}
                maxLength={160}
                required
              />
            </label>
            <label>
              هاتف الموعد
              <input dir="auto" name="phone" aria-label="هاتف الموعد" maxLength={40} />
            </label>
            <label>
              خدمة الموعد
              <select
                aria-label="خدمة الموعد"
                value={service}
                required
                onChange={(e) => setService(e.target.value)}
              >
                <option value="">اختر خدمة</option>
                {catalog
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.id} value={c.versions[0].id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              تاريخ الموعد
              <input
                aria-label="تاريخ الموعد"
                type="date"
                min={baghdadDay()}
                max={addDays(baghdadDay(), 366)}
                value={day}
                required
                onChange={(e) => setDay(e.target.value)}
              />
            </label>
            <label>
              وقت الموعد
              <select
                aria-label="وقت الموعد"
                value={selected}
                required
                onChange={(e) => setTime(e.target.value)}
              >
                {slots.map((t) => {
                  const n = appointments.filter(
                    (a) => a.day === day && a.time === t && a.status !== 'cancelled',
                  ).length;
                  return (
                    <option value={t} key={t} disabled={n >= profile.schedule!.capacity}>
                      {t} — المتاح {Math.max(0, profile.schedule!.capacity - n)}
                    </option>
                  );
                })}
              </select>
            </label>
            <button className="ui-button" disabled={ops.busy || !selected}>
              حفظ الموعد
            </button>
          </form>
        )}
      </section>
      <section className="ui-card">
        <h2>سجل المواعيد</h2>
        <label>
          تصفية المواعيد
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="booked">محجوز</option>
            <option value="arrived">وصل</option>
            <option value="cancelled">ملغي</option>
            <option value="all">الكل</option>
          </select>
        </label>
        <p className="special-help">
          يعرض السجل الحجوزات من آخر ٣٠ يوماً والمواعيد القادمة، بتوقيت بغداد. الوصول لا يُنشئ طلباً
          أو دفعة تلقائياً.
        </p>
        <div className="special-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>المراجع</th>
                <th>الخدمة</th>
                <th>الموعد</th>
                <th>الحالة</th>
                <th>الإجراء</th>
              </tr>
            </thead>
            <tbody>
              {appointments
                .filter((a) => status === 'all' || a.status === status)
                .map((a) => (
                  <tr key={a.id}>
                    <td>
                      {a.reference}
                      <small>{a.phone}</small>
                    </td>
                    <td>
                      {
                        catalog.flatMap((c) => c.versions).find((v) => v.id === a.serviceVersionId)
                          ?.name
                      }
                    </td>
                    <td>
                      {date(a.day)} · {a.time}
                    </td>
                    <td>
                      {a.status === 'booked' ? 'محجوز' : a.status === 'arrived' ? 'وصل' : 'ملغي'}
                    </td>
                    <td>
                      {!a.requestId && a.status !== 'cancelled' && (
                        <>
                          <button
                            className="ui-button secondary"
                            disabled={ops.busy}
                            onClick={() => onRegister(a)}
                          >
                            تسجيل طلب من الحجز
                          </button>
                          {a.status === 'booked' && (
                            <>
                              <button
                                className="ui-button secondary"
                                disabled={ops.busy}
                                onClick={() =>
                                  ops.run(
                                    '/appointments/' + a.id,
                                    { version: a.version, status: 'arrived' },
                                    'PATCH',
                                  )
                                }
                              >
                                تأكيد الوصول
                              </button>
                              <button
                                className="ui-button secondary"
                                disabled={ops.busy}
                                onClick={() =>
                                  ops.run(
                                    '/appointments/' + a.id,
                                    { version: a.version, status: 'cancelled' },
                                    'PATCH',
                                  )
                                }
                              >
                                إلغاء الموعد
                              </button>
                            </>
                          )}
                        </>
                      )}
                      {a.requestId && 'مرتبط بطلب'}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
