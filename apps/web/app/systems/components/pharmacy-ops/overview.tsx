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
import { MetricCards } from './controls';
import PharmacyTrend, { type PharmacyTrendRow } from './trend';
import type { SpecialistInvoice } from '../../../../../../packages/contracts/src/specialist';

const weekdayFormat = new Intl.DateTimeFormat('ar-IQ', {
  weekday: 'short',
  timeZone: 'Asia/Baghdad',
});

type Action = { label: string; icon: typeof ShoppingCart; run: () => void; primary?: boolean };
type StockAction = 'expired' | 'soon' | 'low';
const periods = {
  day: 'اليوم',
  week: 'آخر ٧ أيام',
  month: 'آخر ٣٠ يومًا',
  custom: 'فترة مخصصة',
} as const;
const paymentNames = { cash: 'نقدًا', card: 'بطاقة', transfer: 'تحويل' };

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
  invoices,
}: {
  base: string;
  invoices: SpecialistInvoice[];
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
  }, [base, from, to, revision, allowed]);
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
    (day): PharmacyTrendRow => ({
      label: weekdayFormat.format(new Date(day + 'T12:00:00Z')),
      sales: trend.get(day + ':sale') || 0,
      purchases: 0,
      today: day === data.today,
    }),
  );
  const days =
    Math.min(366, Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1)) || 1;
  const size = Math.max(1, Math.ceil(days / 7));
  const comparison = Array.from(
    { length: Math.ceil(days / size) },
    (_, index): PharmacyTrendRow => {
      const start = addDays(from, index * size);
      const bucket = Array.from({ length: Math.min(size, days - index * size) }, (_, i) =>
        addDays(start, i),
      );
      return {
        label: date(start),
        sales: bucket.reduce((sum, day) => sum + (trend.get(day + ':sale') || 0), 0),
        purchases: bucket.reduce((sum, day) => sum + (trend.get(day + ':purchase') || 0), 0),
      };
    },
  );
  const running = new Map<string, { name: string; unit?: string; quantity: number }>();
  const weekStart = addDays(data.today, -6);
  if (data.sales !== null) {
    for (const invoice of invoices) {
      if (invoice.day < weekStart || invoice.day > data.today) continue;
      for (const line of invoice.lines) {
        const key = JSON.stringify([line.name, line.unit || '']);
        const entry = running.get(key) || { name: line.name, unit: line.unit, quantity: 0 };
        entry.quantity += line.quantity;
        running.set(key, entry);
      }
    }
  }
  const topProducts = [...running.entries()]
    .sort(([, a], [, b]) => b.quantity - a.quantity)
    .slice(0, 4);
  const kpis = [
    { label: 'مبيعات اليوم', value: data.sales, monetary: true, icon: ShoppingCart, tone: 'green' },
    {
      label: 'المقبوض اليوم',
      value: data.received,
      monetary: true,
      icon: CircleDollarSign,
      tone: 'green',
    },
    { label: 'فواتير اليوم', value: data.saleCount, icon: ReceiptText, tone: 'teal' },
    {
      label: 'ديون العملاء',
      value: data.receivables,
      monetary: true,
      icon: Wallet,
      tone: 'orange',
    },
    {
      label: 'مستحقات الموردين',
      value: data.payables,
      monetary: true,
      icon: Truck,
      tone: 'orange',
    },
    { label: 'مخزون منخفض', value: data.stock?.low ?? null, icon: Package, tone: 'red' },
    {
      label: 'تشغيلات قريبة من الانتهاء',
      value: data.stock?.upcoming ?? null,
      icon: CalendarClock,
      tone: 'gold',
    },
  ] as const;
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
      {error && (
        <p role="alert" className="ui-error">
          {error}
        </p>
      )}
      <MetricCards
        className="pharmacy-kpis"
        items={kpis.flatMap((item) =>
          item.value === null
            ? []
            : [
                {
                  label: item.label,
                  icon: item.icon,
                  tone: item.tone,
                  value: 'monetary' in item ? money(item.value) : number(item.value),
                },
              ],
        )}
      />
      <div className="pharmacy-overview-grid pharmacy-overview-primary-grid">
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
            <PharmacyTrend rows={weekly} />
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
          <PharmacyTrend rows={comparison} secondary="المشتريات" />
          {data.sales !== null && (
            <p>إجمالي المبيعات {money(comparison.reduce((sum, row) => sum + row.sales, 0))}</p>
          )}
          {data.payables !== null && (
            <p>إجمالي المشتريات {money(comparison.reduce((sum, row) => sum + row.purchases, 0))}</p>
          )}
        </section>
      </div>
      <div className="pharmacy-overview-grid pharmacy-overview-activity-grid">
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
        {data.sales !== null && (
          <section className="ui-card control-stack pharmacy-top-products">
            <h2>
              <Package size={19} /> الأصناف الأكثر بيعًا خلال ٧ أيام
            </h2>
            {topProducts.length ? (
              <ul>
                {topProducts.map(([key, product]) => (
                  <li key={key}>
                    <b>{product.name}</b>
                    <small>
                      {number(product.quantity)} {product.unit || ''}
                    </small>
                    <meter
                      min={0}
                      max={topProducts[0][1].quantity}
                      value={product.quantity}
                      aria-label={product.name}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>لا توجد أصناف مباعة خلال الفترة.</Empty>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
