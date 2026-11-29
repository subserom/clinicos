'use client';
import type {
  OperationalReport,
  ReportFilter,
} from '../../../../../packages/contracts/src/clinic-reports';
import { type Actions, Panel, ErrorBox, useLoad, num } from '../shared';
import { filterPath } from './components';
export default function OperationsReport({
  a,
  filter,
  kind,
}: {
  a: Actions;
  filter: ReportFilter;
  kind: 'followups' | 'inventory';
}) {
  const { value, error } = useLoad<OperationalReport>(
    a.api,
    'reports/operations?' + filterPath(filter) + '&kind=' + kind,
    a.tick,
  );
  return (
    <Panel title={kind === 'followups' ? 'تقرير المتابعات' : 'تقرير المخزون والاستهلاك'}>
      <ErrorBox message={error} />
      {!value && !error && <p role="status">جارٍ حساب التقرير…</p>}
      {value && (
        <>
          <p>{value.note}</p>
          <p>عدد السجلات: {num(value.rows.length)}</p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {value.columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {value.rows.map((r, i) => (
                  <tr key={String(r.at(-1) || i)}>
                    {r.map((v, j) => (
                      <td key={j}>
                        {v === null ? 'غير محدد' : typeof v === 'number' ? num(v) : v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!value.rows.length && <p>لا توجد سجلات تطابق الفلاتر الحالية.</p>}
        </>
      )}
    </Panel>
  );
}
