'use client';

import { useEffect, useState } from 'react';
import {
  ChartNoAxesCombined,
  Download,
  Package,
  Printer,
  ReceiptText,
  Truck,
  Wallet,
} from 'lucide-react';
import type {
  PharmacyReport,
  PharmacyReportBranch,
  PharmacyReportColumn,
  PharmacyReportCell,
  PharmacyReportQuery,
} from '../../../../../../packages/contracts/src/pharmacy-accounts';
import { addDays, baghdadDay } from '../../../../../../packages/config/src/clinic-time';
import SettingsTabs from '../../../components/ui/settings-tabs';
import { api, date, downloadCsv, Empty, money, number, PrintDocument, Stats } from '../shared';
import { PharmacyPagination } from './pagination';
import PharmacyTrend from './trend';

const tabs = [
  { id: 'sales', label: 'المبيعات', icon: ReceiptText },
  { id: 'profit', label: 'الأرباح', icon: ChartNoAxesCombined },
  { id: 'stock', label: 'المخزون', icon: Package },
  { id: 'purchases', label: 'المشتريات', icon: Truck },
  { id: 'debts', label: 'الديون', icon: Wallet },
] as const;
const renderCell = (column: PharmacyReportColumn, value: PharmacyReportCell) => {
  if (value === null) return '—';
  if (typeof value === 'number') return column.format === 'money' ? money(value) : number(value);
  if (column.format === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return date(value);
  return value;
};

type Table = PharmacyReport['tables'][number];
type CustomerHref = (branchId: string, customerId: string) => string;
function ReportTable({ table, customerHref }: { table: Table; customerHref?: CustomerHref }) {
  const [page, setPage] = useState(0);
  const index = Math.min(page, Math.max(0, Math.ceil(table.rows.length / 12) - 1));
  if (!table.rows.length) {
    return (
      <section className="ui-card control-stack">
        <h2>{table.title}</h2>
        <Empty>لا توجد بيانات ضمن الفلاتر المحددة.</Empty>
      </section>
    );
  }
  const rows = customerHref ? table.rows.slice(index * 12, index * 12 + 12) : table.rows;
  return (
    <section className="ui-card control-stack">
      <h2>{table.title}</h2>
      <div className="special-table-wrap" tabIndex={0} role="region" aria-label={table.title}>
        <table className="ui-table pharmacy-mobile-table" role="table">
          <thead>
            <tr>
              {table.columns.map((column) => (
                <th scope="col" key={column.label}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                {row.cells.map((cell, index) => (
                  <td key={table.columns[index].label} data-label={table.columns[index].label}>
                    {index === 0 && row.customer && customerHref ? (
                      <a
                        className="pharmacy-report-link"
                        href={customerHref(row.customer.branchId, row.customer.id)}
                      >
                        {cell}
                      </a>
                    ) : (
                      renderCell(table.columns[index], cell)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {table.totals && (
            <tfoot>
              <tr>
                {table.totals.map((cell, index) => (
                  <td key={table.columns[index].label} data-label={table.columns[index].label}>
                    {renderCell(table.columns[index], cell)}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {customerHref && (
        <PharmacyPagination
          page={index}
          pageSize={12}
          total={table.rows.length}
          onChange={setPage}
        />
      )}
    </section>
  );
}

function SalesTrend({ table }: { table: Table }) {
  if (!table.rows.length) return null;
  const size = Math.max(1, Math.ceil(table.rows.length / 12));
  const rows = Array.from({ length: Math.ceil(table.rows.length / size) }, (_, index) => {
    const days = table.rows.slice(index * size, (index + 1) * size);
    const first = date(days[0].id);
    const last = date(days[days.length - 1].id);
    return {
      label: first === last ? first : first + ' – ' + last,
      sales: days.reduce((sum, day) => sum + Number(day.cells[1]), 0),
      purchases: days.reduce((sum, day) => sum + Number(day.cells[2]), 0),
    };
  });
  return (
    <section className="ui-card control-stack pharmacy-report-trend">
      <div className="special-toolbar">
        <h2>
          <ChartNoAxesCombined size={18} /> حركة المبيعات والمرتجعات
        </h2>
        <div className="pharmacy-trend-legend">
          <span>المبيعات</span>
          <span>المرتجعات</span>
        </div>
      </div>
      <PharmacyTrend rows={rows} secondary="المرتجعات" />
    </section>
  );
}

export default function PharmacyReports({
  base,
  branchId,
  revision,
  customerHref,
}: {
  base: string;
  branchId: string;
  revision: unknown;
  customerHref: CustomerHref;
}) {
  const [applied, setApplied] = useState<PharmacyReportQuery>(() => {
    const day = baghdadDay();
    return { from: addDays(day, -6), to: day, branch: branchId, tab: 'sales' };
  });
  const [filters, setFilters] = useState(applied);
  const [branches, setBranches] = useState<PharmacyReportBranch[]>([]);
  const [report, setReport] = useState<PharmacyReport>();
  const [printing, setPrinting] = useState<PharmacyReport>();
  const [error, setError] = useState('');
  const [branchError, setBranchError] = useState('');
  const [retry, setRetry] = useState(0);
  const root = base + '/operations/reports';
  const url = root + '?' + new URLSearchParams(applied);

  useEffect(() => {
    const controller = new AbortController();
    void api(root + '/branches', undefined, 'GET', controller.signal)
      .then((next: PharmacyReportBranch[]) => {
        if (!controller.signal.aborted) {
          setBranches(next);
          setBranchError('');
        }
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setBranchError(failure.message);
      });
    return () => controller.abort();
  }, [root, retry]);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    void api(url, undefined, 'GET', controller.signal)
      .then((next: PharmacyReport) => {
        if (!controller.signal.aborted) setReport(next);
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [url, retry, revision]);

  useEffect(() => {
    if (!printing) return;
    const frame = requestAnimationFrame(() => {
      window.print();
      setPrinting(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [printing]);

  const current =
    report &&
    Object.entries(applied).every(
      ([key, value]) => report.query[key as keyof PharmacyReportQuery] === value,
    )
      ? report
      : undefined;
  const caption = (data: PharmacyReport) => 'من ' + data.query.from + ' إلى ' + data.query.to;
  const branchNames = (data: PharmacyReport) =>
    data.branches.map((branch) => branch.name).join('، ');
  const title = (data: PharmacyReport) =>
    'التقارير — ' + tabs.find((tab) => tab.id === data.query.tab)?.label;
  const exportReport = (data: PharmacyReport) => {
    const rows: PharmacyReportCell[][] = [
      [title(data)],
      ['من', data.query.from, 'إلى', data.query.to],
      ['الفروع', branchNames(data)],
      ['الرصيد الحالي بتاريخ', data.asOf],
      ...data.notes.map((note) => [note]),
      ...data.metrics.map((metric) => [metric.label, metric.value]),
    ];
    for (const table of data.tables) {
      rows.push(
        [],
        [table.title],
        table.columns.map((column) => column.label),
        ...table.rows.map((row) => row.cells),
      );
      if (table.totals && table.rows.length) rows.push(table.totals);
    }
    downloadCsv(
      'pharmaos-' + data.query.tab + '-' + data.query.from + '-' + data.query.to + '.csv',
      rows,
    );
  };

  return (
    <div className="pharmacy-report-workspace pharmacy-workspace-tabs control-stack">
      <header className="workspace-section-heading pharmacy-report-heading">
        <h1>التقارير</h1>
        <div className="actions">
          <button
            type="button"
            className="ui-button secondary"
            disabled={!current || !!error}
            onClick={() => current && setPrinting(current)}
          >
            <Printer size={17} /> طباعة
          </button>
          <button
            type="button"
            className="ui-button secondary"
            disabled={!current || !!error}
            onClick={() => current && exportReport(current)}
          >
            <Download size={17} /> تصدير CSV
          </button>
        </div>
      </header>
      <form
        className="ui-card pharmacy-report-filters"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied({ ...filters, tab: applied.tab });
          setRetry((value) => value + 1);
        }}
      >
        <label className="field">
          من
          <input
            type="date"
            value={filters.from}
            required
            max={filters.to}
            onChange={(event) => setFilters({ ...filters, from: event.target.value })}
          />
        </label>
        <label className="field">
          إلى
          <input
            type="date"
            value={filters.to}
            required
            min={filters.from}
            onChange={(event) => setFilters({ ...filters, to: event.target.value })}
          />
        </label>
        <label className="field">
          الفرع
          <select
            value={filters.branch}
            onChange={(event) => setFilters({ ...filters, branch: event.target.value })}
          >
            {!branches.length && <option value={branchId}>الفرع الحالي</option>}
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
            {branches.length > 1 && <option value="all">كل الفروع</option>}
          </select>
        </label>
        <button type="submit" className="ui-button">
          تطبيق
        </button>
      </form>
      {branchError && (
        <p className="ui-error" role="alert">
          {branchError}
        </p>
      )}
      <SettingsTabs
        label="أنواع تقارير الصيدلية"
        value={applied.tab}
        activeOnly
        onChange={(id) => {
          const tab = tabs.find((item) => item.id === id);
          if (tab) setApplied((previous) => ({ ...previous, tab: tab.id }));
        }}
        tabs={tabs.map(({ id, label, icon: Icon }) => ({
          id,
          label,
          icon: <Icon size={18} />,
          content: error ? (
            <p className="ui-error" role="alert">
              {error}
            </p>
          ) : current ? (
            <div className="control-stack">
              <p className="pharmacy-report-context">
                {caption(current)} · {branchNames(current)}
              </p>
              <div className="pharmacy-report-stats">
                <Stats
                  items={current.metrics.map((metric) => ({
                    label: metric.label,
                    value: metric.format === 'money' ? money(metric.value) : metric.value,
                  }))}
                />
              </div>
              {current.query.tab === 'sales' && current.tables[0] && (
                <SalesTrend table={current.tables[0]} />
              )}
              {current.notes.map((note) => (
                <p key={note} className="special-help">
                  {note}
                </p>
              ))}
              {current.tables.map((table) => (
                <ReportTable key={table.title} table={table} customerHref={customerHref} />
              ))}
            </div>
          ) : (
            <p role="status">جارٍ تحميل التقرير…</p>
          ),
        }))}
      />
      {printing && (
        <PrintDocument>
          <h1>{title(printing)}</h1>
          <p>
            {caption(printing)} · {branchNames(printing)}
          </p>
          <p>الرصيد الحالي بتاريخ {printing.asOf}</p>
          {printing.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
          {printing.metrics.map((metric) => (
            <p key={metric.label}>
              {metric.label}{' '}
              {metric.format === 'money' ? money(metric.value) : number(metric.value)}
            </p>
          ))}
          {printing.tables.map((table) => (
            <ReportTable key={table.title} table={table} />
          ))}
        </PrintDocument>
      )}
    </div>
  );
}
