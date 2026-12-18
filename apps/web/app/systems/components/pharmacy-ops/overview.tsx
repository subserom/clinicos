'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  ChartColumn,
  ChevronLeft,
  CircleDollarSign,
  ClipboardList,
  Package,
  ReceiptText,
  RefreshCw,
  ShoppingCart,
  Truck,
  Wallet,
  Zap,
} from 'lucide-react';
import { addDays, baghdadDay } from '../../../../../../packages/config/src/clinic-time';
import {
  invoiceBalance,
  invoiceNet,
  invoicePaid,
  type PharmacyOverviewData,
  type PharmacyOverviewInvoice,
} from '../../../../../../packages/contracts/src/pharmacy-operations';
import { api, date, Empty, money, number } from '../shared';

type Action = { label: string; icon: typeof ShoppingCart; run: () => void; primary?: boolean };
type StockAction = 'expired' | 'soon' | 'low';
type Datum = { label: string; sales: number; purchases: number; today?: boolean };
const periods = {
  day: 'اليوم',
  week: 'آخر ٧ أيام',
  month: 'آخر ٣٠ يومًا',
  custom: 'فترة مخصصة',
} as const;
const paymentNames = { cash: 'نقدًا', card: 'بطاقة', transfer: 'تحويل' };

function Trend({ rows, compare }: { rows: Datum[]; compare?: boolean }) {
  if (!rows.some((row) => row.sales || (compare && row.purchases)))
    return <Empty>لا توجد عمليات مسجلة خلال الفترة.</Empty>;
  const max = Math.max(
    1,
    ...rows.flatMap((row) => [Math.abs(row.sales), compare ? Math.abs(row.purchases) : 0]),
  );
  return (
    <div
      className="pharmacy-plot"
      aria-label={compare ? 'رسم المبيعات والمشتريات' : 'رسم المبيعات'}
    >
      {rows.map((row) => (
        <div key={row.label} className="pharmacy-plot-day" data-today={row.today || undefined}>
          <div className="pharmacy-plot-bars">
            <span
              title={'المبيعات ' + money(row.sales)}
              className="pharmacy-plot-sale"
              data-negative={row.sales < 0 || undefined}
              style={{ height: (Math.abs(row.sales) / max) * 100 + '%' }}
            />
            {compare && (
              <span
                title={'المشتريات ' + money(row.purchases)}
                className="pharmacy-plot-purchase"
                data-negative={row.purchases < 0 || undefined}
                style={{ height: (Math.abs(row.purchases) / max) * 100 + '%' }}
              />
            )}
          </div>
          <small>{row.label}</small>
        </div>
      ))}
    </div>
  );
}
function Recent({
  rows,
  purchase,
  open,
}: {
  rows: PharmacyOverviewInvoice[];
  purchase?: boolean;
  open?: () => void;
}) {
  return (
    <section className="ui-card control-stack">
      <div className="special-toolbar">
        <h2>
          {purchase ? <Truck size={19} /> : <ShoppingCart size={19} />}
          {purchase ? 'آخر المشتريات' : 'آخر عمليات البيع'}
        </h2>
        {open && (
          <button className="text-button" type="button" onClick={open}>
            عرض الكل <ChevronLeft size={16} />
          </button>
        )}
      </div>
      {rows.length ? (
        <div className="special-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>الفاتورة</th>
                <th>التاريخ</th>
                <th>{purchase ? 'المورد' : 'طريقة الدفع'}</th>
                <th>الإجمالي</th>
                <th>{purchase ? 'المدفوع' : 'الحالة'}</th>
                {purchase && <th>المتبقي</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const methods = [...new Set(row.receipts.map((receipt) => receipt.method))].map(
                  (key) => paymentNames[key as keyof typeof paymentNames] || 'غير مسجلة',
                );
                return (
                  <tr key={row.id}>
                    <td>
                      <bdi>{row.reference}</bdi>
                    </td>
                    <td>{date(row.day)}</td>
                    <td>{purchase ? row.contactName || '—' : methods.join('، ') || 'آجل'}</td>
                    <td>{money(invoiceNet(row))}</td>
                    <td>
                      {purchase ? (
                        money(invoicePaid(row))
                      ) : (
                        <span
                          className={'special-badge ' + (invoiceBalance(row) > 0 ? 'warn' : '')}
                        >
                          {invoiceBalance(row) > 0 ? 'مستحق' : 'مدفوعة'}
                        </span>
                      )}
                    </td>
                    {purchase && <td>{money(invoiceBalance(row))}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>لا توجد فواتير مسجلة.</Empty>
      )}
    </section>
  );
}
export default function PharmacyOverview({
  base,
  revision,
  actions,
  openStock,
  openSales,
  openPurchases,
  allowed,
}: {
  base: string;
  revision: unknown;
  actions: Action[];
  openStock: (action: StockAction) => void;
  openSales?: () => void;
  openPurchases?: () => void;
  allowed: boolean;
}) {
  const today = baghdadDay();
  const [period, setPeriod] = useState<keyof typeof periods>('month');
  const [custom, setCustom] = useState({ from: addDays(today, -29), to: today });
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<PharmacyOverviewData>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const from =
    period === 'custom'
      ? custom.from
      : period === 'day'
        ? today
        : addDays(today, period === 'week' ? -6 : -29);
  const to = period === 'custom' ? custom.to : today;
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    setError('');
    setLoading(true);
    void api(
      base + '/operations/overview?' + new URLSearchParams({ from, to, method: 'all' }),
      undefined,
      'GET',
      controller.signal,
    )
      .then((next: PharmacyOverviewData) => {
        if (!controller.signal.aborted) setData(next);
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [base, from, to, refresh, revision, allowed]);
  if (!allowed) return <Empty>لا توجد مؤشرات متاحة لصلاحيات هذا الحساب.</Empty>;
  if (!data)
    return error ? (
      <p role="alert" className="ui-error">
        {error}
      </p>
    ) : (
      <p role="status">جارٍ تحميل مؤشرات الصيدلية…</p>
    );
  const trend = new Map(data.trend.map((row) => [row.day + ':' + row.kind, row.value]));
  const weekly = Array.from({ length: 7 }, (_, i) => addDays(data.today, i - 6)).map(
    (day): Datum => ({
      label: new Date(day + 'T12:00:00Z').toLocaleDateString('ar-IQ', {
        weekday: 'short',
        timeZone: 'Asia/Baghdad',
      }),
      sales: trend.get(day + ':sale') || 0,
      purchases: 0,
      today: day === data.today,
    }),
  );
  const days =
    Math.min(366, Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1)) || 1;
  const size = Math.max(1, Math.ceil(days / 7));
  const comparison = Array.from({ length: Math.ceil(days / size) }, (_, index): Datum => {
    const start = addDays(from, index * size);
    const bucket = Array.from({ length: Math.min(size, days - index * size) }, (_, i) =>
      addDays(start, i),
    );
    return {
      label: date(start),
      sales: bucket.reduce((sum, day) => sum + (trend.get(day + ':sale') || 0), 0),
      purchases: bucket.reduce((sum, day) => sum + (trend.get(day + ':purchase') || 0), 0),
    };
  });
  const kpis = [
    { label: 'مبيعات اليوم', value: data.sales, monetary: true, icon: ShoppingCart, tone: 'green' },
    {
      label: 'المقبوض اليوم',
      value: data.received,
      monetary: true,
      icon: CircleDollarSign,
      tone: 'green',
    },
    { label: 'فواتير اليوم', value: data.saleCount, icon: ReceiptText, tone: 'green' },
    { label: 'ديون العملاء', value: data.receivables, monetary: true, icon: Wallet, tone: 'blue' },
    { label: 'مستحقات الموردين', value: data.payables, monetary: true, icon: Truck, tone: 'blue' },
    { label: 'مخزون منخفض', value: data.stock?.low ?? null, icon: Package, tone: 'red' },
    {
      label: 'تشغيلات قريبة من الانتهاء',
      value: data.stock?.upcoming ?? null,
      icon: CalendarClock,
      tone: 'amber',
    },
  ];
  const alerts =
    data.stock &&
    ([
      {
        id: 'expired',
        label: 'تشغيلات منتهية الصلاحية',
        value: data.stock.expired,
        tone: 'red',
        icon: AlertTriangle,
      },
      {
        id: 'soon',
        label: 'تشغيلات قريبة من الانتهاء',
        value: data.stock.upcoming,
        tone: 'amber',
        icon: CalendarClock,
      },
      {
        id: 'low',
        label: 'أصناف بمخزون منخفض',
        value: data.stock.low,
        tone: 'amber',
        icon: Package,
      },
    ] as const);
  return (
    <div className="pharmacy-overview control-stack" aria-busy={loading}>
      <div className="special-toolbar">
        <p>ملخص أداء الصيدلية</p>
        <button
          type="button"
          className="ui-button secondary"
          disabled={loading}
          onClick={() => setRefresh((rev) => rev + 1)}
        >
          <RefreshCw size={15} /> تحديث النظرة العامة
        </button>
      </div>
      {error && (
        <p role="alert" className="ui-error">
          {error}
        </p>
      )}
      <div className="pharmacy-kpis">
        {kpis
          .filter((row) => row.value !== null)
          .map(({ label, value, monetary, icon: Icon, tone }) => (
            <section className="ui-card pharmacy-kpi" data-tone={tone} key={label}>
              <Icon size={22} />
              <div>
                <strong>{monetary ? money(value!) : number(value!)}</strong>
                <small>{label}</small>
              </div>
            </section>
          ))}
      </div>
      <div className="pharmacy-overview-grid">
        {alerts && (
          <section className="ui-card control-stack">
            <h2>
              <Bell size={19} /> تنبيهات الصيدلية
            </h2>
            {alerts.some((row) => row.value > 0) ? (
              alerts
                .filter((row) => row.value > 0)
                .map(({ id, label, value, tone, icon: Icon }) => (
                  <button
                    className="pharmacy-alert-link"
                    data-tone={tone}
                    type="button"
                    key={id}
                    onClick={() => openStock(id)}
                  >
                    <Icon size={20} />
                    <span>{label}</span>
                    <strong>{number(value)}</strong>
                    <ChevronLeft size={16} />
                  </button>
                ))
            ) : (
              <Empty>لا توجد تنبيهات مخزون حالية.</Empty>
            )}
          </section>
        )}
        {data.sales !== null && (
          <section className="ui-card control-stack">
            <h2>
              <ChartColumn size={19} /> مبيعات آخر ٧ أيام
            </h2>
            <Trend rows={weekly} />
          </section>
        )}
        <section className="ui-card control-stack">
          <h2>المبيعات والمشتريات حسب الفترة</h2>
          <label className="field">
            الفترة
            <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
              {Object.entries(periods).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {period === 'custom' && (
            <form
              className="actions"
              onSubmit={(e) => {
                e.preventDefault();
                const values = new FormData(e.currentTarget);
                setCustom({ from: String(values.get('from')), to: String(values.get('to')) });
              }}
            >
              <label className="field">
                من
                <input name="from" type="date" defaultValue={from} max={today} required />
              </label>
              <label className="field">
                إلى
                <input name="to" type="date" defaultValue={to} max={today} required />
              </label>
              <button className="ui-button secondary" type="submit">
                تطبيق
              </button>
            </form>
          )}
          <Trend rows={comparison} compare />
          {data.sales !== null && (
            <p>إجمالي المبيعات {money(comparison.reduce((sum, row) => sum + row.sales, 0))}</p>
          )}
          {data.payables !== null && (
            <p>إجمالي المشتريات {money(comparison.reduce((sum, row) => sum + row.purchases, 0))}</p>
          )}
        </section>
      </div>
      <div className="pharmacy-overview-grid">
        {!!actions.length && (
          <section className="ui-card control-stack">
            <h2>
              <Zap size={19} /> الاختصارات السريعة
            </h2>
            <div className="pharmacy-shortcuts">
              {actions.map(({ label, icon: Icon, run, primary }) => (
                <button
                  key={label}
                  type="button"
                  className={'ui-button ' + (primary ? '' : 'secondary')}
                  onClick={run}
                >
                  <Icon size={18} />
                  {label}
                </button>
              ))}
            </div>
          </section>
        )}
        {data.sales !== null && <Recent rows={data.latestSales} open={openSales} />}
        {data.payables !== null && (
          <Recent rows={data.latestPurchases} purchase open={openPurchases} />
        )}
      </div>
    </div>
  );
}
