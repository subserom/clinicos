'use client';
import { useEffect, useState } from 'react';
import {
  invoiceNet,
  invoicePaid,
  proratedPharmacyReturn,
} from '../../../../../../packages/contracts/src/pharmacy-operations';
import { baghdadDay } from '../../../../../../packages/config/src/clinic-time';
import { money, date, Empty, number, PrintDocument, SearchBox, InvoicePreview } from '../shared';
import { FileText, Printer, RotateCcw, Files, Wallet, ReceiptText, Plus } from 'lucide-react';
import { MetricCards, RecordFilters } from './controls';
import { normalizeTerm } from './account-controls';
import { PharmacyPagination } from './pagination';
import type { OpsProps } from './context';
export default function Returns({
  a,
  kind,
  initialInvoice = '',
}: {
  a: OpsProps;
  kind: 'sale' | 'purchase';
  initialInvoice?: string;
}) {
  const [period] = useState(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
  );
  const [id, setId] = useState(initialInvoice),
    [invoiceSearch, setInvoiceSearch] = useState(''),
    [quantities, setQuantities] = useState<Record<string, number>>({}),
    [reason, setReason] = useState(''),
    [day, setDay] = useState(baghdadDay()),
    [method, setMethod] = useState('cash'),
    [disposition, setDisposition] = useState('restock'),
    [refunded, setRefunded] = useState(0),
    [historyId, selectReturn] = useState<string | null>(initialInvoice ? '' : null),
    [search, setSearch] = useState(''),
    [historyFrom, setHistoryFrom] = useState(period.get('from') || ''),
    [historyTo, setHistoryTo] = useState(period.get('to') || ''),
    [page, setPage] = useState(0),
    [preview, setPreview] = useState(false),
    [print, setPrint] = useState(false),
    invoice = a.data.invoices.find((i) => i.id === id),
    lines = a.ops.lines.filter((l) => l.invoiceId === id),
    total = lines.reduce((n, l) => n + proratedPharmacyReturn(l, quantities[l.id] || 0), 0),
    paid = invoice ? invoicePaid(invoice) : 0,
    min = Math.max(0, paid - ((invoice ? invoiceNet(invoice) : 0) - total)),
    max = Math.min(total, paid);
  useEffect(() => setRefunded(min), [min]);
  useEffect(() => {
    if (print) {
      window.print();
      setPrint(false);
    }
  }, [print]);
  const contacts = new Map(a.data.contacts.map((contact) => [contact.id, contact.name]));
  const references = new Map(a.data.invoices.map((i) => [i.id, i]));

  const purchase = kind === 'purchase';
  const supplier = (invoiceId: string) =>
    contacts.get(references.get(invoiceId)?.contactId || '') || '';
  const term = normalizeTerm(search);
  const rows = a.ops.returns.filter((row) => {
    const original = references.get(row.invoiceId);
    return (
      (row.kind || original?.kind) === kind &&
      (!historyFrom || row.day >= historyFrom) &&
      (!historyTo || row.day <= historyTo) &&
      (!term ||
        normalizeTerm(
          [
            'RTN-' + row.id,
            original?.reference,
            original?.supplierReference,
            supplier(row.invoiceId),
            row.reason,
          ].join(' '),
        ).includes(term))
    );
  });
  const value = rows.reduce((sum, r) => sum + r.total, 0);
  const refunds = rows.reduce((sum, r) => sum + r.refunded, 0);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(rows.length / 10) - 1));
  const currentRows = rows.slice(currentPage * 10, (currentPage + 1) * 10);
  const selectedReturn =
    historyId === ''
      ? undefined
      : (currentRows.find((row) => row.id === historyId) ?? currentRows[0]);
  const original = selectedReturn ? references.get(selectedReturn.invoiceId) : undefined;
  const returnDetails = selectedReturn && (
    <>
      <p>
        <bdi>RTN-{selectedReturn.id.slice(0, 8)}</bdi> · {date(selectedReturn.day)}
      </p>
      <p>
        الفاتورة الأصلية <bdi>{original?.reference || selectedReturn.invoiceId}</bdi>
      </p>
      {purchase && <p>المورد {supplier(selectedReturn.invoiceId)}</p>}
      <p>السبب {selectedReturn.reason}</p>
      {(selectedReturn.lines || []).map((line) => {
        const item = a.ops.lines.find((row) => row.id === line.lineId);
        const product = a.data.products.find((row) => row.id === item?.productId);
        return (
          <p key={line.lineId}>
            {product?.name || 'صنف الفاتورة'} · {number(line.quantity)} {item?.unitLabel}
          </p>
        );
      })}
      <div className="pharmacy-return-totals">
        <p>
          قيمة المرتجع <strong>{money(selectedReturn.total)}</strong>
        </p>
        <p>
          المسترد فعلياً <strong>{money(selectedReturn.refunded)}</strong>
        </p>
        {purchase && (
          <p>
            المخصوم من مستحقات المورد{' '}
            <strong>{money(selectedReturn.total - selectedReturn.refunded)}</strong>
          </p>
        )}
      </div>
    </>
  );
  return (
    <>
      {purchase && (
        <MetricCards
          items={[
            { label: 'قيمة المرتجعات', value: money(value), icon: RotateCcw, tone: 'teal' },
            { label: 'مرتجعات معتمدة', value: number(rows.length), icon: Files, tone: 'blue' },
            { label: 'المسترد من الموردين', value: money(refunds), icon: Wallet, tone: 'green' },
            {
              label: 'المخصوم من المستحقات',
              value: money(value - refunds),
              icon: ReceiptText,
              tone: 'orange',
            },
          ]}
        />
      )}
      <div className="pharmacy-split pharmacy-record-layout pharmacy-return-list">
        <section className="ui-card control-stack">
          <div className="special-toolbar">
            <h2>قائمة المرتجعات</h2>
            <button
              className="ui-button"
              type="button"
              onClick={() => {
                selectReturn('');
                setId('');
                setQuantities({});
                setPreview(false);
                setReason('');
                setInvoiceSearch('');
                setDay(baghdadDay());
                setDisposition('restock');
                setMethod('cash');
                setRefunded(0);
              }}
            >
              <Plus size={17} /> مرتجع جديد
            </button>
          </div>
          <div className="pharmacy-filter-bar">
            <SearchBox
              label={purchase ? 'رقم المرتجع أو الفاتورة أو اسم المورد' : 'رقم المرتجع أو الفاتورة'}
              value={search}
              onChange={(value) => {
                setSearch(value);
                setPage(0);
              }}
            />
            <RecordFilters
              value={{ from: historyFrom, to: historyTo }}
              onFilter={({ from, to }) => {
                setHistoryFrom(from);
                setHistoryTo(to);
                setPage(0);
              }}
            />
          </div>
          {rows.length ? (
            <div className="special-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>المرتجع</th>
                    <th>{purchase ? 'المورد والفاتورة' : 'الفاتورة'}</th>
                    {!purchase && <th>التاريخ</th>}
                    <th>القيمة</th>
                    {purchase ? (
                      <>
                        <th>المسترد</th>
                        <th>خفض الدَّين</th>
                      </>
                    ) : (
                      <th>الحالة</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {currentRows.map((row) => (
                    <tr key={row.id} aria-selected={selectedReturn?.id === row.id}>
                      <td>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => selectReturn(row.id)}
                        >
                          <bdi>RTN-{row.id.slice(0, 8)}</bdi>
                        </button>
                        {purchase && <small>{date(row.day)}</small>}
                      </td>
                      <td>
                        {purchase && <b>{supplier(row.invoiceId)}</b>}
                        <bdi>{references.get(row.invoiceId)?.reference}</bdi>
                      </td>
                      {!purchase && <td>{date(row.day)}</td>}
                      <td>{money(row.total)}</td>
                      {purchase ? (
                        <>
                          <td>{money(row.refunded)}</td>
                          <td>{money(row.total - row.refunded)}</td>
                        </>
                      ) : (
                        <td>
                          <span className="special-badge">معتمد</span>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>لا توجد مرتجعات مطابقة.</Empty>
          )}
          <PharmacyPagination
            page={currentPage}
            pageSize={10}
            total={rows.length}
            onChange={setPage}
          />
        </section>
        <section className="ui-card control-stack pharmacy-record-detail">
          {selectedReturn ? (
            <>
              <h2>تفاصيل المرتجع</h2>
              {returnDetails}
              <div className="actions">
                <button type="button" className="ui-button" onClick={() => setPrint(true)}>
                  <Printer size={17} /> طباعة المرتجع
                </button>
                {original && (
                  <button
                    type="button"
                    className="ui-button secondary"
                    onClick={() => setPreview(true)}
                  >
                    <FileText size={17} /> الفاتورة الأصلية
                  </button>
                )}
              </div>
              {preview && original && (
                <InvoicePreview
                  invoice={original}
                  pharmacyName={a.data.organization.name}
                  logo={a.data.pharmacyBranding?.logo}
                  onClose={() => setPreview(false)}
                />
              )}
              {print && (
                <PrintDocument>
                  <h1>تفاصيل المرتجع</h1>
                  {returnDetails}
                </PrintDocument>
              )}
            </>
          ) : (
            <>
              <h3>{kind === 'sale' ? 'مرتجع بيع ورد مبلغ' : 'مرتجع شراء واسترداد من المورد'}</h3>
              <p>
                يبقى أصل الفاتورة محفوظاً. الكميات بوحدة الفاتورة الأصلية، والتشغيلات تُسترجع من
                تخصيصها الموثق. الرد النقدي يرتبط بوردية المنفّذ المفتوحة في يومه؛ وإلا يبقى خارج
                الورديات.
              </p>
              <form
                className="ui-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const selected = lines
                    .filter((l) => (quantities[l.id] || 0) > 0)
                    .map((l) => ({ lineId: l.id, quantity: quantities[l.id] }));
                  if (
                    await a.run('returns', {
                      invoiceId: id,
                      reason,
                      day,
                      method,
                      refunded,
                      disposition,
                      lines: selected,
                    })
                  ) {
                    selectReturn('');
                    setQuantities({});
                    setReason('');
                    setId('');
                  }
                }}
              >
                <SearchBox
                  value={invoiceSearch}
                  onChange={setInvoiceSearch}
                  label="ابحث عن الفاتورة الأصلية برقمها أو باسم الطرف"
                />
                <label>
                  فاتورة المرتجع
                  <select
                    aria-label="فاتورة المرتجع"
                    value={id}
                    required
                    onChange={(e) => {
                      selectReturn('');
                      setId(e.target.value);
                      setQuantities({});
                    }}
                  >
                    <option value="">اختر فاتورة</option>
                    {a.data.invoices
                      .filter(
                        (i) =>
                          i.kind === kind &&
                          (i.id === id ||
                            [
                              i.reference,
                              i.supplierReference || '',
                              contacts.get(i.contactId || '') || '',
                            ].some((value) =>
                              value.toLowerCase().includes(invoiceSearch.trim().toLowerCase()),
                            )),
                      )
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.reference} — {money(invoiceNet(i))}
                        </option>
                      ))}
                  </select>
                </label>
                {invoice && !lines.length && (
                  <p role="status">
                    الفاتورة التاريخية محفوظة للعرض والطباعة، لكنها لا تحتوي تخصيص تشغيلات موثقاً.
                    لا ننسب مرتجعاً إلى مخزون بالتخمين.
                    {a.data.owner &&
                      ' يمكن للمالك مراجعة مطابقتها من التقارير إذا توفر المستند الأصلي.'}
                  </p>
                )}
                <div className="full">
                  {lines.map((l) => (
                    <label key={l.id}>
                      كمية المرتجع —{' '}
                      {a.data.products.find((p) => p.id === l.productId)?.name || l.id} (
                      {l.unitLabel}) · المتاح {l.quantity - l.returned}
                      <input
                        aria-label={'كمية مرتجع ' + l.id}
                        type="number"
                        min={0}
                        max={l.quantity - l.returned}
                        value={quantities[l.id] || 0}
                        onChange={(e) =>
                          setQuantities({ ...quantities, [l.id]: Number(e.target.value) })
                        }
                      />
                    </label>
                  ))}
                </div>
                {kind === 'sale' && (
                  <label>
                    مصير المرتجع
                    <select
                      aria-label="مصير المرتجع"
                      value={disposition}
                      onChange={(e) => setDisposition(e.target.value)}
                    >
                      <option value="restock">إعادة للتشغيلة الأصلية</option>
                      <option value="discard">تالف — لا يعاد للمخزون</option>
                    </select>
                  </label>
                )}
                <label>
                  تاريخ المرتجع
                  <input
                    aria-label="تاريخ المرتجع"
                    type="date"
                    min={invoice?.day}
                    max={baghdadDay()}
                    required
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                  />
                </label>
                <label>
                  طريقة رد المبلغ
                  <select
                    aria-label="طريقة رد المبلغ"
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                  >
                    <option value="cash">نقداً</option>
                    <option value="card">بطاقة</option>
                    <option value="transfer">تحويل</option>
                  </select>
                </label>
                <label>
                  المبلغ المسترد فعلياً
                  <input
                    aria-label="المبلغ المسترد فعلياً"
                    type="number"
                    min={min}
                    max={max}
                    required
                    value={refunded}
                    onChange={(e) => setRefunded(Number(e.target.value))}
                  />
                </label>
                <label>
                  سبب المرتجع
                  <input
                    dir="auto"
                    aria-label="سبب المرتجع"
                    value={reason}
                    required
                    minLength={3}
                    maxLength={500}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <div className="full pharmacy-record-balances">
                  <span>
                    قيمة المرتجع <strong>{money(total)}</strong>
                  </span>
                  <span>
                    المسترد نقدًا أو إلكترونيًا <strong>{money(refunded)}</strong>
                  </span>
                  <span>
                    يخفض من المستحق <strong>{money(total - refunded)}</strong>
                  </span>
                </div>
                {total > 0 && (
                  <small className="full">
                    الرد المسموح من {money(min)} إلى {money(max)}.
                  </small>
                )}
                <button
                  className="ui-button"
                  disabled={!id || !lines.some((l) => (quantities[l.id] || 0) > 0)}
                >
                  تسجيل المرتجع
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </>
  );
}
