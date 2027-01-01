'use client';
import { useState } from 'react';
import { CalendarDays, CheckCircle, Clock, Users, Wallet } from 'lucide-react';
import {
  type Actions,
  type QueueRow,
  type Visit,
  Panel,
  ErrorBox,
  useLoad,
  num,
  money,
  date,
} from '../shared';
type Overview = {
  bookings: number;
  waiting: number;
  completed: number;
  newPatients: number;
  receivedToday: number | null;
  allPatients: number;
  drafts: number;
  followUps: number;
  nextAvailable: string | null;
  longestWaitMinutes: number;
  queue: QueueRow[];
};
export default function ClinicOverview(a: Actions) {
  const [retry, setRetry] = useState(0);
  const { value: d, error } = useLoad<Overview>(a.api, 'overview?days=1', a.tick + retry);
  return (
    <>
      <ErrorBox message={error} />
      {error && (
        <button className="button secondary" onClick={() => setRetry((v) => v + 1)}>
          إعادة تحميل النظرة العامة
        </button>
      )}
      {!d && !error && <p role="status">جارٍ تحميل النظرة العامة…</p>}
      {d && (
        <>
          <div className="clinic-stat-grid">
            {[
              { title: 'حجوزات اليوم', value: num(d.bookings), icon: CalendarDays, tone: 'teal' as const },
              { title: 'بانتظار الكشف', value: num(d.waiting), icon: Clock, tone: 'gold' as const },
              { title: 'زيارات مكتملة اليوم', value: num(d.completed), icon: CheckCircle, tone: 'green' as const },
              { title: 'مرضى جدد اليوم', value: num(d.newPatients), icon: Users, tone: 'blue' as const },
              ...(d.receivedToday !== null
                ? [{ title: 'المقبوض اليوم', value: money(d.receivedToday), icon: Wallet, tone: 'green' as const }]
                : []),
            ].map(({ title, value, icon: Icon, tone }) => (
              <Panel key={title} title={title} tone={tone}>
                <Icon className="stat-icon" size={22} aria-hidden="true" />
                <strong className="clinic-big">{value}</strong>
              </Panel>
            ))}
          </div>
          <div className="clinic-overview-grid">
            <Panel title="قائمة انتظار اليوم">
              <p>الانتظار الجاري من الوصول حتى الآن: أطول مدة {num(d.longestWaitMinutes)} دقيقة.</p>
              {d.queue.map((q) => (
                <div key={q.id} className="clinic-list-row">
                  <b>
                    {num(q.number)} · {q.patient.name}
                  </b>
                  <button
                    className="button secondary"
                    disabled={a.busy}
                    onClick={() =>
                      void a.run(async () => {
                        const v = await a.api<Visit>(`queue/${q.id}/start`, {});
                        a.openVisit(v.id);
                      })
                    }
                  >
                    بدء الزيارة
                  </button>
                </div>
              ))}
              {!d.queue.length && <p>لا يوجد مراجع حاضر بانتظار الكشف.</p>}
              <button className="text-button" onClick={() => a.go('queue')}>
                عرض جدول المراجعين
              </button>
            </Panel>
            <Panel title="يحتاج إجراء">
              <p>{num(d.drafts)} مسودة غير مكتملة</p>
              <button className="text-button" onClick={() => a.go('visits')}>
                عرض الزيارات
              </button>
              <p>{num(d.followUps)} متابعة تنتظر التنسيق</p>
              <button className="text-button" onClick={() => a.go('queue')}>
                مراجعة المتابعات
              </button>
              <p>
                أقرب يوم متاح للحجز: {d.nextAvailable ? date(d.nextAvailable) : 'لا يوجد يوم متاح'}
              </p>
              <p>إجمالي ملفات المرضى: {num(d.allPatients)}</p>
            </Panel>
          </div>
          {a.can('reports.access') && (
            <button className="button secondary" onClick={() => a.go('reports')}>
              فتح التقارير والتصدير
            </button>
          )}
        </>
      )}
    </>
  );
}
