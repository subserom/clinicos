'use client';
import { useState } from 'react';
import type { OpsProps } from './context';
import { number, date } from '../shared';
export default function StockCount({ a }: { a: OpsProps }) {
  const batches = a.data.products.flatMap((p) =>
      p.batches.map((b) => ({ ...b, name: p.name, unit: p.unit })),
    ),
    [id, setId] = useState(''),
    [expected, setExpected] = useState(0),
    [counted, setCounted] = useState(0),
    [reason, setReason] = useState(''),
    batch = batches.find((b) => b.id === id);
  return (
    <section className="ui-card">
      <h3>جرد وتسوية المخزون</h3>
      <p>
        تُسجّل الكمية الفعلية مع سبب الفرق. إذا تغيّر الرصيد أثناء الجرد يرفض الخادم التسوية حتى
        تراجعه.
      </p>
      <form
        className="ui-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await a.run('counts', { reason, lines: [{ batchId: id, expected, counted }] })) {
            setId('');
            setReason('');
          }
        }}
      >
        <label>
          تشغيلة الجرد
          <select
            aria-label="تشغيلة الجرد"
            value={id}
            required
            onChange={(e) => {
              const b = batches.find((b) => b.id === e.target.value);
              setId(e.target.value);
              setExpected(b?.quantity || 0);
              setCounted(b?.quantity || 0);
            }}
          >
            <option value="">اختر تشغيلة</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} — {b.batch} — {b.quantity} {b.unit}
              </option>
            ))}
          </select>
        </label>
        <label>
          الكمية الفعلية بالجرد
          <input
            aria-label="الكمية الفعلية بالجرد"
            type="number"
            min={0}
            max={1000000000}
            value={counted}
            required
            onChange={(e) => setCounted(Number(e.target.value))}
          />
        </label>
        <label>
          سبب تسوية المخزون
          <input
            dir="auto"
            aria-label="سبب تسوية المخزون"
            value={reason}
            required
            minLength={3}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {batch && (
          <p>
            الرصيد عند بدء الجرد: {number(expected)} · الرصيد الحالي المعروض:{' '}
            {number(batch.quantity)} · الفرق: {number(counted - expected)}
          </p>
        )}
        <button
          type="button"
          className="ui-button secondary"
          onClick={async () => {
            await a.reload();
          }}
        >
          تحديث بيانات المخزون
        </button>
        <button
          type="button"
          className="ui-button secondary"
          disabled={!batch}
          onClick={() => setExpected(batch?.quantity || 0)}
        >
          اعتماد الرصيد المعروض بعد المراجعة
        </button>
        <button className="ui-button" disabled={!batch}>
          تسجيل تسوية الجرد
        </button>
      </form>
      <details>
        <summary>آخر ٥٠٠ حركة مخزون موثقة</summary>
        <ul>
          {a.ops.movements.map((m) => (
            <li key={m.id}>
              {date(m.createdAt)} · {batches.find((b) => b.id === m.batchId)?.batch || m.batchId} ·
              الفرق {number(m.quantity)} · الرصيد بعد الحركة {number(m.balanceAfter)} · {m.reason}
            </li>
          ))}
        </ul>
        {!a.ops.movements.length && (
          <p>لا توجد حركات موثقة بعد. الأرصدة القديمة محفوظة دون اختلاق تاريخ سابق.</p>
        )}
      </details>
    </section>
  );
}
