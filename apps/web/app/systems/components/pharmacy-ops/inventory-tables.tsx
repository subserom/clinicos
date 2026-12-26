'use client';

import { useEffect, useState } from 'react';
import { Download, Layers, Printer, Search } from 'lucide-react';
import type { SpecialistProduct } from '../../../../../../packages/contracts/src/specialist';
import { baghdadDay, addDays } from '../../../../../../packages/config/src/clinic-time';
import { api, date, downloadCsv, Empty, number, PrintDocument, SearchBox, Stats } from '../shared';
import { PharmacyPagination } from './pagination';

export function StockTableTools({
  title,
  filename,
  columns,
  rows,
}: {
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
    <div className="actions compact">
      <button
        type="button"
        className="ui-button secondary"
        disabled={!rows.length}
        onClick={() => downloadCsv(filename + '-' + baghdadDay() + '.csv', [columns, ...rows])}
      >
        <Download size={16} /> تصدير
      </button>
      <button
        type="button"
        className="ui-button secondary"
        disabled={!rows.length}
        onClick={() => setPrinting(true)}
      >
        <Printer size={16} /> طباعة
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

export function PharmacyBatches({
  products,
  onMovement,
  initialFilter,
}: {
  products: SpecialistProduct[];
  onMovement?: (batchId: string) => void;
  initialFilter: 'all' | 'soon' | 'expired';
}) {
  const [term, setTerm] = useState('');
  const [filter, setFilter] = useState<'all' | 'soon' | 'expired' | 'valid'>(initialFilter);
  const [selected, select] = useState('');
  const [page, setPage] = useState(0);
  const today = baghdadDay();
  const soon = addDays(today, 90);
  const batches = products.flatMap((product) =>
    product.batches.map((batch) => ({ ...batch, product })),
  );
  const status = (day: string) => (day < today ? 'expired' : day <= soon ? 'soon' : 'valid');
  const labels = {
    valid: 'صالحة',
    soon: 'قريبة من الانتهاء',
    expired: 'منتهية الصلاحية',
    all: 'الكل',
  };
  const matching = batches
    .filter(
      (batch) =>
        (filter === 'all' || status(batch.expiresOn) === filter) &&
        [batch.product.name, batch.product.scientificName, batch.product.barcode, batch.batch]
          .join(' ')
          .toLowerCase()
          .includes(term.trim().toLowerCase()),
    )
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
  const current = Math.min(page, Math.max(0, Math.ceil(matching.length / 10) - 1));
  const detail = batches.find((batch) => batch.id === selected);
  return (
    <>
      <Stats
        items={[
          { label: 'إجمالي التشغيلات', value: batches.length },
          {
            label: 'صالحة',
            value: batches.filter((batch) => status(batch.expiresOn) === 'valid').length,
          },
          {
            label: 'قريبة من الانتهاء خلال ٩٠ يومًا',
            value: batches.filter(
              (batch) => status(batch.expiresOn) === 'soon' && batch.quantity > 0,
            ).length,
          },
          {
            label: 'منتهية الصلاحية',
            value: batches.filter(
              (batch) => status(batch.expiresOn) === 'expired' && batch.quantity > 0,
            ).length,
          },
        ]}
      />
      <div className="pharmacy-split">
        <section className="ui-card control-stack">
          <div className="special-toolbar">
            <SearchBox
              label="ابحث بالدواء أو رقم التشغيلة"
              value={term}
              onChange={(value) => {
                setTerm(value);
                setPage(0);
              }}
            />
            <label className="field">
              حالة الصلاحية
              <select
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value as typeof filter);
                  setPage(0);
                }}
              >
                {Object.entries(labels).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <StockTableTools
            title="التشغيلات والصلاحيات"
            filename="pharmacy-batches"
            columns={['الصنف', 'التشغيلة', 'الكمية', 'الوحدة', 'الصلاحية', 'الحالة']}
            rows={matching.map((batch) => [
              batch.product.name,
              batch.batch,
              batch.quantity,
              batch.product.unit,
              batch.expiresOn,
              labels[status(batch.expiresOn)],
            ])}
          />
          {matching.length ? (
            <div className="special-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>الصنف</th>
                    <th>التشغيلة</th>
                    <th>الكمية</th>
                    <th>تنتهي في</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {matching.slice(current * 10, (current + 1) * 10).map((batch) => (
                    <tr key={batch.id} aria-selected={selected === batch.id}>
                      <td>
                        <button
                          className="text-button"
                          type="button"
                          onClick={() => select(batch.id)}
                        >
                          {batch.product.name}
                        </button>
                        <small>{batch.product.strength}</small>
                      </td>
                      <td>
                        <bdi>{batch.batch}</bdi>
                      </td>
                      <td>{number(batch.quantity)}</td>
                      <td>{date(batch.expiresOn)}</td>
                      <td>
                        <span
                          className={
                            'special-badge ' + (status(batch.expiresOn) === 'valid' ? '' : 'warn')
                          }
                        >
                          {labels[status(batch.expiresOn)]}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>لا توجد تشغيلات مطابقة.</Empty>
          )}
          <PharmacyPagination
            page={current}
            pageSize={10}
            total={matching.length}
            onChange={setPage}
          />
        </section>
        <section className="ui-card control-stack">
          <h2>
            <Layers size={19} /> تفاصيل التشغيلة
          </h2>
          {detail ? (
            <>
              <p>
                {detail.product.name} · <bdi>{detail.batch}</bdi>
              </p>
              <p>
                {number(detail.quantity)} {detail.product.unit} · {date(detail.expiresOn)}
              </p>
              <p>{labels[status(detail.expiresOn)]}</p>
              {onMovement && (
                <button
                  type="button"
                  className="ui-button secondary"
                  onClick={() => onMovement(detail.id)}
                >
                  حركة هذه التشغيلة
                </button>
              )}
            </>
          ) : (
            <Empty>اختر تشغيلة لعرض تفاصيلها.</Empty>
          )}
        </section>
      </div>
    </>
  );
}

type Movement = {
  id: string;
  kind: string;
  createdAt: string;
  productId: string;
  batchId: string;
  quantity: number;
  balanceAfter: number;
  sourceId: string | null;
  reference?: string;
  employee?: string;
  reason: string;
};
const movementKinds = {
  purchase: 'شراء',
  sale: 'بيع',
  sale_return: 'مرتجع بيع',
  purchase_return: 'مرتجع شراء',
  count: 'تسوية جرد',
  opening: 'رصيد افتتاحي',
};
export function PharmacyMovements({
  base,
  products,
  initialBatch,
  revision,
}: {
  base: string;
  products: SpecialistProduct[];
  initialBatch: string;
  revision: unknown;
}) {
  const [page, setPage] = useState(0);
  const [selectedId, selectMovement] = useState('');
  const [filters, setFilters] = useState({
    batchId: initialBatch,
    kind: '',
    from: '',
    to: '',
    employee: '',
    reference: '',
  });
  const [search, setSearch] = useState({ employee: '', reference: '' });
  const [result, setResult] = useState<{
    rows: Movement[];
    total: number;
    kinds: { kind: string; count: number }[];
  }>();
  const [error, setError] = useState('');
  const batches = products.flatMap((product) =>
    product.batches.map((batch) => ({ ...batch, name: product.name })),
  );
  const query = new URLSearchParams({
    page: String(page + 1),
    ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
  });
  const url = base + '/operations/movements?' + query;
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    void api(url, undefined, 'GET', controller.signal)
      .then(setResult)
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [url, revision]);
  const selected = result?.rows.find((row) => row.id === selectedId);
  const batch = batches.find((row) => row.id === selected?.batchId);
  const set = (key: keyof typeof filters, value: string) => {
    setFilters({ ...filters, [key]: value });
    setPage(0);
  };
  return (
    <>
      {result && (
        <div className="pharmacy-movement-stats">
          <Stats
            items={Object.entries(movementKinds).map(([kind, label]) => ({
              label,
              value: result.kinds.find((v) => v.kind === kind)?.count || 0,
            }))}
          />
        </div>
      )}
      <div className="pharmacy-split pharmacy-record-layout">
        <section className="ui-card control-stack">
          <h2>
            <Search size={18} /> سجل حركة المخزون
          </h2>
          <div className="special-toolbar">
            <label className="field">
              نوع الحركة
              <select value={filters.kind} onChange={(e) => set('kind', e.target.value)}>
                <option value="">كل الحركات</option>
                {Object.entries(movementKinds).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              التشغيلة
              <select value={filters.batchId} onChange={(e) => set('batchId', e.target.value)}>
                <option value="">كل التشغيلات</option>
                {batches.map((batch) => (
                  <option key={batch.id} value={batch.id}>
                    {batch.name} — {batch.batch}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              من تاريخ
              <input
                type="date"
                value={filters.from}
                onChange={(e) => set('from', e.target.value)}
              />
            </label>
            <label className="field">
              إلى تاريخ
              <input type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} />
            </label>
          </div>
          <form
            className="special-toolbar"
            onSubmit={(event) => {
              event.preventDefault();
              setFilters((old) => ({
                ...old,
                employee: search.employee.trim(),
                reference: search.reference.trim(),
              }));
              setPage(0);
            }}
          >
            <label className="field">
              الموظف
              <input
                value={search.employee}
                maxLength={100}
                onChange={(e) => setSearch((old) => ({ ...old, employee: e.target.value }))}
              />
            </label>
            <label className="field">
              مرجع الحركة
              <input
                value={search.reference}
                maxLength={100}
                placeholder="رقم الفاتورة أو معرّف المصدر"
                onChange={(e) => setSearch((old) => ({ ...old, reference: e.target.value }))}
              />
            </label>
            <button type="submit" className="ui-button secondary">
              تطبيق البحث
            </button>
          </form>
          {error ? (
            <p role="alert" className="ui-error">
              {error}
            </p>
          ) : !result ? (
            <p role="status">جارٍ تحميل الحركة…</p>
          ) : result.rows.length ? (
            <div className="special-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>الدواء / التشغيلة</th>
                    <th>الحركة</th>
                    <th>قبل</th>
                    <th>الفرق</th>
                    <th>بعد</th>
                    <th>الموظف</th>
                    <th>السبب / المرجع</th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row) => {
                    const batch = batches.find((b) => b.id === row.batchId);
                    return (
                      <tr key={row.id} aria-selected={row.id === selectedId}>
                        <td>
                          {new Date(row.createdAt).toLocaleString('ar-IQ', {
                            timeZone: 'Asia/Baghdad',
                          })}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => selectMovement(row.id)}
                          >
                            {batch?.name || 'عرض تفاصيل الحركة'}
                          </button>
                          <small>
                            <bdi>{batch?.batch}</bdi>
                          </small>
                        </td>
                        <td>{movementKinds[row.kind as keyof typeof movementKinds] || row.kind}</td>
                        <td>{number(row.balanceAfter - row.quantity)}</td>
                        <td>{number(row.quantity)}</td>
                        <td>{number(row.balanceAfter)}</td>
                        <td>{row.employee || '—'}</td>
                        <td>
                          {row.reason}
                          <small>
                            <bdi>{row.reference || row.sourceId}</bdi>
                          </small>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>لا توجد حركات موثقة ضمن الفلاتر.</Empty>
          )}
          {result && (
            <PharmacyPagination page={page} pageSize={10} total={result.total} onChange={setPage} />
          )}
        </section>
        <aside className="ui-card control-stack pharmacy-record-detail">
          <h2>تفاصيل حركة المخزون</h2>
          {selected ? (
            <>
              <p>
                <b>{batch?.name || 'حركة مخزون'}</b>
                {batch && (
                  <>
                    {' '}
                    · <bdi>{batch.batch}</bdi>
                  </>
                )}
              </p>
              <p>
                {movementKinds[selected.kind as keyof typeof movementKinds] || selected.kind} ·{' '}
                {date(selected.createdAt)}
              </p>
              <div className="pharmacy-record-balances">
                <span>
                  الرصيد قبل <strong>{number(selected.balanceAfter - selected.quantity)}</strong>
                </span>
                <span>
                  التغير <strong>{number(selected.quantity)}</strong>
                </span>
                <span>
                  الرصيد بعد <strong>{number(selected.balanceAfter)}</strong>
                </span>
              </div>
              <p>الموظف {selected.employee || '—'}</p>
              <p>{selected.reason}</p>
              {(selected.reference || selected.sourceId) && (
                <p>
                  المرجع <bdi>{selected.reference || selected.sourceId}</bdi>
                </p>
              )}
            </>
          ) : (
            <Empty>اختر حركة من السجل لعرض تفاصيلها.</Empty>
          )}
        </aside>
      </div>
    </>
  );
}
