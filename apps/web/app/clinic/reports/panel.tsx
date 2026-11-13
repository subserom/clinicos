'use client';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { type Actions, ErrorBox, Panel, useLoad, describeError } from '../shared';
import type { ClinicalReport } from '../../../../../packages/contracts/src/clinic-reports';
import {
  defaultFilter,
  filterPath,
  ReportFilters,
  ReportSummary,
  ReportTable,
  ReportDaily,
} from './components';
export default function ReportsPanel(a: Actions) {
  const [filter, setFilter] = useState(defaultFilter),
    [kind, setKind] = useState<'cashflow' | 'visits'>(
      a.can('finance.manage') ? 'cashflow' : 'visits',
    ),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0);
  const { value: report, error: loadError } = useLoad<ClinicalReport>(
    a.api,
    'reports?' + filterPath(filter),
    a.tick + retry,
  );
  return (
    <div className="clinic-report-screen">
      <ReportFilters value={filter} onChange={setFilter} />
      <ErrorBox message={error || loadError} />
      {loadError && (
        <button className="button secondary" onClick={() => setRetry((v) => v + 1)}>
          إعادة تحميل التقرير
        </button>
      )}
      {!report && !loadError && <p role="status">جارٍ حساب التقرير من السجلات المسموح بها…</p>}
      {report && (
        <>
          <ReportSummary report={report} />
          <ReportDaily report={report} />
          <div className="clinic-actions" aria-label="أنواع التقارير">
            {a.can('finance.manage') && (
              <button
                className={'button ' + (kind === 'cashflow' ? 'primary' : 'secondary')}
                onClick={() => setKind('cashflow')}
              >
                تقرير التدفق النقدي
              </button>
            )}
            {a.can('clinical.manage') && (
              <button
                className={'button ' + (kind === 'visits' ? 'primary' : 'secondary')}
                onClick={() => setKind('visits')}
              >
                تقرير المرضى والزيارات
              </button>
            )}
            <button
              className="button secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  const file = await a.api<{ csv: string; filename: string }>(
                    'reports/export.csv?' + filterPath(filter) + '&kind=' + kind + '&format=json',
                  );
                  const url = URL.createObjectURL(
                      new Blob([file.csv], { type: 'text/csv;charset=utf-8' }),
                    ),
                    link = document.createElement('a');
                  link.href = url;
                  link.download = file.filename;
                  link.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                } catch (e) {
                  setError(describeError(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Download size={17} />
              تصدير CSV مطابق للتقرير
            </button>
          </div>
          <ReportTable report={report} kind={kind} />
          <Panel title="نطاق المقارنة والفلاتر">
            <p>
              المقبوض حسب receivedOn، والمدفوع حسب paidOn؛ الدفعة الجزئية تدخل بمبلغها يوم استلامها
              أو دفعها. صافي المقبوضات هو الفرق بينهما، ولا يمثل ربحاً محاسبياً.
            </p>
            <p>
              طريقة الدفع تصفّي جانبي التدفق النقدي. السجلات القديمة التي لا تحمل طريقة تبقى «غير
              مسجلة». إحصاءات الزيارات والمرضى لا تتأثر بطريقة الدفع، والأرصدة الحالية لا تتأثر
              بالفترة أو الطريقة.
            </p>
            <p>
              تعرض الشاشة وCSV نفس السجلات المسموحة لك بالفرع المحدد. نتائج الفحوص والتشخيص والوصفة
              لا تدخل هذا التصدير.
            </p>
          </Panel>
        </>
      )}
    </div>
  );
}
