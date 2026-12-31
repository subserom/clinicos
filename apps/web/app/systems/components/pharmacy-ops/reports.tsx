'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  ArrowUpLeft,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarX2,
  ChartNoAxesCombined,
  Clock3,
  Download,
  Files,
  Info,
  Landmark,
  Package,
  PackageMinus,
  Printer,
  ReceiptText,
  ShoppingBag,
  ShoppingCart,
  Table2,
  TrendingUp,
  Truck,
  Undo2,
  Users,
  Wallet,
  Boxes,
  X,
  type LucideIcon,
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
import { api, date, downloadCsv, Empty, money, number, PrintDocument } from '../shared';
import { PharmacyPagination } from './pagination';
import { MetricCards } from './controls';
import { DebtChart, ProfitChart } from './report-charts';

const tabs = [
  { id: 'sales-profit', label: 'المبيعات والأرباح', icon: ChartNoAxesCombined },
  { id: 'purchases-stock', label: 'المشتريات والمخزون', icon: Package },
  { id: 'debts', label: 'الديون والتحصيل', icon: Wallet },
] as const;
type Table = PharmacyReport['tables'][number];
type Target =
  | 'sales'
  | 'saleReturns'
  | 'purchaseReturns'
  | 'purchases'
  | 'suppliers'
  | 'inventory'
  | 'low'
  | 'expiry'
  | 'expired'
  | 'movements'
  | 'debts';
type Navigation = {
  branchId: string;
  can: (permission: string) => boolean;
  onNavigate: (target: Target, supplierId?: string, period?: { from: string; to: string }) => void;
  customerHref: (branchId: string, customerId: string) => string;
};
type ReportProps = Navigation & {
  base: string;
  revision: unknown;
  financeOpen: boolean;
  onFinanceToggle: () => void;
};
type ListProps = {
  table: Table;
  printing?: boolean;
  hide?: number[];
  bar?: number;
  highlight?: number;
  customerHref?: Navigation['customerHref'];
  supplierAction?: (row: Table['rows'][number]) => void;
};
function renderCell(column: PharmacyReportColumn, value: PharmacyReportCell, printing: boolean) {
  if (value === null) return '—';
  if (typeof value === 'number')
    return printing && column.format === 'money' ? money(value) : number(value);
  if (column.format === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return printing ? (
      date(value)
    ) : (
      <bdi title={date(value)}>
        {number(+value.slice(8))}/{number(+value.slice(5, 7))}
      </bdi>
    );
  }
  return value;
}
function ReportTable({
  table,
  printing = false,
  hide = [],
  bar,
  highlight,
  customerHref,
  supplierAction,
}: ListProps) {
  const [page, setPage] = useState(0);
  const index = Math.min(page, Math.max(0, Math.ceil(table.rows.length / 10) - 1));
  const rows = printing ? table.rows : table.rows.slice(index * 10, index * 10 + 10);
  const maximum =
    bar === undefined
      ? 0
      : table.rows.reduce((max, r) => Math.max(max, Math.abs(Number(r.cells[bar]))), 0);
  if (!rows.length) return <Empty>لا توجد بيانات ضمن الفلاتر المحددة.</Empty>;
  const columns = table.columns
    .map((column, k) => ({ ...column, k }))
    .filter(({ k }) => !hide.includes(k));
  const label = (col: PharmacyReportColumn) =>
    printing
      ? col.label
      : (
          {
            'صافي التكلفة الموثّقة': 'التكلفة',
            'مجمل الربح الموثّق': 'مجمل الربح',
            'صافي المبيعات': 'الصافي',
            'عدد الفواتير': 'الفواتير',
            'فواتير غير مكتملة': 'غير مكتملة',
            'تحصيلات الفترة': 'تحصيل الفترة',
          } as Record<string, string>
        )[col.label] || col.label;
  const cells = (values: Table['rows'][number]['cells'], row?: Table['rows'][number]) =>
    columns.map((column) => {
      const k = column.k;
      const value = values[k];
      const rendered = renderCell(column, value, printing);
      return (
        <td
          key={k}
          data-label={label(column)}
          className={highlight === k ? 'pr-selected-col' : undefined}
        >
          {row && k === 0 && row.customer && customerHref ? (
            <a className="pr-link" href={customerHref(row.customer.branchId, row.customer.id)}>
              {rendered}
            </a>
          ) : row && k === 0 && supplierAction ? (
            <button type="button" className="pr-link" onClick={() => supplierAction(row)}>
              {rendered} <ArrowUpLeft size={13} />
            </button>
          ) : row && k === bar && maximum > 0 && Number(value) !== 0 ? (
            <span className="pr-bar">
              {rendered}
              <span style={{ width: (Math.abs(Number(value)) / maximum) * 100 + '%' }} />
            </span>
          ) : (
            rendered
          )}
        </td>
      );
    });
  return (
    <>
      <div className="special-table-wrap" tabIndex={0} role="region" aria-label={table.title}>
        <table className="ui-table pharmacy-mobile-table pr-table">
          <thead>
            <tr>
              {columns.map((c) => (
                <th scope="col" key={c.k}>
                  {label(c)}
                </th>
              ))}
              {customerHref && <th scope="col">التفاصيل</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                {cells(row.cells, row)}
                {customerHref && (
                  <td data-label="التفاصيل">
                    {row.customer && (
                      <a
                        className="pr-link"
                        href={customerHref(row.customer.branchId, row.customer.id)}
                      >
                        كشف الحساب <ArrowUpLeft size={14} />
                      </a>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          {table.totals && (
            <tfoot>
              <tr>
                {cells(table.totals)}
                {customerHref && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {!printing && (
        <PharmacyPagination
          page={index}
          pageSize={10}
          total={table.rows.length}
          onChange={setPage}
        />
      )}
    </>
  );
}

function ReportLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="pr-link" onClick={onClick}>
      {children}
      <ArrowUpLeft size={14} />
    </button>
  );
}
function StockSummary({
  report,
  open,
}: {
  report: PharmacyReport;
  open: (target: Target) => void;
}) {
  const stock = [
    ['inventory', 4, 'الأصناف النشطة', Boxes],
    ['low', 5, 'أصناف قاربت النفاد', PackageMinus],
    ['expiry', 6, 'تشغيلات تنتهي خلال ٩٠ يوماً', CalendarClock],
    ['expired', 8, 'تشغيلات منتهية الصلاحية', CalendarX2],
  ] as const;
  return (
    <section className="ui-card pr-panel pr-stock">
      <header>
        <h2>
          <Package size={18} />
          حالة المخزون الآن
        </h2>
        <ReportLink onClick={() => open('inventory')}>فتح المخزون</ReportLink>
      </header>
      {stock.map(([target, index, label, Icon]) => (
        <button
          type="button"
          className={'pr-stock-' + target}
          onClick={() => open(target)}
          key={target}
        >
          <Icon size={19} />
          {label}
          <strong>{number(report.metrics[index].value)}</strong>
          <ArrowUpLeft size={16} />
        </button>
      ))}
      <header>
        <small>خلال الفترة المحددة</small>
        <ReportLink onClick={() => open('movements')}>حركة المخزون</ReportLink>
      </header>
      <p className="pr-note">
        <Info size={16} />
        تتغير المشتريات والحركات حسب الفترة. تعرض الكميات والصلاحيات رصيد اليوم.
      </p>
    </section>
  );
}

function ReportPanels({ data, nav }: { data: PharmacyReport; nav: Navigation }) {
  const [focus, setFocus] = useState<number>();
  const [detail, setDetail] = useState<Target>();
  const [vendor, setVendor] = useState<Table['rows'][number]>();
  const [debtFilter, setDebtFilter] = useState('all');
  const { query, tables, metrics } = data;
  const local = query.branch === nav.branchId;
  const manager = nav.can('pharmacy.manage');
  const sell = nav.can('pharmacy.sell');
  const single = query.branch !== 'all';
  const sales = query.tab === 'sales-profit',
    supply = query.tab === 'purchases-stock';
  const open = (target: Target, supplierId?: string) => {
    const allowed =
      target === 'sales'
        ? sell
        : target === 'debts' ||
          manager ||
          (['inventory', 'low', 'expiry', 'expired'].includes(target) && sell);
    if (local && allowed) {
      nav.onNavigate(target, supplierId, { from: query.from, to: query.to });
      return;
    }
    setDetail(target);
    setVendor(undefined);
  };
  const reset = () => {
    setDetail(undefined);
    setVendor(undefined);
    setFocus(undefined);
    setDebtFilter('all');
  };
  const card = (
    k: number,
    label: string,
    icon: LucideIcon,
    tone: 'teal' | 'green' | 'blue' | 'red' | 'orange' | 'gold',
    onClick?: () => void,
  ) => ({
    label,
    icon,
    tone,
    value: metrics[k].format === 'money' ? money(metrics[k].value) : number(metrics[k].value),
    active: focus === k,
    onClick: () => {
      if (focus === k) {
        reset();
        return;
      }
      reset();
      setFocus(k);
      onClick?.();
    },
  });
  const sorted = useMemo(() => {
    const { rows } = tables[0];
    if (sales) return [...rows].reverse();
    const sortBy = supply ? 5 : 2;
    return [...rows].sort((a, b) => Number(b.cells[sortBy]) - Number(a.cells[sortBy]));
  }, [tables, sales, supply]);
  if (sales) {
    const partial = metrics[5].value > 0;
    const stats = [
      card(0, 'إجمالي المبيعات', ShoppingCart, 'teal', () => open('sales')),
      card(1, 'مرتجعات البيع', Undo2, 'red', () => {
        if (local && sell && manager) open('saleReturns');
      }),
      card(2, 'صافي المبيعات', ReceiptText, 'blue'),
      card(3, 'تكلفة البضاعة', Package, 'gold'),
      card(4, metrics[4].label, TrendingUp, 'green'),
    ];
    const table = { ...tables[0], rows: sorted };
    return (
      <>
        <MetricCards items={stats} />
        <div className="pr-grid">
          <section className="ui-card pr-panel pr-daily">
            <header>
              <h2>
                <Table2 size={18} />
                {table.title}
              </h2>
              {local && sell && <ReportLink onClick={() => open('sales')}>فواتير البيع</ReportLink>}
            </header>
            <ReportTable
              table={table}
              hide={partial ? [] : [7]}
              highlight={focus === undefined ? 6 : focus + 2}
            />
            <p className="pr-note">
              <Info size={16} />
              {data.notes[0]}
            </p>
          </section>
          <ProfitChart table={tables[0]} />
        </div>
      </>
    );
  }
  if (supply) {
    const stats = [
      card(0, 'إجمالي المشتريات', ShoppingBag, 'teal', () => open('purchases')),
      card(1, 'مرتجعات الشراء', Undo2, 'red', () => {
        if (local && manager) open('purchaseReturns');
      }),
      card(2, 'صافي المشتريات', Truck, 'green'),
      card(7, 'حركات المخزون خلال الفترة', ArrowLeftRight, 'blue', () => open('movements')),
    ];
    const supplierAction = (row: Table['rows'][number]) => {
      if (manager && row.supplier?.branchId === nav.branchId) {
        nav.onNavigate('suppliers', row.supplier.id);
        return;
      }
      reset();
      setDetail('purchases');
      setVendor(row);
    };
    let table = { ...tables[0], rows: sorted };
    let hide = single ? [1] : [];
    if (detail === 'purchases') {
      table = { ...tables[1] };
      if (vendor) {
        table.title += ' · ' + vendor.cells[0];
        table.rows = table.rows.filter((row) =>
          vendor.supplier
            ? row.supplier?.id === vendor.supplier.id
            : !row.supplier && row.cells[3] === vendor.cells[1],
        );
      }
      hide = single ? [3] : [];
    } else if (detail === 'movements') {
      table = tables[3];
    } else if (detail) {
      const balances = tables[2];
      table = {
        ...balances,
        rows: balances.rows.filter(({ cells }) =>
          detail === 'low'
            ? Number(cells[3]) <= Number(cells[4])
            : detail === 'expiry'
              ? Number(cells[5]) > 0
              : detail === 'expired'
                ? Number(cells[6]) > 0
                : true,
        ),
      };
      if (detail !== 'inventory')
        table.title = metrics[detail === 'low' ? 5 : detail === 'expiry' ? 6 : 8].label;
    }
    return (
      <>
        <MetricCards items={stats} />
        <div className="pr-grid">
          <section className="ui-card pr-panel pr-suppliers">
            <header>
              <h2>
                <Truck size={18} />
                {detail ? table.title : 'المشتريات حسب المورد'}
              </h2>
              {detail ? (
                <button type="button" className="pr-link" onClick={reset}>
                  <X size={16} />
                  العودة للموردين
                </button>
              ) : (
                <ReportLink onClick={() => open('purchases')}>فواتير الشراء</ReportLink>
              )}
            </header>
            <ReportTable
              key={table.title}
              table={table}
              hide={hide}
              bar={!detail ? 5 : undefined}
              highlight={!detail && focus !== undefined ? focus + 3 : undefined}
              supplierAction={!detail ? supplierAction : undefined}
            />
            <p className="pr-note">
              <Info size={16} />
              {data.notes[0]}
            </p>
          </section>
          <StockSummary
            report={data}
            open={(target) => {
              reset();
              open(target);
            }}
          />
        </div>
      </>
    );
  }
  const stats = [
    card(0, 'إجمالي الديون الحالية', Wallet, 'orange', () => setDebtFilter('due')),
    card(1, 'التحصيل خلال الفترة', ReceiptText, 'green', () => setDebtFilter('collected')),
    card(2, 'فواتير عليها رصيد', Files, 'blue', () => {
      if (local) open('debts');
      else setDebtFilter('due');
    }),
    card(3, 'عملاء عليهم ديون', Users, 'teal', () => setDebtFilter('due')),
  ];
  const rows = sorted.filter(
    (row) => debtFilter === 'all' || Number(row.cells[debtFilter === 'due' ? 2 : 3]) > 0,
  );
  const table = {
    ...tables[0],
    rows,
    totals:
      debtFilter === 'all'
        ? tables[0].totals
        : [
            'إجمالي المعروض',
            null,
            ...[2, 3].map((n) => rows.reduce((total, r) => total + Number(r.cells[n]), 0)),
          ],
  };
  return (
    <>
      <MetricCards items={stats} />
      <div className="pr-grid">
        <section className="ui-card pr-panel pr-accounts">
          <header>
            <h2>
              <Users size={18} />
              أرصدة العملاء والتحصيل
            </h2>
            <select
              aria-label="فلترة أرصدة العملاء"
              value={debtFilter}
              onChange={(e) => {
                setDebtFilter(e.target.value);
                setFocus(undefined);
              }}
            >
              <option value="all">الكل</option>
              <option value="due">عليهم ديون</option>
              <option value="collected">دفعوا خلال الفترة</option>
            </select>
          </header>
          <ReportTable key={debtFilter} table={table} bar={2} customerHref={nav.customerHref} />
          <p className="pr-note">
            <Info size={16} />
            التحصيل يشمل الدفعات اللاحقة بتاريخ استلامها. افتح كشف الحساب لمراجعة دفعات العميل.
          </p>
        </section>
        <DebtChart
          table={tables[1]}
          action={local && <ReportLink onClick={() => open('debts')}>فتح الديون</ReportLink>}
        />
      </div>
    </>
  );
}

const presets = [
  { id: 'today', label: 'اليوم' },
  { id: 'week', label: 'هذا الأسبوع' },
  { id: 'month', label: 'هذا الشهر' },
  { id: 'custom', label: 'فترة محدّدة' },
] as const;
type Preset = (typeof presets)[number]['id'];
function selectedPeriod(preset: Exclude<Preset, 'custom'>) {
  const to = baghdadDay();
  // The reporting week starts on Saturday in Iraq.
  const weekday = new Date(to + 'T12:00:00Z').getUTCDay();
  return {
    to,
    from:
      preset === 'month'
        ? to.slice(0, 8) + '01'
        : preset === 'week'
          ? addDays(to, -((weekday + 1) % 7))
          : to,
  };
}
export default function PharmacyReports(props: ReportProps) {
  const { base, branchId, revision, financeOpen, onFinanceToggle } = props;
  const [applied, setApplied] = useState<PharmacyReportQuery>(() => ({
    ...selectedPeriod('week'),
    branch: branchId,
    tab: 'sales-profit',
  }));
  const [preset, setPreset] = useState<Preset>('week');
  const [filters, setFilters] = useState(applied);
  const [editing, setEditing] = useState(false);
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

  const changePreset = (key: Preset) => {
    if (key === 'custom') {
      setFilters(applied);
      setEditing(!editing);
      return;
    }
    setEditing(false);
    setPreset(key);
    setApplied({ ...applied, ...selectedPeriod(key) });
  };
  return (
    <div className="pharmacy-report-workspace pharmacy-workspace-tabs control-stack">
      <header className="workspace-section-heading pharmacy-report-heading">
        <h1>التقارير</h1>
        <div className="actions">
          <button
            type="button"
            className="ui-button secondary"
            aria-expanded={financeOpen}
            onClick={onFinanceToggle}
          >
            <Landmark size={17} />
            العمليات المالية والمطابقة
          </button>
          <button
            type="button"
            className="ui-button secondary"
            disabled={!current || !!error}
            onClick={() => current && setPrinting(current)}
          >
            <Printer size={17} />
            طباعة
          </button>
          <button
            type="button"
            className="ui-button"
            disabled={!current || !!error}
            onClick={() => current && exportReport(current)}
          >
            <Download size={17} />
            تصدير CSV
          </button>
        </div>
      </header>
      <div className="pr-toolbar">
        <label className="pr-branch">
          <Building2 size={16} />
          <select
            aria-label="الفرع"
            value={applied.branch}
            onChange={(e) => setApplied({ ...applied, branch: e.target.value })}
          >
            {!branches.length && <option value={branchId}>الفرع الحالي</option>}
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
            {branches.length > 1 && <option value="all">كل الفروع</option>}
          </select>
        </label>
        <button
          type="button"
          className="ui-button secondary"
          aria-expanded={editing}
          onClick={() => changePreset('custom')}
        >
          <CalendarDays size={16} />
          {date(applied.from)}
          {applied.from !== applied.to && ' – ' + date(applied.to)}
        </button>
        <div className="pr-presets" role="group" aria-label="اختيار الفترة">
          {presets.map((option) => (
            <button
              type="button"
              key={option.id}
              aria-pressed={option.id === preset}
              aria-expanded={option.id === 'custom' ? editing : undefined}
              onClick={() => changePreset(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <small>
          {applied.tab !== 'sales-profit' && current
            ? 'الأرصدة بتاريخ ' + date(current.asOf) + ' · '
            : ''}
          المبالغ بالدينار العراقي
        </small>
      </div>
      {editing && (
        <form
          className="pr-custom"
          onSubmit={(event) => {
            event.preventDefault();
            setPreset('custom');
            setApplied({ ...applied, from: filters.from, to: filters.to });
            setEditing(false);
          }}
        >
          <label>
            من
            <input
              required
              type="date"
              max={filters.to}
              value={filters.from}
              onChange={(e) => setFilters({ ...filters, from: e.target.value })}
            />
          </label>
          <label>
            إلى
            <input
              required
              type="date"
              min={filters.from}
              max={filters.from ? addDays(filters.from, 365) : undefined}
              value={filters.to}
              onChange={(e) => setFilters({ ...filters, to: e.target.value })}
            />
          </label>
          <button type="submit" className="ui-button">
            تطبيق
          </button>
          <button type="button" className="ui-button secondary" onClick={() => setEditing(false)}>
            إلغاء
          </button>
        </form>
      )}
      {(error || branchError) && (
        <div className="pr-toolbar">
          <p role="alert" className="ui-error">
            {error || branchError}
          </p>
          <button
            type="button"
            className="ui-button secondary"
            onClick={() => setRetry((v) => v + 1)}
          >
            إعادة المحاولة
          </button>
        </div>
      )}
      <SettingsTabs
        label="أنواع تقارير الصيدلية"
        value={applied.tab}
        activeOnly
        onChange={(id) => {
          const tab = tabs.find((t) => t.id === id);
          if (tab) setApplied((old) => ({ ...old, tab: tab.id }));
        }}
        tabs={tabs.map(({ id, label, icon: Icon }) => ({
          id,
          label,
          icon: <Icon size={18} />,
          content: error ? null : current ? (
            <ReportPanels key={url} data={current} nav={props} />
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
            <section key={table.title}>
              <h2>{table.title}</h2>
              <ReportTable table={table} printing />
            </section>
          ))}
        </PrintDocument>
      )}
    </div>
  );
}
