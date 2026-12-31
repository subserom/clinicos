'use client';
import { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeftRight,
  CalendarDays,
  Boxes,
  ClipboardCheck,
  FileClock,
  History,
  ListFilter,
  PackagePlus,
  Pill,
  ReceiptText,
  Redo2,
  ShoppingCart,
  Undo2,
} from 'lucide-react';
import { baghdadDay, addDays } from '../../../../../../packages/config/src/clinic-time';
import type { SpecialistData } from '../../../../../../packages/contracts/src/specialist';
import { api, date, Empty, InvoicePreview, number, SearchBox } from '../shared';
import { FilterMenu, MetricCards } from './controls';
import { InventoryActions } from './inventory-actions';
import { StockTableTools } from './inventory-tables';
import { PharmacyPagination } from './pagination';

const kinds = [
  { id: 'purchase', label: 'شراء', icon: PackagePlus, tone: 'teal' },
  { id: 'sale', label: 'بيع', icon: ShoppingCart, tone: 'green' },
  { id: 'sale_return', label: 'مرتجع بيع', icon: Undo2, tone: 'blue' },
  { id: 'purchase_return', label: 'مرتجع شراء', icon: Redo2, tone: 'red' },
  { id: 'count', label: 'تسوية جرد', icon: ClipboardCheck, tone: 'gold' },
  { id: 'opening', label: 'رصيد افتتاحي', icon: Boxes, tone: 'blue' },
] as const;
const kind = (id: string) => kinds.find((entry) => entry.id === id)?.label ?? id;
type Movement = {
  id: string;
  kind: string;
  createdAt: string;
  batchId: string;
  productId: string;
  quantity: number;
  balanceAfter: number;
  employee?: string;
  sourceId: string | null;
  reason: string;
  invoiceId?: string;
  reference?: string;
};
type Result = { rows: Movement[]; total: number; kinds: { kind: string; count: number }[] };
const blank = {
  batchId: '',
  productId: '',
  kind: '',
  from: '',
  to: '',
  employee: '',
  reference: '',
  search: '',
};
const stamp = new Intl.DateTimeFormat('ar-IQ', {
  timeZone: 'Asia/Baghdad',
  hour: 'numeric',
  minute: '2-digit',
});
function Difference({ value }: { value: number }) {
  return (
    <bdi className={value > 0 ? 'inv-positive' : value < 0 ? 'inv-warn' : ''}>
      {value > 0 ? '+' : ''}
      {number(value)}
    </bdi>
  );
}
function useMovements(url: string | undefined, revision: SpecialistData) {
  const [snapshot, setSnapshot] = useState<{ url: string; result?: Result; error?: string }>();
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    api(url, undefined, 'GET', controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setSnapshot({ url, result });
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setSnapshot({ url, error: e.message });
      });
    return () => controller.abort();
  }, [url, revision]);
  return snapshot?.url === url ? snapshot : undefined;
}

export function PharmacyMovements({
  data,
  base,
  initialBatch,
  initialProduct,
}: {
  data: SpecialistData;
  base: string;
  initialBatch: string;
  initialProduct: string;
}) {
  const [filters, setFilters] = useState(() => {
    const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
    return {
      ...blank,
      batchId: initialBatch,
      productId: initialProduct,
      from: params.get('from') || '',
      to: params.get('to') || '',
    };
  });
  const [draft, setDraft] = useState(filters);
  const [page, go] = useState(0);
  const [selection, select] = useState('');
  const [preview, setPreview] = useState('');
  const [term, setTerm] = useState('');
  const change = (next: typeof filters) => {
    go(0);
    select('');
    setFilters(next);
  };
  useEffect(() => {
    const timer = setTimeout(() => {
      go(0);
      select('');
      setFilters((old) => ({ ...old, search: term.trim() }));
    }, 260);
    return () => clearTimeout(timer);
  }, [term]);
  const query = new URLSearchParams({
    page: String(page + 1),
    ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
  });
  const path = base + '/operations/movements?';
  const current = useMovements(path + query, data);
  const result = current?.result;
  const active = result?.rows.find((v) => v.id === selection) ?? result?.rows[0];
  const recent = useMovements(
    active ? path + 'batchId=' + encodeURIComponent(active.batchId) : undefined,
    data,
  );
  const lots = useMemo(
    () =>
      new Map(
        data.products.flatMap((product) =>
          product.batches.map((lot) => [lot.id, { ...lot, product }] as const),
        ),
      ),
    [data.products],
  );
  const stock = active && lots.get(active.batchId);
  const invoice = active?.invoiceId && data.invoices.find((v) => v.id === active.invoiceId);
  const clear = () => {
    setTerm('');
    change(blank);
  };
  const count = (v: number) => number(v) + (stock ? ' ' + stock.product.unit : '');
  const today = baghdadDay();
  const periods = [
    { from: '', to: '', label: 'كل الفترات' },
    { from: today, to: today, label: 'اليوم · ' + date(today) },
    { from: addDays(today, -6), to: today, label: 'آخر ٧ أيام' },
    { from: today.slice(0, 8) + '01', to: today, label: 'هذا الشهر' },
  ];
  const period = periods.findIndex((p) => p.from === filters.from && p.to === filters.to);
  const label = filters.batchId
    ? lots.get(filters.batchId)?.batch
    : data.products.find((p) => p.id === filters.productId)?.name;
  return (
    <div className="inv-area">
      <InventoryActions>
        <label className="inv-period">
          <CalendarDays size={16} aria-hidden />
          <select
            aria-label="فترة حركة المخزون"
            value={period}
            onChange={(e) => {
              const chosen = periods[Number(e.target.value)];
              if (chosen) change({ ...filters, from: chosen.from, to: chosen.to });
            }}
          >
            {period === -1 && (
              <option disabled value={-1}>
                فترة مخصصة
              </option>
            )}
            {periods.map((p, i) => (
              <option key={p.label} value={i}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <StockTableTools
          title="حركة المخزون · الصفحة الحالية"
          filename="stock-movements"
          labeled
          columns={[
            'الصنف',
            'التشغيلة',
            'التاريخ',
            'الوقت',
            'الحركة',
            'قبل',
            'التغيّر',
            'بعد',
            'الموظف',
            'المرجع',
          ]}
          rows={(result?.rows ?? []).map((v) => [
            lots.get(v.batchId)?.product.name ?? '',
            lots.get(v.batchId)?.batch ?? '',
            date(v.createdAt),
            stamp.format(new Date(v.createdAt)),
            kind(v.kind),
            v.balanceAfter - v.quantity,
            v.quantity,
            v.balanceAfter,
            v.employee ?? '',
            v.reference ?? '',
          ])}
        />
      </InventoryActions>
      <MetricCards
        items={kinds.map(({ id, label, icon, tone }) => ({
          label,
          icon,
          tone,
          value: number(result?.kinds.find((v) => v.kind === id)?.count ?? 0),
          active: filters.kind === id,
          onClick: () => change({ ...filters, kind: id === filters.kind ? '' : id }),
        }))}
      />
      <div className="pharmacy-split inv-split inv-wide">
        <section className="ui-card inv-panel">
          <div className="inv-row inv-toolbar">
            <SearchBox
              label="ابحث باسم الدواء أو رقم التشغيلة أو الفاتورة"
              value={term}
              onChange={(v) => setTerm(v.slice(0, 160))}
            />
            <select
              aria-label="نوع الحركة"
              value={filters.kind}
              onChange={(e) => change({ ...filters, kind: e.target.value })}
            >
              <option value="">كل الحركات</option>
              {kinds.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
            <FilterMenu
              active={
                !!(
                  filters.batchId ||
                  filters.productId ||
                  filters.from ||
                  filters.to ||
                  filters.employee ||
                  filters.reference
                )
              }
              onOpen={() => setDraft(filters)}
              onReset={clear}
              onApply={() => change({ ...draft, search: term.trim() })}
            >
              <label className="field">
                الصنف
                <select
                  value={draft.productId}
                  onChange={(e) => setDraft({ ...draft, productId: e.target.value, batchId: '' })}
                >
                  <option value="">كل الأصناف</option>
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                التشغيلة
                <select
                  value={draft.batchId}
                  onChange={(e) => setDraft({ ...draft, batchId: e.target.value })}
                >
                  <option value="">كل التشغيلات</option>
                  {[...lots.values()]
                    .filter((b) => !draft.productId || draft.productId === b.product.id)
                    .map((b) => (
                      <option value={b.id} key={b.id}>
                        {b.product.name} — {b.batch}
                      </option>
                    ))}
                </select>
              </label>
              <div className="pharmacy-period-fields">
                <label className="field">
                  من تاريخ
                  <input
                    type="date"
                    value={draft.from}
                    max={draft.to || undefined}
                    onChange={(e) => setDraft({ ...draft, from: e.target.value })}
                  />
                </label>
                <label className="field">
                  إلى تاريخ
                  <input
                    type="date"
                    value={draft.to}
                    min={draft.from || undefined}
                    onChange={(e) => setDraft({ ...draft, to: e.target.value })}
                  />
                </label>
              </div>
              <label className="field">
                الموظف
                <input
                  maxLength={100}
                  value={draft.employee}
                  onChange={(e) => setDraft({ ...draft, employee: e.target.value })}
                />
              </label>
              <label className="field">
                مرجع الحركة
                <input
                  maxLength={100}
                  value={draft.reference}
                  onChange={(e) => setDraft({ ...draft, reference: e.target.value })}
                  placeholder="رقم الفاتورة أو معرّف المصدر"
                />
              </label>
            </FilterMenu>
          </div>
          {(label || filters.from || filters.to || filters.employee || filters.reference) && (
            <div className="inv-row">
              <span>
                {[
                  label,
                  filters.from && 'من ' + filters.from,
                  filters.to && 'إلى ' + filters.to,
                  filters.employee,
                  filters.reference,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <button className="text-button" type="button" onClick={clear}>
                عرض كل الحركات
              </button>
            </div>
          )}
          {current?.error ? (
            <p className="ui-error" role="alert">
              {current.error}
            </p>
          ) : !result ? (
            <p role="status">جارٍ تحميل الحركة…</p>
          ) : result.rows.length ? (
            <>
              <div className="special-table-wrap">
                <table className="ui-table inv-moves">
                  <thead>
                    <tr>
                      <th>الصنف والتشغيلة</th>
                      <th>التاريخ</th>
                      <th>الحركة</th>
                      <th>قبل</th>
                      <th>التغيّر</th>
                      <th>بعد</th>
                      <th>الموظف</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((v) => {
                      const lot = lots.get(v.batchId);
                      return (
                        <tr
                          key={v.id}
                          aria-selected={v.id === active?.id}
                          onClick={() => select(v.id)}
                        >
                          <td>
                            <button
                              className="text-button"
                              type="button"
                              onClick={() => select(v.id)}
                            >
                              {lot?.product.name || 'تفاصيل الحركة'}
                              <small>
                                <bdi>{lot?.batch}</bdi>
                              </small>
                            </button>
                          </td>
                          <td>
                            {date(v.createdAt)}
                            <small>{stamp.format(new Date(v.createdAt))}</small>
                          </td>
                          <td>
                            <span
                              data-kind={v.kind}
                              className={
                                'special-badge ' +
                                (v.kind === 'count'
                                  ? 'warn'
                                  : v.kind === 'purchase_return'
                                    ? 'inv-red'
                                    : '')
                              }
                            >
                              {kind(v.kind)}
                            </span>
                          </td>
                          <td>{number(v.balanceAfter - v.quantity)}</td>
                          <td>
                            <Difference value={v.quantity} />
                          </td>
                          <td>{number(v.balanceAfter)}</td>
                          <td>{v.employee || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PharmacyPagination page={page} pageSize={10} total={result.total} onChange={go} />
            </>
          ) : (
            <Empty>لا توجد حركات موثقة ضمن الفلاتر.</Empty>
          )}
        </section>
        <aside className="ui-card inv-panel">
          <div className="inv-row">
            <h2>
              <FileClock size={18} /> تفاصيل الحركة
            </h2>
            {active && (
              <span className="special-badge" data-kind={active.kind}>
                {kind(active.kind)}
              </span>
            )}
          </div>
          {active ? (
            <>
              <div className="inv-row">
                <Pill className="inv-cube" size={38} />
                <div className="inv-grow">
                  <strong>{stock?.product.name}</strong>
                  <small>{stock?.product.scientificName}</small>
                </div>
                <span className="special-badge">
                  تشغيلة <bdi>{stock?.batch}</bdi>
                </span>
              </div>
              <div className="pharmacy-record-balances">
                <span>
                  الرصيد قبل<strong>{count(active.balanceAfter - active.quantity)}</strong>
                </span>
                <span>
                  التغيّر
                  <strong>
                    <Difference value={active.quantity} />
                  </strong>
                </span>
                <span>
                  الرصيد بعد<strong>{count(active.balanceAfter)}</strong>
                </span>
              </div>
              <dl className="inv-meta">
                <dt>وقت الحركة</dt>
                <dd>
                  {date(active.createdAt)}، {stamp.format(new Date(active.createdAt))}
                </dd>
                <dt>الموظف</dt>
                <dd>{active.employee || '—'}</dd>
                <dt>{active.reference ? 'رقم الفاتورة' : 'المرجع'}</dt>
                <dd>
                  <bdi>{active.reference || active.sourceId || '—'}</bdi>
                </dd>
                <dt>السبب</dt>
                <dd>{active.reason}</dd>
              </dl>
              <h3>
                <History size={16} /> آخر حركات التشغيلة
              </h3>
              {recent?.error ? (
                <p role="alert">{recent.error}</p>
              ) : (
                <ul className="inv-recent">
                  {recent?.result?.rows.slice(0, 3).map((v) => (
                    <li key={v.id}>
                      <span>{kind(v.kind)}</span>
                      <span>
                        {date(v.createdAt)}
                        <small>{stamp.format(new Date(v.createdAt))}</small>
                      </span>
                      <Difference value={v.quantity} />
                      <b>{count(v.balanceAfter)}</b>
                    </li>
                  ))}
                </ul>
              )}
              <div className="inv-actions inv-row">
                {invoice && (
                  <button
                    type="button"
                    className="ui-button"
                    onClick={() => setPreview(invoice.id)}
                  >
                    <ReceiptText size={16} />
                    عرض الفاتورة
                  </button>
                )}
                <button
                  type="button"
                  className="ui-button secondary"
                  onClick={() => {
                    setTerm('');
                    change({ ...blank, batchId: active.batchId });
                  }}
                >
                  <ListFilter size={16} />
                  كل حركات التشغيلة
                </button>
              </div>
              {invoice && preview === invoice.id && (
                <InvoicePreview
                  invoice={invoice}
                  onClose={() => setPreview('')}
                  pharmacyName={data.organization.name}
                  logo={data.pharmacyBranding?.logo || undefined}
                />
              )}
            </>
          ) : (
            <Empty>اختر حركة من السجل لعرض تفاصيلها.</Empty>
          )}
        </aside>
      </div>
    </div>
  );
}
