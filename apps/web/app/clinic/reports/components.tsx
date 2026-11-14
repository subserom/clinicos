'use client';
import { useEffect, useState } from 'react';
import { Users, Clock, Wallet, ArrowDownLeft, ArrowUpLeft } from 'lucide-react';
import { Panel, Field, ErrorBox, num, money, date, baghdadDay, addDays } from '../shared';
import {
  reportQuery,
  methods,
  type ReportFilter,
  type ClinicalReport,
  type ReportOptions,
} from '../../../../../packages/contracts/src/clinic-reports';
export const defaultFilter = (): ReportFilter =>
  reportQuery.parse({
    from: addDays(baghdadDay(), -6),
    to: baghdadDay(),
    method: 'all',
  });
export const filterPath = (q: ReportFilter) => new URLSearchParams(q).toString();
export function ReportFilters({
  value,
  onChange,
  options,
}: {
  value: ReportFilter;
  onChange: (q: ReportFilter) => void;
  options?: ReportOptions;
}) {
  const [draft, setDraft] = useState(value),
    [error, setError] = useState('');
  useEffect(() => setDraft(value), [value]);
  return (
    <form
      className="clinic-report-filters"
      onSubmit={(e) => {
        e.preventDefault();
        const result = reportQuery.safeParse(draft);
        if (!result.success) {
          setError('اختر تاريخ بداية ونهاية صحيحين، بحد أقصى ٣٦٦ يوماً.');
          return;
        }
        setError('');
        onChange(result.data);
      }}
    >
      <div className="clinic-filters">
        <Field
          label="بداية فترة التقرير"
          type="date"
          required
          value={draft.from}
          onChange={(e) => setDraft({ ...draft, from: e.target.value })}
        />
        <Field
          label="نهاية فترة التقرير"
          type="date"
          required
          value={draft.to}
          onChange={(e) => setDraft({ ...draft, to: e.target.value })}
        />
        <label className="field">
          <span>طريقة دفع التقرير</span>
          <select
            aria-label="طريقة دفع التقرير"
            value={draft.method}
            onChange={(e) =>
              setDraft({ ...draft, method: e.target.value as ReportFilter['method'] })
            }
          >
            {Object.entries(methods).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>طبيب التقرير</span>
          <select
            aria-label="طبيب التقرير"
            value={draft.doctorId}
            onChange={(e) => setDraft({ ...draft, doctorId: e.target.value })}
          >
            <option value="">كل الأطباء</option>
            {options?.doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>خدمة التقرير</span>
          <select
            aria-label="خدمة التقرير"
            value={draft.serviceName}
            onChange={(e) => setDraft({ ...draft, serviceName: e.target.value })}
          >
            <option value="">كل الخدمات</option>
            {options?.services.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>نوع زيارة التقرير</span>
          <select
            aria-label="نوع زيارة التقرير"
            value={draft.visitType}
            onChange={(e) =>
              setDraft({ ...draft, visitType: e.target.value as ReportFilter['visitType'] })
            }
          >
            <option value="all">كل الأنواع</option>
            <option value="initial">كشف أول</option>
            <option value="follow_up">متابعة</option>
          </select>
        </label>
        <label className="field">
          <span>حالة زيارة التقرير</span>
          <select
            aria-label="حالة زيارة التقرير"
            value={draft.visitStatus}
            onChange={(e) =>
              setDraft({ ...draft, visitStatus: e.target.value as ReportFilter['visitStatus'] })
            }
          >
            <option value="completed">مكتملة</option>
            <option value="draft">مسودة</option>
            <option value="cancelled">ملغاة</option>
            <option value="all">كل الحالات</option>
          </select>
        </label>
        <button className="button primary" type="submit">
          تطبيق فلاتر التقرير
        </button>
      </div>
      <ErrorBox message={error} />
      <div className="clinic-actions">
        {[
          [1, 'اليوم'],
          [7, 'آخر ٧ أيام'],
          [30, 'آخر ٣٠ يوماً'],
        ].map(([days, label]) => (
          <button
            key={days}
            className="button secondary"
            type="button"
            onClick={() => {
              setError('');
              onChange({
                ...draft,
                from: addDays(baghdadDay(), 1 - Number(days)),
                to: baghdadDay(),
              });
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="clinic-report-note">
        الفترة تشمل يوم البداية والنهاية بتوقيت بغداد. طريقة الدفع تخص التدفق النقدي فقط؛ إحصاءات
        المرضى تتبع تاريخ إكمال الزيارة. تاريخ المسودة أو الزيارة الملغاة هو تاريخ إنشاء الزيارة.
        الطبيب والخدمة والنوع والحالة تصفّي الزيارات ومقبوضاتها؛ المصروفات والأرصدة المستحقة
        للموردين تبقى للفرع كله. مؤشرات المرضى والانتظار تخص الزيارات المكتملة فقط.
      </p>
    </form>
  );
}
export function ReportSummary({ report }: { report: ClinicalReport }) {
  const f = report.financial,
    a = report.activity;
  return (
    <>
      <div className="clinic-stat-grid" aria-label="مؤشرات الفترة">
        {f &&
          [
            ['المقبوض في الفترة', f.received, ArrowDownLeft],
            ['المدفوع في الفترة', f.paid, ArrowUpLeft],
            ['صافي المقبوضات', f.net, Wallet],
          ].map(([label, value, Icon]) => {
            const I = Icon as typeof Wallet;
            return (
              <Panel title={String(label)} key={String(label)}>
                <I size={22} />
                <strong className="clinic-money">{money(Number(value))}</strong>
              </Panel>
            );
          })}
        {a &&
          [
            ['زيارات مكتملة في الفترة', a.completedVisits],
            ['مرضى فريدون في الفترة', a.uniquePatients],
            ['مرضى جدد في الفترة', a.newPatients],
            ['مرضى عائدون في الفترة', a.returningPatients],
          ].map(([label, value]) => (
            <Panel title={String(label)} key={String(label)}>
              <Users size={22} />
              <strong className="clinic-big">{num(Number(value))}</strong>
            </Panel>
          ))}
        {a && (
          <Panel title="حالات الزيارات ضمن الفلتر">
            <p>
              الإجمالي {num(a.totalVisits ?? a.completedVisits)} · المسودات{' '}
              {num(a.draftVisits || 0)} · الملغاة {num(a.cancelledVisits || 0)}
            </p>
          </Panel>
        )}
        {a && (
          <Panel title="متوسط انتظار الكشف">
            <Clock size={22} />
            <strong className="clinic-big">
              {a.averageWaitMinutes === null ? 'غير متاح' : num(a.averageWaitMinutes) + ' دقيقة'}
            </strong>
            <p>
              {num(a.waitingSamples)} زيارة بتوقيت وصول وبدء صحيح · {num(a.missingWaitTimes)} بدون
              توقيت مكتمل
            </p>
          </Panel>
        )}
      </div>
      {f && (
        <Panel title="الأرصدة الحالية · مستقلة عن الفترة وطريقة الدفع">
          <div className="clinic-performance">
            <span>
              مستحقات المرضى <b>{money(f.patientDebt)}</b>
            </span>
            <span>
              التزامات العيادة <b>{money(f.clinicDebt)}</b>
            </span>
          </div>
          <p>الأجرة بعد الخصم ناقص جميع الدفعات المرتبطة. المصروف المستحق ناقص جميع دفعاته.</p>
          {f.unrecordedPaid > 0 && (
            <p className="notice">
              مدفوعات مصاريف بدون طريقة مسجلة خلال الفترة: {money(f.unrecordedPaid)}.{' '}
              {['all', 'unrecorded'].includes(report.filters.method)
                ? 'مشمولة بهذا الاختيار.'
                : 'مستبعدة من طريقة الدفع المحددة.'}
            </p>
          )}
        </Panel>
      )}
      {a && (
        <p className="clinic-report-note">
          المريض يُحسب مرة واحدة بالفترة؛ الزيارات تُحسب كل مرة. الجديد: أول زيارة مكتملة مسموحة لك
          بهذا الفرع داخل الفترة. العائد: له زيارة مسموحة قبل بدايتها. الزيارات العائدة:{' '}
          {num(a.returnVisits)}، وتشمل تكرار الزيارة داخل نفس الفترة.
        </p>
      )}
    </>
  );
}
export function ReportTable({
  report,
  kind,
}: {
  report: ClinicalReport;
  kind: 'cashflow' | 'visits';
}) {
  return (
    <Panel
      title={
        kind === 'cashflow'
          ? 'حركة القبض والدفع المطابقة للفلاتر'
          : 'الزيارات المكتملة المطابقة للفترة'
      }
    >
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {(kind === 'cashflow'
                ? ['التاريخ', 'النوع', 'البيان', 'الطريقة', 'المقبوض', 'المدفوع', 'الصافي']
                : ['إكمال الزيارة', 'المريض', 'الزيارة', 'أول زيارة مرئية بالفرع', 'الانتظار']
              ).map((label) => (
                <th key={label}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {kind === 'cashflow'
              ? report.financial?.rows.map((row) => (
                  <tr key={row.id}>
                    <td>{date(row.day)}</td>
                    <td>{row.kind === 'receipt' ? 'قبض' : 'دفع مصروف'}</td>
                    <td>{row.label}</td>
                    <td>{methods[row.method]}</td>
                    <td>{money(row.kind === 'receipt' ? row.amount : 0)}</td>
                    <td>{money(row.kind === 'expense_payment' ? row.amount : 0)}</td>
                    <td>{money(row.kind === 'receipt' ? row.amount : -row.amount)}</td>
                  </tr>
                ))
              : report.activity?.rows.map((row) => (
                  <tr key={row.id}>
                    <td>{date(row.day)}</td>
                    <td>{row.patientName}</td>
                    <td>{row.isFirstVisit ? 'أول زيارة' : 'زيارة عائدة'}</td>
                    <td>{date(row.firstVisitDay)}</td>
                    <td>
                      {row.waitMinutes === null ? 'غير متاح' : num(row.waitMinutes) + ' دقيقة'}
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {!(kind === 'cashflow' ? report.financial?.rows.length : report.activity?.rows.length) && (
        <p className="clinic-empty">لا توجد سجلات ضمن الفلاتر الحالية.</p>
      )}
    </Panel>
  );
}
export function ReportDaily({ report }: { report: ClinicalReport }) {
  const chartValue = (d: ClinicalReport['daily'][number]) =>
    report.activity ? d.visits || 0 : d.received || 0;
  const max = Math.max(1, ...report.daily.map(chartValue));
  return (
    <Panel title="أداء العيادة خلال الفترة">
      <figure className="clinic-chart">
        <svg
          role="img"
          aria-label={report.activity ? 'الزيارات المكتملة خلال الفترة' : 'المقبوض خلال الفترة'}
          viewBox="0 0 500 150"
        >
          {report.daily.map((d, i) => (
            <g key={d.day}>
              <title>
                {date(d.day)}:{' '}
                {report.activity ? num(d.visits || 0) + ' زيارة' : money(d.received || 0)}
              </title>
              <rect
                x={(i * 500) / report.daily.length + 1}
                y={125 - (chartValue(d) * 110) / max}
                height={(chartValue(d) * 110) / max}
                width={Math.max(0.5, 500 / report.daily.length - 2)}
                rx={3}
                fill="var(--mint)"
              />
            </g>
          ))}
        </svg>
        <figcaption>
          {date(report.filters.from)} — {date(report.filters.to)}
        </figcaption>
      </figure>
      <details>
        <summary>عرض الأرقام اليومية</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>اليوم</th>
                {report.activity && <th>الزيارات</th>}
                {report.financial && (
                  <>
                    <th>المقبوض</th>
                    <th>المدفوع</th>
                    <th>الصافي</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {report.daily.map((d) => (
                <tr key={d.day}>
                  <td>{date(d.day)}</td>
                  {report.activity && <td>{num(d.visits || 0)}</td>}
                  {report.financial && (
                    <>
                      <td>{money(d.received || 0)}</td>
                      <td>{money(d.paid || 0)}</td>
                      <td>{money(d.net || 0)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Panel>
  );
}
