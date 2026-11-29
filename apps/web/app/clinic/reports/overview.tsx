'use client';
import { useState } from 'react';
import {
  type Actions,
  type QueueRow,
  type Visit,
  Panel,
  ErrorBox,
  useLoad,
  num,
  date,
} from '../shared';
import type {
  ClinicalReport,
  ReportOptions,
} from '../../../../../packages/contracts/src/clinic-reports';
import { defaultFilter, filterPath, ReportFilters, ReportSummary, ReportDaily } from './components';
type Overview = {
  report: ClinicalReport;
  bookings: number;
  waiting: number;
  completed: number;
  allPatients: number;
  drafts: number;
  followUps: number;
  nextAvailable: string | null;
  longestWaitMinutes: number;
  queue: QueueRow[];
};
export default function ClinicOverview(a: Actions) {
  const { value: options } = useLoad<ReportOptions>(a.api, 'reports/options', a.tick);
  const [filter, setFilter] = useState(defaultFilter),
    [retry, setRetry] = useState(0);
  const { value: d, error } = useLoad<Overview>(
    a.api,
    'overview?' + filterPath(filter),
    a.tick + retry,
  );
  return (
    <div className="clinic-report-screen">
      <ReportFilters value={filter} onChange={setFilter} options={options || undefined} />
      <ErrorBox message={error} />
      {error && (
        <button className="button secondary" onClick={() => setRetry((v) => v + 1)}>
          إعادة تحميل النظرة العامة
        </button>
      )}
      {!d && !error && <p role="status">جارٍ تحميل النظرة العامة…</p>}
      {d && (
        <>
          <ReportSummary report={d.report} />
          <div className="clinic-overview-grid">
            <Panel title="اليوم في العيادة · مستقل عن فترة التقرير">
              <p>
                حجوزات اليوم: <b>{num(d.bookings)}</b> · بانتظار الكشف: <b>{num(d.waiting)}</b> ·
                مكتملة اليوم: <b>{num(d.completed)}</b>
              </p>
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
              <p>
                إجمالي ملفات المرضى: {num(d.allPatients)} · لا يمثل عدد المرضى المراجعين بالفترة.
              </p>
            </Panel>
          </div>
          <ReportDaily report={d.report} />
          <button className="button secondary" onClick={() => a.go('reports')}>
            فتح التقارير والتصدير
          </button>
        </>
      )}
    </div>
  );
}
