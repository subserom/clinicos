'use client';
import { useEffect, useState } from 'react';
import { invoiceNet, invoicePaid } from '../../../../../../packages/contracts/src/pharmacy-operations';
import { baghdadDay } from '../../../../../../packages/config/src/clinic-time';
import {
  Ban,
  CalendarDays,
  CheckCircle2,
  Layers3,
  Minus,
  PackageCheck,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  XCircle,
} from 'lucide-react';
import { money, date, number, Empty } from '../shared';
import type { OpsProps } from './context';

const returnReasons = {
  customer_request: 'طلب العميل',
  wrong_item: 'صنف غير مطلوب',
  damaged: 'عبوة متضررة',
  other: 'سبب آخر',
} as const;

export default function Returns({
  a,
  kind,
  initialInvoiceId,
}: {
  a: OpsProps;
  kind: 'sale' | 'purchase';
  initialInvoiceId?: string | null;
}) {
  const invoices = a.data.invoices.filter((invoice) => invoice.kind === kind);
  const [id, setId] = useState(''),
    [quantities, setQuantities] = useState<Record<string, number>>({}),
    [reasonCode, setReasonCode] = useState<keyof typeof returnReasons>('customer_request'),
    [notes, setNotes] = useState(''),
    [day, setDay] = useState(baghdadDay()),
    [method, setMethod] = useState('cash'),
    [disposition, setDisposition] = useState<'restock' | 'discard'>('restock'),
    [refunded, setRefunded] = useState(0),
    invoice = invoices.find((item) => item.id === id),
    lines = a.ops.lines.filter((line) => line.invoiceId === id),
    total = lines.reduce((sum, line) => sum + (quantities[line.id] || 0) * line.unitPrice, 0),
    paid = invoice ? invoicePaid(invoice) : 0,
    min = Math.max(0, paid - ((invoice ? invoiceNet(invoice) : 0) - total)),
    max = Math.min(total, paid),
    returns = a.ops.returns.filter((item) =>
      a.data.invoices.some((invoice) => invoice.id === item.invoiceId && invoice.kind === kind),
    ),
    todayReturns = returns.filter((item) => item.day === baghdadDay());

  useEffect(() => setRefunded(min), [min]);
  useEffect(() => {
    if (
      !initialInvoiceId ||
      !a.data.invoices.some((item) => item.id === initialInvoiceId && item.kind === kind)
    ) return;
    setId(initialInvoiceId);
    setQuantities({});
  }, [initialInvoiceId, a.data.invoices, kind]);

  const reset = () => {
    setId('');
    setQuantities({});
    setReasonCode('customer_request');
    setNotes('');
    setDay(baghdadDay());
    setMethod('cash');
    setDisposition('restock');
    setRefunded(0);
  };
  const changeQuantity = (lineId: string, next: number, available: number) =>
    setQuantities((current) => ({
      ...current,
      [lineId]: Math.max(0, Math.min(available, next)),
    }));

  return (
    <section className="pharmacy-returns-workspace">
      <div className="special-stats pharmacy-return-stats">
        <section className="ui-card">
          <CalendarDays size={22} />
          <span>مرتجعات اليوم</span>
          <strong>{money(todayReturns.reduce((sum, item) => sum + item.total, 0))}</strong>
        </section>
        <section className="ui-card">
          <Layers3 size={22} />
          <span>عدد المرتجعات اليوم</span>
          <strong>{number(todayReturns.length)}</strong>
        </section>
        <section className="ui-card">
          <PackageCheck size={22} />
          <span>إجمالي المرتجعات</span>
          <strong>{money(returns.reduce((sum, item) => sum + item.total, 0))}</strong>
        </section>
        <section className="ui-card">
          <Ban size={22} />
          <span>إجمالي المبالغ المستردة</span>
          <strong>{money(returns.reduce((sum, item) => sum + item.refunded, 0))}</strong>
        </section>
      </div>

      <section className="ui-card pharmacy-return-search">
        <h2>
          <RotateCcw size={22} />
          {kind === 'sale' ? 'إنشاء مرتجع بيع' : 'إنشاء مرتجع شراء'}
        </h2>
        <div>
          <Search size={20} aria-hidden="true" />
          <select
            aria-label="فاتورة المرتجع"
            value={id}
            required
            onChange={(event) => {
              setId(event.target.value);
              setQuantities({});
            }}
          >
            <option value="">ابحث برقم الفاتورة أو اخترها</option>
            {invoices.map((item) => (
              <option key={item.id} value={item.id}>
                {item.reference} — {money(invoiceNet(item))}
              </option>
            ))}
          </select>
        </div>
      </section>

      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const selected = lines
            .filter((line) => (quantities[line.id] || 0) > 0)
            .map((line) => ({ lineId: line.id, quantity: quantities[line.id] }));
          const reason = returnReasons[reasonCode] + (notes.trim() ? ' — ' + notes.trim() : '');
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
            reset();
          }
        }}
      >
        <div className="pharmacy-return-layout">
          <section className="ui-card pharmacy-return-products">
            <div className="pharmacy-card-heading">
              <h2>
                <ReceiptText size={22} />
                أصناف الفاتورة {invoice?.reference || '—'}
              </h2>
              {invoice && <span className="special-badge">{date(invoice.day)}</span>}
            </div>
            {invoice && !lines.length && (
              <p className="special-notice" role="status">
                الفاتورة محفوظة للعرض والطباعة، لكنها لا تحتوي تخصيص تشغيلات موثقاً؛ لذلك لا يمكن
                إعادة مخزون بالتخمين.
              </p>
            )}
            {lines.length ? (
              <div className="special-table-wrap">
                <table className="ui-table pharmacy-return-table">
                  <thead>
                    <tr>
                      <th>الصنف</th>
                      <th>الكمية المباعة</th>
                      <th>المرتجع سابقاً</th>
                      <th>المتاح للإرجاع</th>
                      <th>الكمية</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line) => {
                      const available = line.quantity - line.returned,
                        quantity = quantities[line.id] || 0,
                        product = a.data.products.find((item) => item.id === line.productId);
                      return (
                        <tr key={line.id}>
                          <td>
                            <b>{product?.name || line.id}</b>
                            <small>{line.unitLabel} · {money(line.unitPrice)}</small>
                          </td>
                          <td>{number(line.quantity)}</td>
                          <td>{number(line.returned)}</td>
                          <td>{number(available)}</td>
                          <td>
                            <div className="pharmacy-return-quantity">
                              <button type="button" className="icon-button"
                                aria-label={'تقليل مرتجع ' + (product?.name || line.id)}
                                disabled={quantity <= 0}
                                onClick={() => changeQuantity(line.id, quantity - 1, available)}>
                                <Minus size={15} />
                              </button>
                              <input
                                aria-label={'كمية مرتجع ' + line.id}
                                type="number"
                                min={0}
                                max={available}
                                value={quantity}
                                onChange={(event) =>
                                  changeQuantity(line.id, Number(event.target.value), available)
                                }
                              />
                              <button type="button" className="icon-button"
                                aria-label={'زيادة مرتجع ' + (product?.name || line.id)}
                                disabled={quantity >= available}
                                onClick={() => changeQuantity(line.id, quantity + 1, available)}>
                                <Plus size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>اختر فاتورة لعرض الأصناف المتاحة للإرجاع.</Empty>
            )}
            <p className="pharmacy-return-rule">
              لا يمكن إرجاع كمية أكبر من المتاح، وتُحدّث حركة المخزون تلقائياً بعد التأكيد.
            </p>
          </section>

          <aside className="ui-card pharmacy-return-summary">
            <h2>
              <ReceiptText size={22} />
              ملخص المرتجع
            </h2>
            <label>
              سبب الإرجاع
              <select value={reasonCode}
                onChange={(event) => setReasonCode(event.target.value as keyof typeof returnReasons)}>
                {Object.entries(returnReasons).map(([value, label]) => (
                  <option value={value} key={value}>{label}</option>
                ))}
              </select>
            </label>
            <label>
              ملاحظات
              <textarea value={notes} maxLength={450} rows={2}
                placeholder="تفاصيل إضافية اختيارية"
                onChange={(event) => setNotes(event.target.value)} />
            </label>
            {invoice && (
              <div className="pharmacy-return-customer">
                <span>{kind === 'purchase' ? 'المورد' : 'العميل'}</span>
                <b>{a.data.contacts.find((contact) => contact.id === invoice.contactId)?.name ||
                  (kind === 'purchase' ? 'مورد غير مسجل' : 'زبون نقدي')}</b>
              </div>
            )}
            {kind === 'sale' && (
              <div className="pharmacy-return-disposition" role="group" aria-label="مصير المرتجع">
                <span>حالة الأصناف المحددة</span>
                <button type="button" aria-pressed={disposition === 'restock'}
                  onClick={() => setDisposition('restock')}>
                  <CheckCircle2 size={17} /> سليم — يعاد للمخزون
                </button>
                <button type="button" className="discard" aria-pressed={disposition === 'discard'}
                  onClick={() => setDisposition('discard')}>
                  <XCircle size={17} /> تالف — لا يعاد
                </button>
              </div>
            )}
            <label>
              تاريخ المرتجع
              <input type="date" min={invoice?.day} max={baghdadDay()} required
                value={day} onChange={(event) => setDay(event.target.value)} />
            </label>
            <div className="pharmacy-return-totals">
              <span>قيمة الأصناف <b>{money(total)}</b></span>
              <span>المبلغ المسترد <b>{money(refunded)}</b></span>
              <small>الرد المسموح من {money(min)} إلى {money(max)}؛ والباقي يخفض المستحق.</small>
            </div>
            <label>
              المبلغ المسترد فعلياً
              <input type="number" min={min} max={max} required value={refunded}
                onChange={(event) => setRefunded(Number(event.target.value))} />
            </label>
            <div className="pharmacy-refund-methods" role="group" aria-label="طريقة الاسترداد">
              <span>طريقة الاسترداد</span>
              {[
                ['cash', 'نقدي'],
                ['card', 'بطاقة'],
                ['transfer', 'تحويل'],
              ].map(([value, label]) => (
                <button key={value} type="button" aria-pressed={method === value}
                  onClick={() => setMethod(value)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="pharmacy-return-actions">
              <button className="ui-button"
                disabled={!id || !lines.some((line) => (quantities[line.id] || 0) > 0)}>
                <CheckCircle2 size={18} /> تأكيد المرتجع
              </button>
              <button type="button" className="ui-button secondary" onClick={reset}>
                <XCircle size={18} /> إلغاء
              </button>
            </div>
          </aside>
        </div>
      </form>

      <section className="ui-card pharmacy-return-history">
        <h2>آخر المرتجعات</h2>
        {returns.length ? (
          <div className="special-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>مرجع المرتجع</th>
                  <th>الفاتورة</th>
                  <th>التاريخ</th>
                  <th>القيمة</th>
                  <th>المسترد</th>
                  <th>السبب</th>
                </tr>
              </thead>
              <tbody>
                {returns.slice(0, 8).map((item) => (
                  <tr key={item.id}>
                    <td><b dir="ltr">RTN-{item.id.slice(0, 8).toUpperCase()}</b></td>
                    <td dir="ltr">{a.data.invoices.find((invoice) => invoice.id === item.invoiceId)?.reference}</td>
                    <td>{date(item.day)}</td>
                    <td>{money(item.total)}</td>
                    <td>{money(item.refunded)}</td>
                    <td>{item.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>لا توجد مرتجعات مسجلة بعد.</Empty>}
      </section>
    </section>
  );
}

