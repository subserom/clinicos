'use client';
import { useState } from 'react';
import { money, date } from '../shared';
import type { OpsProps } from './context';
export default function Shifts({ a }: { a: OpsProps }) {
  const [opening, setOpening] = useState(0),
    [counted, setCounted] = useState(0),
    [note, setNote] = useState(''),
    [target, setTarget] = useState(''),
    own = a.ops.shifts.find((s) => s.userId === a.data.actorId && !s.closedAt),
    selected = a.ops.shifts.find((s) => s.id === (target || own?.id));
  return (
    <section className="ui-card">
      <h3>الورديات والصندوق</h3>
      <p>
        تُربط الدفعات النقدية الجديدة بوردية المنفّذ المفتوحة في يوم تسجيلها. الدفعات القديمة أو
        المؤرخة لأيام أخرى لا تُنسب لوردية بالتخمين. البطاقة والتحويل خارج رصيد الصندوق.
      </p>
      {!own && a.can('pharmacy.sell') && (
        <form
          className="ui-form"
          onSubmit={async (e) => {
            e.preventDefault();
            await a.run('shifts', { openingCash: opening });
          }}
        >
          <label>
            رصيد افتتاح الوردية
            <input
              aria-label="رصيد افتتاح الوردية"
              type="number"
              min={0}
              max={1000000000}
              required
              value={opening}
              onChange={(e) => setOpening(Number(e.target.value))}
            />
          </label>
          <button className="ui-button">فتح وردية</button>
        </form>
      )}
      {!!a.ops.shifts.filter((s) => !s.closedAt).length && (
        <form
          className="ui-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              selected &&
              (await a.run(
                'shifts/' + selected.id + '/close',
                { countedCash: counted, note },
                'POST',
                false,
              ))
            ) {
              setTarget('');
              setNote('');
            }
          }}
        >
          <label>
            الوردية المراد إغلاقها
            <select
              aria-label="الوردية المراد إغلاقها"
              required
              value={selected?.id || ''}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="">اختر وردية</option>
              {a.ops.shifts
                .filter(
                  (s) => !s.closedAt && (s.userId === a.data.actorId || a.can('finance.manage')),
                )
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {date(s.openedAt)} — {s.userId === a.data.actorId ? 'ورديتي' : s.userId}
                  </option>
                ))}
            </select>
          </label>
          {selected && !selected.closedAt && (
            <p>
              الرصيد المتوقع {money(selected.expectedCash || 0)} · افتتاح{' '}
              {money(selected.openingCash)}
            </p>
          )}
          <label>
            النقد المعدود عند الإغلاق
            <input
              aria-label="النقد المعدود عند الإغلاق"
              type="number"
              min={0}
              max={1000000000}
              required
              value={counted}
              onChange={(e) => setCounted(Number(e.target.value))}
            />
          </label>
          <label>
            سبب فرق الصندوق أو ملاحظة
            <input
              dir="auto"
              aria-label="سبب فرق الصندوق أو ملاحظة"
              value={note}
              required={!!selected && counted !== selected.expectedCash}
              minLength={counted !== selected?.expectedCash ? 3 : 0}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <button className="ui-button" disabled={!selected || !!selected.closedAt}>
            إغلاق الوردية وتثبيت الصندوق
          </button>
        </form>
      )}
      <details>
        <summary>الورديات المفتوحة وآخر ١٠٠ وردية مغلقة</summary>
        <ul>
          {a.ops.shifts.map((s) => (
            <li key={s.id}>
              {date(s.openedAt)} · {s.closedAt ? 'مغلقة' : 'مفتوحة'} · المتوقع{' '}
              {money(s.expectedCash || 0)}
              {s.closedAt && (
                <>
                  {' '}
                  · المعدود {money(s.countedCash || 0)} · الفرق {money(s.difference || 0)}
                </>
              )}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
