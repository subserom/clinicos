'use client';
import { useRef, useState } from 'react';
import {
  type Actions,
  type Finance,
  type Payment,
  type Expense,
  type Profile,
  Panel,
  Field,
  ErrorBox,
  Empty,
  Pages,
  useLoad,
  money,
  num,
  date,
  categories,
  baghdadDay,
  addDays,
} from './shared';
import PrintSheet from './print-sheet';
import { methods } from '../../../../packages/contracts/src/clinic-reports';
export default function AccountsPanel({
  initialEntry,
  initialKind,
  initialDay,
  ...a
}: Actions & {
  clinicOS?: boolean;
  initialEntry?: string;
  initialKind?: 'receipt' | 'expense_payment';
  initialDay?: string;
}) {
  const [autoPrint, setAutoPrint] = useState(false);
  const [entry, setEntry] = useState(initialEntry);
  const [shiftDay, setShiftDay] = useState(baghdadDay);
  const [method, setMethod] = useState('all');
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState(initialKind === 'expense_payment' ? 'expenses' : 'revenue'),
    [from, setFrom] = useState(initialDay || baghdadDay().slice(0, 7) + '-01'),
    [to, setTo] = useState(initialDay || baghdadDay()),
    [target, setTarget] = useState(''),
    [receipt, setReceipt] = useState<Payment | null>(null);
  const { value: data, error } = useLoad<Finance>(
    a.api,
    `finance?from=${from}&to=${to}&page=${page}&ledger=${tab}&shiftDay=${shiftDay}&method=${method}${
      entry && initialKind
        ? '&' + (initialKind === 'receipt' ? 'receiptId' : 'expenseId') + '=' + entry
        : ''
    }`,
    a.tick,
  );
  const visit = data?.visits.find((v) => v.id === target),
    expense = data?.expenses.find((e) => e.id === target);
  return (
    <>
      <Panel title="ملخّص الوردية">
        <Field
          label="اليوم المحاسبي للوردية"
          type="date"
          max={baghdadDay()}
          value={shiftDay}
          onChange={(event) => setShiftDay(event.target.value || baghdadDay())}
        />
        <small>المقبوضات حسب تاريخ القبض في العيادة الحالية، بتوقيت بغداد.</small>
        <div className="clinic-actions">
          {(['cash', 'card', 'transfer'] as const).map((kind) => {
            const amount =
              data?.shift && (data.shift.find((row) => row.method === kind)?.amount ?? 0);
            return (
              <button
                key={kind}
                className="button secondary"
                disabled={amount === undefined}
                onClick={() => {
                  setFrom(shiftDay);
                  setTo(shiftDay);
                  setMethod(kind);
                  setTab('revenue');
                  setEntry(undefined);
                  setPage(1);
                }}
              >
                {methods[kind]} · {amount === undefined ? '—' : money(amount)}
              </button>
            );
          })}
        </div>
        <small>المبالغ المستردّة غير متاحة في سجل حسابات العيادة الحالي.</small>
      </Panel>
      <div className="clinic-filters">
        <Field
          label="من تاريخ"
          type="date"
          required
          value={from}
          onChange={(e) => setFrom(e.target.value || baghdadDay())}
        />
        <Field
          label="إلى تاريخ"
          type="date"
          required
          value={to}
          onChange={(e) => setTo(e.target.value || baghdadDay())}
        />
        <label className="field">
          <span>طريقة دفع الحسابات</span>
          <select
            aria-label="طريقة دفع الحسابات"
            value={method}
            onChange={(e) => {
              setMethod(e.target.value);
              setPage(1);
            }}
          >
            {Object.entries(methods).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <small>التدفق النقدي حسب تاريخ القبض والدفع، والأرصدة إجمالية مستقلة.</small>
      </div>
      {entry && (
        <button className="button secondary" onClick={() => setEntry(undefined)}>
          عرض كل الحركات
        </button>
      )}
      <ErrorBox message={error} />
      <div className="clinic-stat-grid">
        {([
          ['المقبوض في الفترة', data?.received, 'green'],
          ['المدفوع في الفترة', data?.paid, 'orange'],
          ['الصافي النقدي', data?.net, 'teal'],
          ['متبقٍ على المرضى', data?.patientDebt, 'gold'],
          ['التزامات العيادة', data?.clinicDebt, 'orange'],
        ] as const).map(([label, value, tone]) => (
          <Panel key={String(label)} title={label} tone={tone}>
            <strong className="clinic-money">
              {typeof value === 'number' ? money(value) : '—'}
            </strong>
          </Panel>
        ))}
      </div>
      <nav className="clinic-tabs" aria-label="أقسام الحسابات">
        {[
          ['revenue', 'الإيرادات'],
          ['expenses', 'المصاريف'],
          ['payroll', 'الرواتب'],
          ['inventory', 'المخزون'],
        ].map(([value, label]) => (
          <button
            key={value}
            className={tab === value ? 'active' : ''}
            onClick={() => {
              setTab(value);
              setPage(1);
              setTarget('');
              setEntry(undefined);
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === 'revenue' && (
        <>
          <Panel title="أجور الزيارات والأرصدة">
            <p>الأرصدة الحالية لجميع التواريخ، مستقلة عن فلاتر التدفق النقدي.</p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>المريض</th>
                    <th>تاريخ الكشف</th>
                    <th>الأجرة / الخصم</th>
                    <th>المقبوض</th>
                    <th>المتبقي</th>
                    <th>الإجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.visits.map((v) => {
                    const paid = v.payments.reduce((n, p) => n + p.amount, 0);
                    return (
                      <tr key={v.id}>
                        <td>
                          {v.patient.name}
                          <small>ملف {num(v.patient.fileNumber)}</small>
                        </td>
                        <td>{v.completedDay && date(v.completedDay)}</td>
                        <td>
                          {money(v.fee)}
                          <small>خصم {money(v.discount)}</small>
                        </td>
                        <td>{money(paid)}</td>
                        <td>{money(v.fee - v.discount - paid)}</td>
                        <td>
                          <button className="text-button" onClick={() => setTarget(v.id)}>
                            دفعة / خصم
                          </button>
                          <small>
                            كلفة المواد:{' '}
                            {money(
                              v.materials.reduce((n, m) => n + (m.unitCost || 0) * m.quantity, 0),
                            )}
                          </small>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!data?.visits.length && <Empty />}
          </Panel>
          {visit && (
            <Panel title={`دفعة للمريض ${visit.patient.name}`}>
              <ReceiveForm
                key={visit.id}
                actions={a}
                visitId={visit.id}
                bookingMethod={visit.queue.consultationPaymentMethod}
                balance={
                  visit.fee - visit.discount - visit.payments.reduce((n, p) => n + p.amount, 0)
                }
                onDone={(payment) => {
                  setTarget('');
                  if (a.clinicOS) {
                    setAutoPrint(true);
                    setReceipt({
                      ...payment,
                      visit: { id: visit.id, patient: visit.patient, queue: visit.queue },
                    });
                  }
                }}
              />
              <form
                className="form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const amount = Number(new FormData(e.currentTarget).get('amount'));
                  void a.run(async () => {
                    await a.api(`visits/${visit.id}/discount`, { amount }, 'PATCH');
                    setTarget('');
                  });
                }}
              >
                <Field
                  label="الخصم الإجمالي بالدينار"
                  name="amount"
                  type="number"
                  min={0}
                  max={visit.fee}
                  defaultValue={visit.discount}
                  required
                />
                <button className="button secondary" disabled={a.busy}>
                  حفظ الخصم
                </button>
              </form>
            </Panel>
          )}
          <Panel title="الدفعات المقبوضة في الفترة">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>المريض</th>
                    <th>تاريخ القبض</th>
                    <th>المبلغ</th>
                    <th>الوصل</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.payments.map((p) => (
                    <tr key={p.id}>
                      <td>{p.visit?.patient.name}</td>
                      <td>{date(p.receivedOn)}</td>
                      <td>{money(p.amount)}</td>
                      <td>
                        <button className="text-button" onClick={() => setReceipt(p)}>
                          طباعة الوصل
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data?.payments.length && <Empty />}
          </Panel>
        </>
      )}
      {(tab === 'expenses' || tab === 'payroll') && (
        <>
          <Panel title={tab === 'payroll' ? 'تسجيل استحقاق راتب' : 'تسجيل مصروف'}>
            <ExpenseForm
              key={tab}
              actions={a}
              salary={tab === 'payroll'}
              staff={data?.staff || []}
            />
          </Panel>
          <Panel title={tab === 'payroll' ? 'الرواتب والمبالغ المتبقية' : 'المصاريف والالتزامات'}>
            <p>دفعة الراتب تظهر كمصروف من نفس العملية. شراء المواد يُسجَّل من تبويب المخزون.</p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>البيان</th>
                    <th>النوع / الاستحقاق</th>
                    <th>المستحق</th>
                    <th>المدفوع</th>
                    <th>المتبقي</th>
                    <th>الإجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.expenses
                    .filter((e) => (tab === 'payroll' ? e.category === 'salary' : true))
                    .map((e) => {
                      const paid = e.payments.reduce((n, p) => n + p.amount, 0);
                      return (
                        <tr key={e.id}>
                          <td>
                            {e.description}
                            {e.month && <small>{e.month}</small>}
                          </td>
                          <td>
                            {categories[e.category]}
                            <small>{date(e.dueOn)}</small>
                          </td>
                          <td>{money(e.amount)}</td>
                          <td>{money(paid)}</td>
                          <td>{money(e.amount - paid)}</td>
                          <td>
                            <button
                              className="text-button"
                              disabled={e.amount <= paid}
                              onClick={() => setTarget(e.id)}
                            >
                              تسجيل دفعة
                            </button>
                            {e.payments.map((p) => (
                              <small key={p.id}>
                                {p.id === entry ? 'الحركة المختارة · ' : ''}
                                {date(p.paidOn)} · {money(p.amount)}
                              </small>
                            ))}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
            {!data?.expenses.length && <Empty />}
          </Panel>
          {expense && (
            <Panel title={`دفع: ${expense.description}`}>
              <ExpensePayment
                key={expense.id}
                actions={a}
                expense={expense}
                showMethod={a.clinicOS}
                close={() => setTarget('')}
              />
            </Panel>
          )}
        </>
      )}
      {tab === 'inventory' && (
        <>
          <Panel title="شراء مواد ومستلزمات">
            <p>
              كل سطر يمثل مادة / دفعة شراء بكلفة وصلاحية محفوظتين. الأدوات القابلة لإعادة الاستخدام
              تُسجّل كمصاريف شراء أو صيانة، ولا تُستهلك لكل زيارة.
            </p>
            <StockForm actions={a} />
          </Panel>
          <Panel title="المخزون والتنبيهات">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>المادة / دفعة الشراء</th>
                    <th>المتوفر</th>
                    <th>كلفة الوحدة</th>
                    <th>الصلاحية</th>
                    <th>التنبيه</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.inventory.map((item) => (
                    <tr key={item.id}>
                      <td>{item.name}</td>
                      <td>{num(item.quantity)}</td>
                      <td>{money(item.unitCost)}</td>
                      <td>{item.expiresOn ? date(item.expiresOn) : 'غير مسجّلة'}</td>
                      <td>
                        {item.quantity <= item.lowThreshold && (
                          <span className="clinic-warning">قرب النفاد</span>
                        )}
                        {item.expiresOn && item.expiresOn <= addDays(baghdadDay(), 30) && (
                          <span className="clinic-warning">
                            {item.expiresOn < baghdadDay()
                              ? 'منتهية الصلاحية'
                              : 'قرب انتهاء الصلاحية'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data?.inventory.length && <Empty />}
          </Panel>
        </>
      )}
      {data && (
        <Pages
          page={page}
          setPage={setPage}
          count={
            tab === 'revenue'
              ? Math.max(data.visits.length, data.payments.length)
              : tab === 'inventory'
                ? data.inventory.length
                : data.expenses.length
          }
        />
      )}
      {receipt?.visit && data && (
        <PrintSheet
          receipt={receipt}
          clinic={data.clinic}
          patient={receipt.visit.patient}
          printOnReady={autoPrint}
          close={() => {
            setAutoPrint(false);
            setReceipt(null);
          }}
        />
      )}
    </>
  );
}
function ReceiveForm({
  actions: a,
  visitId,
  bookingMethod,
  balance,
  onDone,
}: {
  actions: Actions;
  visitId: string;
  bookingMethod: string | null;
  balance: number;
  onDone: (payment: Payment) => void;
}) {
  const key = useRef(crypto.randomUUID());
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget));
        void a.run(async () => {
          const saved = await a.api<Payment>(`visits/${visitId}/payments`, {
            ...f,
            amount: Number(f.amount),
            requestKey: key.current,
          });
          onDone(saved);
        });
      }}
    >
      <p>المتبقي: {money(balance)}</p>
      <div className="clinic-form-grid">
        <Field
          label="المبلغ المقبوض بالدينار"
          name="amount"
          type="number"
          min={1}
          max={balance}
          defaultValue={balance}
          required
        />
        <Field
          label="تاريخ الاستلام"
          name="receivedOn"
          type="date"
          max={baghdadDay()}
          defaultValue={baghdadDay()}
          required
        />
        <label className="field">
          <span>طريقة الدفع</span>
          <select name="method" defaultValue={bookingMethod ?? 'cash'}>
            <option value="cash">نقداً</option>
            <option value="card">بطاقة</option>
            <option value="transfer">تحويل</option>
          </select>
        </label>
      </div>
      <button className="button primary" disabled={a.busy || balance <= 0}>
        تسجيل الدفعة
      </button>
    </form>
  );
}
function ExpensePayment({
  actions: a,
  expense,
  showMethod,
  close,
}: {
  actions: Actions;
  expense: Expense;
  showMethod?: boolean;
  close: () => void;
}) {
  const key = useRef(crypto.randomUUID());
  const balance = expense.amount - expense.payments.reduce((n, p) => n + p.amount, 0);
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget));
        void a.run(async () => {
          await a.api(`expenses/${expense.id}/payments`, {
            ...f,
            amount: Number(f.amount),
            requestKey: key.current,
          });
          close();
        });
      }}
    >
      <Field
        label="المبلغ المدفوع"
        name="amount"
        type="number"
        min={1}
        max={balance}
        defaultValue={balance}
        required
      />
      <Field
        label="تاريخ الدفع"
        name="paidOn"
        type="date"
        defaultValue={baghdadDay()}
        max={baghdadDay()}
        required
      />
      {showMethod && (
        <label className="field">
          <span>طريقة دفع المصروف</span>
          <select name="method" defaultValue="cash">
            <option value="cash">نقداً</option>
            <option value="card">بطاقة</option>
            <option value="transfer">تحويل</option>
          </select>
        </label>
      )}
      <button className="button primary" disabled={a.busy}>
        حفظ دفعة المصروف
      </button>
    </form>
  );
}
function ExpenseForm({
  actions: a,
  salary,
  staff,
}: {
  actions: Actions;
  salary: boolean;
  staff: { id: string; name: string }[];
}) {
  const key = useRef(crypto.randomUUID());
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = Object.fromEntries(new FormData(form));
        void a.run(async () => {
          await a.api('expenses', {
            ...f,
            category: salary ? 'salary' : f.category,
            amount: Number(f.amount),
            requestKey: key.current,
          });
          key.current = crypto.randomUUID();
          form.reset();
        });
      }}
    >
      <div className="clinic-form-grid">
        <Field
          label={salary ? 'بيان الراتب' : 'بيان المصروف'}
          name="description"
          required
          minLength={2}
          maxLength={120}
        />
        {salary ? (
          <>
            <label className="field">
              <span>الموظف</span>
              <select name="employeeId" required>
                <option value="">اختر الموظف</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <Field
              label="شهر الراتب"
              name="month"
              type="month"
              required
              defaultValue={baghdadDay().slice(0, 7)}
            />
          </>
        ) : (
          <label className="field">
            <span>فئة المصروف</span>
            <select name="category">
              {Object.entries(categories)
                .filter(([key]) => key !== 'salary')
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
        )}
        <Field
          label="المبلغ المستحق بالدينار"
          name="amount"
          type="number"
          required
          min={1}
          max={1000000000}
        />
        <Field
          label="تاريخ الاستحقاق"
          name="dueOn"
          type="date"
          required
          defaultValue={baghdadDay()}
        />
      </div>
      <button className="button primary" disabled={a.busy}>
        {salary ? 'حفظ استحقاق الراتب' : 'حفظ المصروف'}
      </button>
    </form>
  );
}
function StockForm({ actions: a }: { actions: Actions }) {
  const key = useRef(crypto.randomUUID());
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = Object.fromEntries(new FormData(form));
        void a.run(async () => {
          await a.api('inventory', {
            ...f,
            quantity: Number(f.quantity),
            unitCost: Number(f.unitCost),
            lowThreshold: Number(f.lowThreshold),
            paid: Number(f.paid),
            expiresOn: f.expiresOn || null,
            requestKey: key.current,
          });
          key.current = crypto.randomUUID();
          form.reset();
        });
      }}
    >
      <div className="clinic-form-grid">
        <Field label="اسم المادة" name="name" required minLength={2} maxLength={120} />
        <Field
          label="الكمية المشتراة"
          name="quantity"
          type="number"
          min={1}
          max={1000000}
          required
        />
        <Field
          label="كلفة الوحدة بالدينار"
          name="unitCost"
          type="number"
          min={0}
          max={1000000000}
          required
        />
        <Field
          label="تنبيه عند الكمية"
          name="lowThreshold"
          type="number"
          min={0}
          max={1000000}
          defaultValue={5}
          required
        />
        <Field label="تاريخ انتهاء الصلاحية" name="expiresOn" type="date" />
        <Field
          label="المدفوع من الشراء بالدينار"
          name="paid"
          type="number"
          min={0}
          max={1000000000}
          defaultValue={0}
          required
        />
      </div>
      <button className="button primary" disabled={a.busy}>
        تسجيل شراء المخزون
      </button>
    </form>
  );
}
