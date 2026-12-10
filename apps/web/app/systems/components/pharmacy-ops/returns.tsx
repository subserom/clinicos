'use client';
import { useEffect, useState } from 'react';
import {
  invoiceNet,
  invoicePaid,
} from '../../../../../../packages/contracts/src/pharmacy-operations';
import { baghdadDay } from '../../../../../../packages/config/src/clinic-time';
import { money, date } from '../shared';
import type { OpsProps } from './context';
export default function Returns({ a, kind }: { a: OpsProps; kind: 'sale' | 'purchase' }) {
  const [id, setId] = useState(''),
    [quantities, setQuantities] = useState<Record<string, number>>({}),
    [reason, setReason] = useState(''),
    [day, setDay] = useState(baghdadDay()),
    [method, setMethod] = useState('cash'),
    [disposition, setDisposition] = useState('restock'),
    [refunded, setRefunded] = useState(0),
    invoice = a.data.invoices.find((i) => i.id === id),
    lines = a.ops.lines.filter((l) => l.invoiceId === id),
    total = lines.reduce((n, l) => n + (quantities[l.id] || 0) * l.unitPrice, 0),
    paid = invoice ? invoicePaid(invoice) : 0,
    min = Math.max(0, paid - ((invoice ? invoiceNet(invoice) : 0) - total)),
    max = Math.min(total, paid);
  useEffect(() => setRefunded(min), [min]);
  return (
    <section className="ui-card">
      <h3>{kind === 'sale' ? 'مرتجع بيع ورد مبلغ' : 'مرتجع شراء واسترداد من المورد'}</h3>
      <p>
        يبقى أصل الفاتورة محفوظاً. الكميات بوحدة الفاتورة الأصلية، والتشغيلات تُسترجع من تخصيصها
        الموثق. الرد النقدي يرتبط بوردية المنفّذ المفتوحة في يومه؛ وإلا يبقى خارج الورديات.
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
            setQuantities({});
            setReason('');
            setId('');
          }
        }}
      >
        <label>
          فاتورة المرتجع
          <select
            aria-label="فاتورة المرتجع"
            value={id}
            required
            onChange={(e) => {
              setId(e.target.value);
              setQuantities({});
            }}
          >
            <option value="">اختر فاتورة</option>
            {a.data.invoices
              .filter((i) => i.kind === kind)
              .map((i) => (
                <option key={i.id} value={i.id}>
                  {i.reference} — {money(invoiceNet(i))}
                </option>
              ))}
          </select>
        </label>
        {invoice && !lines.length && (
          <p role="status">
            الفاتورة التاريخية محفوظة للعرض والطباعة، لكنها لا تحتوي تخصيص تشغيلات موثقاً. لا ننسب
            مرتجعاً إلى مخزون بالتخمين.
            {a.data.owner && ' يمكن للمالك مراجعة مطابقتها من التقارير إذا توفر المستند الأصلي.'}
          </p>
        )}
        <div className="full">
          {lines.map((l) => (
            <label key={l.id}>
              كمية المرتجع — {a.data.products.find((p) => p.id === l.productId)?.name || l.id} (
              {l.unitLabel}) · المتاح {l.quantity - l.returned}
              <input
                aria-label={'كمية مرتجع ' + l.id}
                type="number"
                min={0}
                max={l.quantity - l.returned}
                value={quantities[l.id] || 0}
                onChange={(e) => setQuantities({ ...quantities, [l.id]: Number(e.target.value) })}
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
        <p>
          قيمة البضاعة المرتجعة {money(total)} · الرد المسموح من {money(min)} إلى {money(max)}.
          الباقي يخفض المستحق دون اختلاق قبض أو رد.
        </p>
        <button
          className="ui-button"
          disabled={!id || !lines.some((l) => (quantities[l.id] || 0) > 0)}
        >
          تسجيل المرتجع
        </button>
      </form>
      <details>
        <summary>سجل المرتجعات</summary>
        <ul>
          {a.ops.returns
            .filter((r) => a.data.invoices.some((i) => i.id === r.invoiceId && i.kind === kind))
            .map((r) => (
              <li key={r.id}>
                {date(r.day)} · {a.data.invoices.find((i) => i.id === r.invoiceId)?.reference} ·
                قيمة {money(r.total)} · المسترد {money(r.refunded)} · {r.reason}
              </li>
            ))}
        </ul>
      </details>
    </section>
  );
}
