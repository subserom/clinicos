'use client';
import ClinicOverview from './reports/overview';
import { useState } from 'react';
import { Users, Clock, CheckCircle, Wallet, CalendarDays, AlertTriangle } from 'lucide-react';
import {
  type Actions,
  type QueueRow,
  type Visit,
  Panel,
  ErrorBox,
  Empty,
  useLoad,
  num,
  money,
  date,
} from './shared';
type OverviewData = {
  today: string;
  bookings: number;
  waiting: number;
  completed: number;
  newPatients: number;
  allPatients: number;
  drafts: number;
  followUps: number;
  cancelled: number;
  noShow: number;
  longestWaitMinutes: number;
  queue: QueueRow[];
  nextAvailable: string | null;
  previous: number;
  uniquePatients: number;
  performance: { day: string; visits: number; received: number | null }[];
  receivedToday: number | null;
  receivedMonth: number | null;
};
export default function Overview(a: Actions & { clinicOS?: boolean }) {
  return a.clinicOS ? <ClinicOverview {...a} /> : <LegacyOverview {...a} />;
}
function LegacyOverview(a: Actions) {
  const [days, setDays] = useState(7);
  const { value: d, error } = useLoad<OverviewData>(a.api, `overview?days=${days}`, a.tick);
  const total = d?.performance.reduce((n, p) => n + p.visits, 0) || 0;
  return (
    <>
      <ErrorBox message={error} />
      <div className="clinic-stat-grid">
        {[
          { title: 'حجوزات اليوم', value: d?.bookings, icon: CalendarDays, tone: 'teal' as const },
          { title: 'بانتظار الطبيب', value: d?.waiting, icon: Clock, tone: 'gold' as const },
          { title: 'زيارات مكتملة اليوم', value: d?.completed, icon: CheckCircle, tone: 'green' as const },
          { title: 'مرضى جدد اليوم', value: d?.newPatients, icon: Users, tone: 'blue' as const },
          ...(d?.receivedToday !== null
            ? [{ title: 'المقبوض اليوم', value: d?.receivedToday, icon: Wallet, tone: 'green' as const }]
            : []),
        ].map((s) => (
          <Panel key={s.title} title={s.title} tone={s.tone}>
            <s.icon className="stat-icon" size={22} />
            <strong className="clinic-big">
              {typeof s.value === 'number'
                ? s.title === 'المقبوض اليوم'
                  ? money(s.value)
                  : num(s.value)
                : '—'}
            </strong>
          </Panel>
        ))}
      </div>
      <div className="clinic-overview-grid">
        <Panel
          title="قائمة الانتظار"
          action={
            <span className="clinic-tag">أطول انتظار {num(d?.longestWaitMinutes || 0)} دقيقة</span>
          }
        >
          {d?.queue.map((q) => (
            <div className="clinic-list-row" key={q.id}>
              <div>
                <b>
                  {num(q.number)} · {q.patient.name}
                </b>
                <small>ملف {num(q.patient.fileNumber)}</small>
              </div>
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
          {!d?.queue.length && <Empty />}
          <button className="text-button" onClick={() => a.go('queue')}>
            عرض جدول المراجعين
          </button>
        </Panel>
        <Panel title="يحتاج إجراء">
          <div className="clinic-action-line">
            <AlertTriangle size={20} />
            <span>{num(d?.drafts || 0)} مسودة غير مكتملة</span>
            <button className="text-button" onClick={() => a.go('visits')}>
              عرض الزيارات
            </button>
          </div>
          <div className="clinic-action-line">
            <CalendarDays size={20} />
            <span>{num(d?.followUps || 0)} متابعة مستحقة / بانتظار التنسيق</span>
            <button className="text-button" onClick={() => a.go('queue')}>
              مراجعة المتابعات
            </button>
          </div>
          <p className="clinic-availability">
            أقرب يوم متاح للحجز:{' '}
            <b>{d?.nextAvailable ? date(d.nextAvailable) : 'لا يوجد يوم متاح ضمن السنة القادمة'}</b>
          </p>
          <p>
            الملغى اليوم: {num(d?.cancelled || 0)} · لم يحضر: {num(d?.noShow || 0)}
          </p>
        </Panel>
        <Panel
          title="أداء العيادة"
          action={
            <div className="clinic-tabs compact">
              {[
                [1, 'اليوم'],
                [7, 'آخر ٧ أيام'],
                [30, 'آخر ٣٠ يوماً'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  className={days === value ? 'active' : ''}
                  onClick={() => setDays(Number(value))}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        >
          <div className="clinic-performance">
            <span>
              <b>{num(total)}</b> زيارة مكتملة
            </span>
            <span>
              <b>{num(d?.uniquePatients || 0)}</b> مريض فريد
            </span>
            <span>
              <b>{num(d?.previous || 0)}</b> بالفترة السابقة
            </span>
          </div>
          <VisitsChart data={d?.performance || []} />
          <p>إجمالي ملفات المرضى: {num(d?.allPatients || 0)} · مؤشر مستقل عن الفترة المختارة.</p>
        </Panel>
        {d?.receivedMonth !== null && (
          <Panel title="الإيرادات">
            <p>المقبوض هذا الشهر · من أول يوم في الشهر الحالي</p>
            <strong className="clinic-big">
              {typeof d?.receivedMonth === 'number' ? money(d.receivedMonth) : '—'}
            </strong>
            <p>هذا المبلغ مستقل عن فلتر أداء العيادة.</p>
            <CashChart data={d?.performance || []} />
          </Panel>
        )}
      </div>
    </>
  );
}
function VisitsChart({ data }: { data: { day: string; visits: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.visits));
  return (
    <figure className="clinic-chart">
      <svg role="img" aria-label="الزيارات المكتملة خلال الفترة" viewBox="0 0 500 150">
        {data.map((d, i) => (
          <g key={d.day}>
            <title>
              {date(d.day)}: {num(d.visits)} زيارة
            </title>
            <rect
              x={(i * 500) / data.length + 3}
              y={125 - (d.visits / max) * 110}
              width={Math.max(3, 500 / data.length - 8)}
              height={(d.visits / max) * 110}
              rx="4"
              fill="var(--mint)"
            />
          </g>
        ))}
        <path d="M0 126H500" stroke="var(--border)" />
      </svg>
      <figcaption>
        {data.length ? `${date(data[0].day)} — ${date(data.at(-1)!.day)}` : 'لا توجد بيانات بعد'}
      </figcaption>
      <details>
        <summary>عرض أرقام الرسم</summary>
        {data.map((d) => (
          <p key={d.day}>
            {date(d.day)}: {num(d.visits)}
          </p>
        ))}
      </details>
    </figure>
  );
}
function CashChart({ data }: { data: { day: string; received: number | null }[] }) {
  const max = Math.max(1, ...data.map((d) => d.received || 0));
  return (
    <figure className="clinic-chart">
      <svg
        role="img"
        aria-label="المقبوض حسب يوم الاستلام في الفترة المختارة"
        viewBox="0 0 500 150"
      >
        <polyline
          fill="none"
          stroke="var(--green)"
          strokeWidth="3"
          points={data
            .map(
              (d, i) =>
                `${(i * 480) / Math.max(1, data.length - 1) + 10},${125 - ((d.received || 0) / max) * 110}`,
            )
            .join(' ')}
        />
        {data.map((d, i) => (
          <circle
            key={d.day}
            cx={(i * 480) / Math.max(1, data.length - 1) + 10}
            cy={125 - ((d.received || 0) / max) * 110}
            r="4"
            fill="var(--green)"
          >
            <title>
              {date(d.day)}: {money(d.received || 0)}
            </title>
          </circle>
        ))}
      </svg>
      <figcaption>حركة المقبوض حسب تاريخ الاستلام</figcaption>
    </figure>
  );
}
