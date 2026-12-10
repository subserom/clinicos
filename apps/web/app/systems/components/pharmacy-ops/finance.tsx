'use client';
import { useState } from 'react';
import { baghdadDay } from '../../../../../../packages/config/src/clinic-time';
import { csvCell } from '../../../../../../packages/contracts/src/csv';
import { money, date, Stats } from '../shared';
import type { OpsProps } from './context';
export default function Finance({
  a,
  filter,
}: {
  a: OpsProps;
  filter: { from: string; to: string; method: string };
}) {
  const [description, setDescription] = useState(''),
    [category, setCategory] = useState('other'),
    [amount, setAmount] = useState(0),
    [due, setDue] = useState(baghdadDay()),
    [expenseId, setExpenseId] = useState(''),
    [paid, setPaid] = useState(0),
    [paidOn, setPaidOn] = useState(baghdadDay()),
    [method, setMethod] = useState('cash'),
    s = a.ops.summary,
    expense = a.ops.expenses.find((e) => e.id === expenseId),
    balance = expense ? expense.amount - expense.payments.reduce((n, p) => n + p.amount, 0) : 0;
  return (
    <>
      <section className="ui-card">
        <h3>الربح والتدفق النقدي للفترة</h3>
        {s && (
          <>
            <Stats
              items={[
                { label: 'صافي المبيعات بعد المرتجعات', value: money(s.netSales) },
                { label: 'تكلفة البضاعة المصروفة', value: money(s.costOfGoods) },
                { label: 'المصروفات المستحقة في الفترة', value: money(s.expenses) },
                {
                  label: 'هامش التشغيل المحسوب',
                  value:
                    s.profit === null ? 'غير مكتمل — تكلفة تاريخية غير موثقة' : money(s.profit),
                },
                { label: 'المقبوض من المبيعات', value: money(s.received) },
                { label: 'المدفوع للمشتريات', value: money(s.purchasePaid) },
                { label: 'ردود المبيعات', value: money(s.refundOut) },
                { label: 'استرداد من الموردين', value: money(s.refundIn) },
                { label: 'المصروف المدفوع', value: money(s.expensesPaid) },
                { label: 'صافي التدفق المفلتر', value: money(s.netCash) },
              ]}
            />
            <p>
              الهامش: مبيعات يوم الفاتورة بعد المرتجعات، ناقص تكلفة التشغيلات المصروفة فعلياً وناقص
              المصروفات بتاريخ استحقاقها، مع أثر تسويات الجرد. فلتر طريقة الدفع يخص التدفق النقدي
              فقط. المقبوض والمدفوع بتاريخ الدفعة، وليس تاريخ الفاتورة. كشوف الديون والفواتير أعلاه
              حالية لجميع الفترات.
            </p>
            {!!s.unvaluedInvoices && (
              <p role="status">
                عدد الفواتير بلا تخصيص تكلفة تاريخي موثق: {s.unvaluedInvoices}. تبقى محفوظة، ولا
                نفترض لها تكلفة أو نعرض هامشاً كاملاً.
              </p>
            )}
            <button
              className="ui-button secondary"
              onClick={() => {
                const rows = [
                    [
                      'من',
                      'إلى',
                      'طريقة التحصيل',
                      'صافي المبيعات',
                      'تكلفة الصرف',
                      'المصروف المستحق',
                      'هامش التشغيل',
                      'المقبوض',
                      'المدفوع للمشتريات',
                      'رد المبيعات',
                      'استرداد المورد',
                      'المصروف المدفوع',
                      'صافي التدفق',
                    ],
                    [
                      filter.from,
                      filter.to,
                      filter.method,
                      s.netSales,
                      s.costOfGoods,
                      s.expenses,
                      s.profit,
                      s.received,
                      s.purchasePaid,
                      s.refundOut,
                      s.refundIn,
                      s.expensesPaid,
                      s.netCash,
                    ],
                  ],
                  csv =
                    '\ufeff' +
                    rows
                      .map((r) => r.map((v) => csvCell(v as string | number | null)).join(','))
                      .join('\r\n'),
                  url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })),
                  link = document.createElement('a');
                link.href = url;
                link.download = 'pharma-operations-' + filter.from + '-' + filter.to + '.csv';
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
            >
              تصدير ملخص العمليات CSV
            </button>
          </>
        )}
      </section>
      <section className="ui-card">
        <h3>المصروفات والدفعات الجزئية</h3>
        <form
          className="ui-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await a.run('expenses', { description, category, amount, dueOn: due })) {
              setDescription('');
              setAmount(0);
            }
          }}
        >
          <label>
            وصف المصروف
            <input
              dir="auto"
              aria-label="وصف المصروف"
              value={description}
              minLength={3}
              maxLength={500}
              required
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label>
            فئة المصروف
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="other">أخرى</option>
              <option value="rent">إيجار</option>
              <option value="salary">راتب</option>
              <option value="utilities">خدمات</option>
              <option value="supplies">مستلزمات</option>
            </select>
          </label>
          <label>
            قيمة التزام المصروف
            <input
              aria-label="قيمة التزام المصروف"
              type="number"
              min={1}
              max={1000000000}
              required
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
            />
          </label>
          <label>
            يوم استحقاق المصروف
            <input
              aria-label="يوم استحقاق المصروف"
              type="date"
              required
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
          <button className="ui-button">حفظ التزام المصروف</button>
        </form>
        <form
          className="ui-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await a.run('expenses/' + expenseId + '/payments', { amount: paid, paidOn, method })
            )
              setPaid(0);
          }}
        >
          <label>
            المصروف المراد تسديده
            <select
              aria-label="المصروف المراد تسديده"
              value={expenseId}
              required
              onChange={(e) => setExpenseId(e.target.value)}
            >
              <option value="">اختر مصروفاً</option>
              {a.ops.expenses.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.description} — {money(e.amount - e.payments.reduce((n, p) => n + p.amount, 0))}
                </option>
              ))}
            </select>
          </label>
          <label>
            دفعة المصروف
            <input
              aria-label="دفعة المصروف"
              type="number"
              min={1}
              max={balance}
              required
              value={paid}
              onChange={(e) => setPaid(Number(e.target.value))}
            />
          </label>
          <label>
            يوم تسديد المصروف
            <input
              aria-label="يوم تسديد المصروف"
              type="date"
              max={baghdadDay()}
              required
              value={paidOn}
              onChange={(e) => setPaidOn(e.target.value)}
            />
          </label>
          <label>
            طريقة تسديد المصروف
            <select
              aria-label="طريقة تسديد المصروف"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              <option value="cash">نقداً</option>
              <option value="card">بطاقة</option>
              <option value="transfer">تحويل</option>
            </select>
          </label>
          <button className="ui-button" disabled={!expense || balance <= 0}>
            تسجيل دفعة المصروف
          </button>
        </form>
        <details>
          <summary>سجل المصروفات والدفعات</summary>
          <ul>
            {a.ops.expenses.map((e) => (
              <li key={e.id}>
                {e.description} · استحقاق {date(e.dueOn)} · التزام {money(e.amount)} · متبقٍ{' '}
                {money(e.amount - e.payments.reduce((n, p) => n + p.amount, 0))}
                <ul>
                  {e.payments.map((p) => (
                    <li key={p.id}>
                      {date(p.paidOn)} · {money(p.amount)} · {p.method}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </details>
      </section>
    </>
  );
}
