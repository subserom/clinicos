'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  Boxes,
  CalendarClock,
  CalendarX2,
  Download,
  Layers,
  PackageMinus,
  PackageOpen,
  Pencil,
  Pill,
  Printer,
  X,
} from 'lucide-react';
import type { SpecialistProduct } from '../../../../../../packages/contracts/src/specialist';
import { baghdadDay, addDays } from '../../../../../../packages/config/src/clinic-time';
import { date, downloadCsv, Empty, number, PrintDocument, SearchBox, money } from '../shared';
import { FilterMenu, MetricCards } from './controls';
import { PharmacyPagination } from './pagination';

export function StockTableTools({
  title,
  filename,
  columns,
  rows,
  labeled = false,
}: {
  labeled?: boolean;
  title: string;
  filename: string;
  columns: string[];
  rows: (string | number)[][];
}) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (printing) {
      const request = requestAnimationFrame(() => {
        window.print();
        setPrinting(false);
      });
      return () => cancelAnimationFrame(request);
    }
  }, [printing]);
  return (
    <div className="actions compact inv-export">
      <button
        type="button"
        className="ui-button secondary"
        aria-label="تصدير"
        title={labeled ? 'تصدير الصفحة الحالية CSV' : 'تصدير CSV'}
        disabled={!rows.length}
        onClick={() => downloadCsv(filename + '-' + baghdadDay() + '.csv', [columns, ...rows])}
      >
        <Download size={16} /> {labeled && 'تصدير'}
      </button>
      <button
        type="button"
        className="ui-button secondary"
        disabled={!rows.length}
        aria-label="طباعة"
        title={labeled ? 'طباعة الصفحة الحالية' : 'طباعة'}
        onClick={() => setPrinting(true)}
      >
        <Printer size={16} /> {labeled && 'طباعة'}
      </button>
      {printing && (
        <PrintDocument>
          <h1>{title}</h1>
          <table className="ui-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, i) => (
                    <td key={i}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </PrintDocument>
      )}
    </div>
  );
}
export function PharmacyPurchaseList({
  rows,
}: {
  rows: {
    id: string;
    name: string;
    barcode: string;
    unit: string;
    available: number;
    threshold: number;
  }[];
}) {
  const [page, setPage] = useState(0);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const columns = ['الصنف', 'الباركود', 'الوحدة', 'المتاح', 'حد التنبيه', 'كمية الشراء'];
  const quantity = (row: (typeof rows)[number]) =>
    quantities[row.id] ?? Math.max(1, row.threshold - row.available + 1);
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / 10) - 1));

  return (
    <section className="ui-card control-stack">
      <h2>قائمة شراء النواقص</h2>
      {!rows.length ? (
        <Empty>لا توجد أصناف دون حد التنبيه.</Empty>
      ) : (
        <>
          <p>راجع الكميات المقترحة. اكتب صفرًا لاستبعاد صنف من القائمة.</p>
          <div className="special-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  {columns.map((column) => (
                    <th key={column}>{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(current * 10, current * 10 + 10).map((row) => (
                  <tr key={row.id}>
                    <td>{row.name}</td>
                    <td>
                      <bdi>{row.barcode}</bdi>
                    </td>
                    <td>{row.unit}</td>
                    <td>{number(row.available)}</td>
                    <td>{number(row.threshold)}</td>
                    <td>
                      <input
                        aria-label={'كمية الشراء — ' + row.name}
                        type="number"
                        min={0}
                        step={1}
                        value={quantity(row)}
                        onChange={(event) => {
                          const value = Number(event.target.value);
                          if (Number.isSafeInteger(value) && value >= 0) {
                            setQuantities((old) => ({ ...old, [row.id]: value }));
                          }
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PharmacyPagination page={current} pageSize={10} total={rows.length} onChange={setPage} />
          <StockTableTools
            title="قائمة شراء النواقص"
            filename="pharmacy-purchase-list"
            columns={columns}
            rows={rows
              .filter((row) => quantity(row) > 0)
              .map((row) => [
                row.name,
                row.barcode,
                row.unit,
                row.available,
                row.threshold,
                quantity(row),
              ])}
          />
        </>
      )}
    </section>
  );
}

const stockViews = {
  all: 'جميع الأصناف',
  low: 'مخزون منخفض',
  batches: 'كل التشغيلات',
  valid: 'تشغيلات صالحة بعد ٩٠ يوماً',
  expiry: 'تشغيلات قريبة الانتهاء',
  expired: 'تشغيلات منتهية',
};
type StockView = keyof typeof stockViews;
type Lot = SpecialistProduct['batches'][number];
const lotLabels = { valid: 'صالحة', expiry: 'قريبة الانتهاء', expired: 'منتهية' };
function expiration(lot: Lot, today: string, near: string): keyof typeof lotLabels {
  return lot.expiresOn < today ? 'expired' : lot.expiresOn <= near ? 'expiry' : 'valid';
}
function ItemName({ product }: { product: SpecialistProduct }) {
  return (
    <>
      <strong>{product.name}</strong>
      {product.active === false && <span className="special-badge warn">مؤرشف</span>}
      <small>{[product.scientificName, product.strength].filter(Boolean).join(' ')}</small>
    </>
  );
}
type InventoryProps = {
  products: SpecialistProduct[];
  initialFilter: StockView;
  stock: (p: SpecialistProduct) => number;
  canManage: boolean;
  onMovement: (productId: string, batchId?: string) => void;
  editor: (id: string, select: (id: string) => void) => ReactNode;
};
export function InventoryProducts({
  products,
  initialFilter,
  stock,
  canManage,
  onMovement,
  editor,
}: InventoryProps) {
  const [view, setView] = useState(initialFilter);
  const [draft, setDraft] = useState({ view: initialFilter, size: 10 });
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setSize] = useState(10);
  const [selected, select] = useState('');
  const [batchId, selectBatch] = useState('');
  const [editing, setEditing] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const today = baghdadDay(),
    near = addDays(today, 90);
  const catalog = useMemo(() => {
    const lots = products
      .flatMap((product) =>
        product.batches.map((lot) => ({ lot, product, state: expiration(lot, today, near) })),
      )
      .sort((a, b) => a.lot.expiresOn.localeCompare(b.lot.expiresOn));
    const low = products.filter((p) => p.active !== false && stock(p) <= p.lowThreshold);
    const search = new Map(
      products.map((p) => [
        p.id,
        [p.name, p.scientificName, p.strength, p.barcode].join(' ').toLowerCase(),
      ]),
    );
    return {
      lots,
      low,
      search,
      soon: lots.filter((r) => r.lot.quantity > 0 && r.state === 'expiry').length,
      expired: lots.filter((r) => r.lot.quantity > 0 && r.state === 'expired').length,
    };
  }, [products, stock, today, near]);
  const query = term.trim().toLowerCase();
  const showLots = view !== 'all' && view !== 'low';
  const matching = useMemo(() => {
    const matches = (p: SpecialistProduct) => !query || catalog.search.get(p.id)?.includes(query);
    const list = showLots
      ? []
      : (view === 'low' ? catalog.low : products).filter(
          (p) => matches(p) || p.batches.some((b) => b.batch.toLowerCase().includes(query)),
        );
    const lots = !showLots
      ? []
      : catalog.lots.filter(
          ({ lot, state, product }) =>
            (view === 'batches' || (state === view && lot.quantity > 0)) &&
            (matches(product) || lot.batch.toLowerCase().includes(query)),
        );
    return { list, lots };
  }, [query, view, catalog, products, showLots]);
  const { list, lots } = matching;
  const total = showLots ? lots.length : list.length;
  const current = Math.min(page, Math.max(0, Math.ceil(total / pageSize) - 1)),
    start = current * pageSize;
  const shown = list.slice(start, start + pageSize);
  const picked = lots.slice(start, start + pageSize).find((item) => item.lot.id === batchId);
  const product = showLots ? picked?.product : (shown.find((p) => p.id === selected) ?? shown[0]);
  const selectedLots =
    product?.batches.slice().sort((a, b) => a.expiresOn.localeCompare(b.expiresOn)) ?? [];
  const change = (next: StockView) => {
    setView(next);
    setPage(0);
    select('');
    selectBatch('');
    setEditing(false);
  };
  function edit(units = false) {
    setEditing(true);
    requestAnimationFrame(() => {
      const target = editorRef.current;
      if (!target) return;
      target.scrollIntoView({ block: 'nearest' });
      if (units) target.querySelector<HTMLElement>('[aria-label="اسم وحدة إضافية 1"]')?.focus();
    });
  }
  const badge = (lot: Lot) => {
    const state = expiration(lot, today, near);
    return (
      <span
        className={
          'special-badge ' + (state === 'valid' ? '' : state === 'expired' ? 'inv-red' : 'warn')
        }
      >
        {lotLabels[state]}
      </span>
    );
  };
  const navigation = (id: string) => {
    const target = list.findIndex((p) => p.id === id);
    if (target >= 0) {
      select(id);
      setPage(Math.floor(target / pageSize));
      return;
    }
    const index = products.findIndex((p) => p.id === id);
    if (index >= 0) {
      setTerm('');
      setView('all');
      select(id);
      setPage(Math.floor(index / pageSize));
    }
  };
  return (
    <div className="inv-area">
      <MetricCards
        items={[
          {
            label: 'إجمالي الأصناف',
            value: number(products.length),
            icon: Boxes,
            tone: 'teal',
            active: view === 'all',
            onClick: () => {
              setTerm('');
              change('all');
            },
          },
          {
            label: stockViews.low,
            value: number(catalog.low.length),
            icon: PackageMinus,
            tone: 'red',
            active: view === 'low',
            onClick: () => {
              setTerm('');
              change('low');
            },
          },
          {
            label: stockViews.expiry,
            value: number(catalog.soon),
            icon: CalendarClock,
            tone: 'gold',
            active: view === 'expiry',
            onClick: () => {
              setTerm('');
              change('expiry');
            },
          },
          {
            label: stockViews.expired,
            value: number(catalog.expired),
            icon: CalendarX2,
            tone: 'red',
            active: view === 'expired',
            onClick: () => {
              setTerm('');
              change('expired');
            },
          },
        ]}
      />
      <div className={product ? 'pharmacy-split inv-split' : ''}>
        <section className="ui-card inv-panel">
          {showLots && (
            <div className="inv-row">
              <h2>{view === 'expiry' ? 'التشغيلات التي تنتهي خلال ٩٠ يوماً' : stockViews[view]}</h2>
              <button
                className="ui-button secondary"
                onClick={() => {
                  setTerm('');
                  change('all');
                }}
              >
                <X size={15} />
                عرض كل الأصناف
              </button>
            </div>
          )}
          <div className="inv-row inv-toolbar">
            <SearchBox
              label="ابحث بالاسم أو الباركود أو رقم التشغيلة"
              value={term}
              onChange={(val) => {
                setTerm(val);
                change(view);
              }}
            />
            <FilterMenu
              active={view !== 'all' || pageSize !== 10}
              onOpen={() => setDraft({ view, size: pageSize })}
              onApply={() => {
                change(draft.view);
                setSize(draft.size);
              }}
              onReset={() => {
                change('all');
                setSize(10);
              }}
            >
              <label className="field">
                حالة المخزون
                <select
                  value={draft.view}
                  onChange={(e) => setDraft({ ...draft, view: e.target.value as StockView })}
                >
                  {Object.entries(stockViews).map(([key, label]) => (
                    <option value={key} key={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                عدد النتائج
                <select
                  value={draft.size}
                  onChange={(e) => setDraft({ ...draft, size: Number(e.target.value) })}
                >
                  {[10, 25, 50].map((n) => (
                    <option key={n} value={n}>
                      {number(n)}
                    </option>
                  ))}
                </select>
              </label>
            </FilterMenu>
            {showLots ? (
              <StockTableTools
                title="التشغيلات والصلاحيات"
                filename="pharmacy-batches"
                columns={['الصنف', 'التشغيلة', 'الكمية', 'الوحدة', 'الصلاحية', 'الحالة']}
                rows={lots.map(({ lot, product: p, state }) => [
                  p.name,
                  lot.batch,
                  lot.quantity,
                  p.unit,
                  lot.expiresOn,
                  lotLabels[state],
                ])}
              />
            ) : (
              <StockTableTools
                title="الأدوية والأصناف"
                filename="pharmacy-products"
                columns={[
                  'الصنف',
                  'الاسم العلمي',
                  'التركيز',
                  'الباركود',
                  'الرصيد المتاح',
                  'الوحدة',
                  'السعر',
                ]}
                rows={list.map((p) => [
                  p.name,
                  p.scientificName,
                  p.strength,
                  p.barcode,
                  stock(p),
                  p.unit,
                  p.price,
                ])}
              />
            )}
          </div>
          {!total ? (
            <Empty>لا توجد نتائج مطابقة.</Empty>
          ) : (
            <div className="special-table-wrap">
              {showLots ? (
                <table className="ui-table">
                  <thead>
                    <tr>
                      <th>الصنف</th>
                      <th>التشغيلة</th>
                      <th>الكمية</th>
                      <th>تاريخ الانتهاء</th>
                      <th>الحالة</th>
                      <th>الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lots.slice(start, start + pageSize).map(({ lot, product: p }) => {
                      const choose = () => {
                        selectBatch(lot.id);
                        setEditing(false);
                      };
                      return (
                        <tr key={lot.id} aria-selected={picked?.lot.id === lot.id} onClick={choose}>
                          <td>
                            <button className="text-button" onClick={choose} aria-label={p.name}>
                              <ItemName product={p} />
                            </button>
                          </td>
                          <td>
                            <bdi>{lot.batch}</bdi>
                          </td>
                          <td>
                            {number(lot.quantity)} {p.unit}
                          </td>
                          <td>
                            <bdi>{lot.expiresOn}</bdi>
                          </td>
                          <td>{badge(lot)}</td>
                          <td>
                            <div className="actions compact">
                              <button className="text-button" onClick={choose}>
                                تفاصيل التشغيلة
                              </button>
                              {canManage && (
                                <button
                                  className="text-button"
                                  onClick={() => onMovement(p.id, lot.id)}
                                >
                                  حركتها
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="ui-table">
                  <thead>
                    <tr>
                      <th>الصنف</th>
                      <th>المتاح للبيع</th>
                      <th>سعر البيع</th>
                      <th>التشغيلات</th>
                      <th>أقرب انتهاء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((p) => {
                      const available = stock(p);
                      const next = p.batches
                        .filter((b) => b.quantity > 0 && b.expiresOn >= today)
                        .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))[0];
                      const choose = () => {
                        select(p.id);
                        selectBatch('');
                        setEditing(false);
                      };
                      return (
                        <tr key={p.id} aria-selected={p.id === product?.id} onClick={choose}>
                          <td>
                            <button className="text-button" onClick={choose} aria-label={p.name}>
                              <ItemName product={p} />
                            </button>
                          </td>
                          <td className={available <= p.lowThreshold ? 'inv-warn' : ''}>
                            {number(available)} {p.unit}
                          </td>
                          <td>{money(p.price)}</td>
                          <td>{number(p.batches.length)}</td>
                          <td>
                            {next ? (
                              <bdi className={next.expiresOn <= near ? 'special-badge warn' : ''}>
                                {next.expiresOn}
                              </bdi>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
          <PharmacyPagination
            page={current}
            pageSize={pageSize}
            total={total}
            onChange={(v) => {
              setPage(v);
              selectBatch('');
              setEditing(false);
            }}
          />
        </section>
        {product && (
          <aside className="ui-card inv-panel">
            <div className="inv-row">
              <Pill className="inv-cube" size={38} />
              <div className="inv-grow">
                <ItemName product={product} />
                <small>
                  <bdi>{product.barcode}</bdi>
                </small>
              </div>
              {canManage && (
                <button
                  className="ui-button secondary"
                  onClick={() => (editing ? setEditing(false) : edit())}
                >
                  {editing ? (
                    <>
                      <X size={15} />
                      إغلاق التعديل
                    </>
                  ) : (
                    <>
                      <Pencil size={15} />
                      تعديل الصنف
                    </>
                  )}
                </button>
              )}
              {showLots && (
                <button
                  className="icon-button"
                  aria-label="إغلاق تفاصيل التشغيلة"
                  onClick={() => selectBatch('')}
                >
                  <X size={16} />
                </button>
              )}
            </div>
            <div className="pharmacy-record-balances">
              <span>
                المتاح للبيع
                <strong>
                  {number(stock(product))} {product.unit}
                </strong>
              </span>
              <span>
                سعر البيع<strong>{money(product.price)}</strong>
              </span>
              <span>
                التشغيلات<strong>{number(selectedLots.length)}</strong>
              </span>
            </div>
            <h3>
              <Layers size={17} /> التشغيلات والصلاحية
            </h3>
            {!selectedLots.length ? (
              <Empty>لم يُسجّل وارد بعد</Empty>
            ) : (
              <div className="special-table-wrap inv-lots">
                <table className="ui-table">
                  <thead>
                    <tr>
                      <th>التشغيلة</th>
                      <th>الكمية</th>
                      <th>الانتهاء</th>
                      <th>الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedLots.map((lot) => (
                      <tr
                        key={lot.id}
                        aria-selected={
                          lot.id === batchId ||
                          Boolean(query && lot.batch.toLowerCase().includes(query))
                        }
                      >
                        <td>
                          {canManage ? (
                            <button
                              className="text-button"
                              title="حركة هذه التشغيلة"
                              onClick={() => onMovement(product.id, lot.id)}
                            >
                              <bdi>{lot.batch}</bdi>
                            </button>
                          ) : (
                            <bdi>{lot.batch}</bdi>
                          )}
                        </td>
                        <td>
                          {number(lot.quantity)} {product.unit}
                        </td>
                        <td>
                          <bdi>{lot.expiresOn}</bdi>
                        </td>
                        <td>{badge(lot)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {canManage && (
              <div className="inv-row inv-actions">
                <button className="ui-button secondary" onClick={() => edit(true)}>
                  <PackageOpen size={16} />
                  إدارة الوحدات
                </button>
                <button className="ui-button secondary" onClick={() => onMovement(product.id)}>
                  <ArrowLeftRight size={16} />
                  حركة الصنف
                </button>
              </div>
            )}
            {editing && canManage && <div ref={editorRef}>{editor(product.id, navigation)}</div>}
          </aside>
        )}
      </div>
    </div>
  );
}
