'use client';

import { useEffect, useState } from 'react';
import { Plus, Printer, UserRound, Wallet } from 'lucide-react';
import type {
  PharmacyAccountMove,
  PharmacyCustomerAccounts,
  PharmacyCustomerStatement,
  PharmacyDebt,
  PharmacyDebtStatus,
} from '../../../../../../packages/contracts/src/pharmacy-accounts';
import SettingsTabs from '../../../components/ui/settings-tabs';
import {
  api,
  date,
  Empty,
  EntryDialog,
  money,
  PrintDocument,
  receiptFields,
  SearchBox,
  Stats,
} from '../shared';
import { PharmacyPagination } from './pagination';

const states: { id: PharmacyDebtStatus; name: string }[] = [
  { id: 'open', name: 'مفتوحة' },
  { id: 'partial', name: 'مدفوعة جزئيًا' },
  { id: 'settled', name: 'مسدّدة' },
];
const moveLabels = { sale: 'فاتورة بيع', payment: 'دفعة', return: 'مرتجع', refund: 'ردّ مبلغ' };
const methodLabels: Record<string, string> = { cash: 'نقدًا', card: 'بطاقة', transfer: 'تحويل' };
type Receipt = {
  id: string;
  reference: string;
  customerName: string;
  amount: number;
  day: string;
  method: string | null;
};
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .trim();
const phone = (text: string) =>
  normalize(text)
    .replace(/\D/g, '')
    .replace(/^(00964|964)7/, '07');

export default function PharmacyCustomers({
  base,
  revision,
  branchName,
  logo,
  canAdd,
  onAdd,
  refresh,
  onPending,
}: {
  base: string;
  revision: unknown;
  branchName: string;
  logo?: string | null;
  canAdd: boolean;
  onAdd: () => void;
  refresh: () => Promise<void>;
  onPending?: (pending: boolean) => void;
}) {
  const [view, setView] = useState('customers');
  const [selected, setSelected] = useState('');
  const [search, setSearch] = useState('');
  const [balanceFilter, setBalanceFilter] = useState('all');
  const [filter, setFilter] = useState('all');
  const [listPage, setListPage] = useState(0);
  const [debtPage, setDebtPage] = useState(0);
  const [statementPage, setStatementPage] = useState(0);
  const [data, setData] = useState<PharmacyCustomerAccounts>();
  const [statement, setStatement] = useState<PharmacyCustomerStatement>();
  const [error, setError] = useState('');
  const [statementError, setStatementError] = useState('');
  const [collect, setCollect] = useState<PharmacyDebt>();
  const [saved, setSaved] = useState<Receipt>();
  const [printing, setPrinting] = useState<Receipt>();
  const [reload, setReload] = useState(0);
  const root = base + '/operations/customers';

  useEffect(() => {
    setSelected(new URLSearchParams(window.location.search).get('customer') || '');
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void api(root, undefined, 'GET', controller.signal)
      .then((next: PharmacyCustomerAccounts) => {
        if (!controller.signal.aborted) {
          setData(next);
          setError('');
        }
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [root, revision, reload]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    void api(
      root + '/' + encodeURIComponent(selected) + '/statement',
      undefined,
      'GET',
      controller.signal,
    )
      .then((next: PharmacyCustomerStatement) => {
        if (!controller.signal.aborted) {
          setStatement(next);
          setStatementError('');
        }
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setStatementError(failure.message);
      });
    return () => controller.abort();
  }, [root, selected, revision, reload]);

  useEffect(() => {
    if (!printing) return;
    const frame = requestAnimationFrame(() => {
      window.print();
      setPrinting(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [printing]);

  if (!data)
    return error ? (
      <p className="ui-error" role="alert">
        {error}
      </p>
    ) : (
      <p role="status">جارٍ تحميل حسابات العملاء…</p>
    );
  const choose = (id: string) => {
    setSelected(id);
    setStatementError('');
    setStatementPage(0);
    setView('customers');
  };
  const customer = data.customers.find((row) => row.id === selected);
  const term = normalize(search);
  const phoneTerm = phone(search);
  const customers = data.customers.filter(
    (row) =>
      (balanceFilter !== 'due' || row.balance > 0) &&
      (normalize(row.name).includes(term) || (phoneTerm && phone(row.phone).includes(phoneTerm))),
  );
  const debts = data.debts.filter((row) => filter === 'all' || row.status === filter);
  const rows = statement?.customer.id === selected ? statement.rows : [];
  const listIndex = Math.min(listPage, Math.max(0, Math.ceil(customers.length / 10) - 1));
  const debtIndex = Math.min(debtPage, Math.max(0, Math.ceil(debts.length / 10) - 1));
  const statementIndex = Math.min(statementPage, Math.max(0, Math.ceil(rows.length / 12) - 1));
  const collectable = data.canReceivePayment && !!collect;

  return (
    <div className="pharmacy-workspace-tabs pharmacy-account-workspace">
      {error && (
        <p className="ui-error" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <div className="special-notice actions">
          <span role="status">
            تم استلام دفعة {money(saved.amount)} على الفاتورة {saved.reference}.
          </span>
          <button type="button" className="ui-button secondary" onClick={() => setPrinting(saved)}>
            <Printer size={17} /> طباعة وصل الاستلام
          </button>
        </div>
      )}
      <SettingsTabs
        label="أقسام العملاء والديون"
        value={view}
        onChange={setView}
        activeOnly
        tabs={[
          {
            id: 'customers',
            label: 'العملاء',
            icon: <UserRound size={18} />,
            content: (
              <div className="pharmacy-split pharmacy-customer-split">
                <section className="ui-card control-stack">
                  <div className="pharmacy-section-actions">
                    {canAdd && (
                      <button type="button" className="ui-button" onClick={onAdd}>
                        <Plus size={18} /> إضافة عميل
                      </button>
                    )}
                    <SearchBox
                      value={search}
                      label="ابحث باسم العميل أو الهاتف"
                      onChange={(value) => {
                        setSearch(value);
                        setListPage(0);
                      }}
                    />
                  </div>
                  <label className="field">
                    رصيد العميل
                    <select
                      value={balanceFilter}
                      onChange={(event) => {
                        setBalanceFilter(event.target.value);
                        setListPage(0);
                      }}
                    >
                      <option value="all">كل العملاء</option>
                      <option value="due">عليهم رصيد</option>
                    </select>
                  </label>
                  {customers.length ? (
                    <>
                      <div className="pharmacy-customer-list">
                        {customers.slice(listIndex * 10, listIndex * 10 + 10).map((row) => (
                          <button
                            key={row.id}
                            type="button"
                            className="pharmacy-customer-choice"
                            aria-pressed={row.id === selected}
                            onClick={() => choose(row.id)}
                          >
                            <UserRound size={20} />
                            <span>
                              <strong>{row.name}</strong>
                              <small>{row.phone ? <bdi>{row.phone}</bdi> : 'بدون رقم هاتف'}</small>
                            </span>
                            <span>{money(row.balance)}</span>
                          </button>
                        ))}
                      </div>
                      <PharmacyPagination
                        page={listIndex}
                        pageSize={10}
                        total={customers.length}
                        onChange={setListPage}
                      />
                    </>
                  ) : (
                    <Empty>{search ? 'لا توجد نتائج مطابقة.' : 'لا يوجد عملاء مسجلون.'}</Empty>
                  )}
                </section>
                <section
                  className="ui-card control-stack pharmacy-record-detail"
                  aria-label="تفاصيل العميل"
                >
                  {customer ? (
                    <>
                      <h2>{customer.name}</h2>
                      {customer.phone && (
                        <p>
                          <bdi>{customer.phone}</bdi>
                        </p>
                      )}
                      <Stats
                        items={[
                          { label: 'إجمالي الفواتير الآجلة', value: money(customer.creditTotal) },
                          { label: 'المدفوع بعد ردّ المبالغ', value: money(customer.paid) },
                          { label: 'المتبقي حاليًا', value: money(customer.balance) },
                        ]}
                      />
                      <h3>كشف الحساب</h3>
                      {statementError ? (
                        <p className="ui-error" role="alert">
                          {statementError}
                        </p>
                      ) : statement?.customer.id !== selected ? (
                        <p role="status">جارٍ تحميل كشف الحساب…</p>
                      ) : rows.length ? (
                        <>
                          <div
                            className="special-table-wrap"
                            tabIndex={0}
                            role="region"
                            aria-label="حركات كشف الحساب"
                          >
                            <table className="ui-table pharmacy-mobile-table" role="table">
                              <thead>
                                <tr>
                                  <th>التاريخ</th>
                                  <th>الحركة</th>
                                  <th>المرجع</th>
                                  <th>المبلغ</th>
                                  <th>الرصيد بعد الحركة</th>
                                  <th>الوصل</th>
                                </tr>
                              </thead>
                              <tbody>
                                {rows
                                  .slice(statementIndex * 12, statementIndex * 12 + 12)
                                  .map((row: PharmacyAccountMove) => (
                                    <tr key={row.id}>
                                      <td data-label="التاريخ">{date(row.day)}</td>
                                      <td data-label="الحركة">
                                        {moveLabels[row.type]}
                                        {row.method && (
                                          <small>{methodLabels[row.method] || row.method}</small>
                                        )}
                                      </td>
                                      <td data-label="المرجع">
                                        <bdi>{row.reference}</bdi>
                                      </td>
                                      <td data-label="المبلغ">{money(row.delta)}</td>
                                      <td data-label="الرصيد بعد الحركة">{money(row.balance)}</td>
                                      <td data-label="الوصل">
                                        {row.type === 'payment' && (
                                          <button
                                            type="button"
                                            className="icon-button"
                                            aria-label={'طباعة وصل ' + row.reference}
                                            onClick={() =>
                                              setPrinting({ ...row, customerName: customer.name })
                                            }
                                          >
                                            <Printer size={17} />
                                          </button>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                              </tbody>
                            </table>
                          </div>
                          <PharmacyPagination
                            page={statementIndex}
                            pageSize={12}
                            total={rows.length}
                            onChange={setStatementPage}
                          />
                        </>
                      ) : (
                        <Empty>لا توجد فواتير أو حركات لهذا العميل.</Empty>
                      )}
                    </>
                  ) : (
                    <Empty>
                      {selected
                        ? 'لا يوجد عميل بهذا المعرف في الفرع الحالي.'
                        : 'اختر عميلًا لعرض كشف حسابه.'}
                    </Empty>
                  )}
                </section>
              </div>
            ),
          },
          {
            id: 'debts',
            label: 'الديون',
            icon: <Wallet size={18} />,
            content: (
              <section className="ui-card control-stack">
                <div className="pharmacy-debt-summary">
                  <span>إجمالي المتبقي حاليًا</span>
                  <strong>{money(data.balance)}</strong>
                </div>
                <div className="actions">
                  {[{ id: 'all', name: 'الكل' }, ...states].map((state) => (
                    <button
                      type="button"
                      key={state.id}
                      className={'ui-button' + (filter === state.id ? '' : ' secondary')}
                      aria-pressed={filter === state.id}
                      onClick={() => {
                        setFilter(state.id);
                        setDebtPage(0);
                      }}
                    >
                      {state.name}
                    </button>
                  ))}
                </div>
                {debts.length ? (
                  <>
                    <div
                      className="special-table-wrap"
                      tabIndex={0}
                      role="region"
                      aria-label="قائمة فواتير الديون"
                    >
                      <table className="ui-table pharmacy-mobile-table" role="table">
                        <thead>
                          <tr>
                            <th>العميل</th>
                            <th>رقم الفاتورة</th>
                            <th>التاريخ</th>
                            <th>المبلغ الأصلي</th>
                            <th>المدفوع</th>
                            <th>المتبقي</th>
                            <th>الحالة</th>
                            <th>الإجراء</th>
                          </tr>
                        </thead>
                        <tbody>
                          {debts.slice(debtIndex * 10, debtIndex * 10 + 10).map((row) => (
                            <tr key={row.id}>
                              <td data-label="العميل">
                                <button
                                  type="button"
                                  className="ui-button secondary"
                                  onClick={() => choose(row.customerId)}
                                >
                                  {row.customerName}
                                </button>
                              </td>
                              <td data-label="رقم الفاتورة">
                                <bdi>{row.reference}</bdi>
                              </td>
                              <td data-label="التاريخ">{date(row.day)}</td>
                              <td data-label="المبلغ الأصلي">
                                {money(row.total)}
                                {row.returnedTotal > 0 && (
                                  <small>المرتجع {money(row.returnedTotal)}</small>
                                )}
                              </td>
                              <td data-label="المدفوع">{money(row.paid)}</td>
                              <td data-label="المتبقي">{money(row.balance)}</td>
                              <td data-label="الحالة">
                                {states.find((state) => state.id === row.status)?.name}
                              </td>
                              <td data-label="الإجراء">
                                {data.canReceivePayment && row.balance > 0 && (
                                  <button
                                    type="button"
                                    className="ui-button secondary"
                                    onClick={() => setCollect(row)}
                                  >
                                    استلام دفعة
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <PharmacyPagination
                      page={debtIndex}
                      pageSize={10}
                      total={debts.length}
                      onChange={setDebtPage}
                    />
                  </>
                ) : (
                  <Empty>لا توجد فواتير آجلة ضمن هذا الفلتر.</Empty>
                )}
              </section>
            ),
          },
        ]}
      />
      {collectable && (
        <EntryDialog
          title="استلام دفعة"
          notice={
            collect.customerName +
            ' · ' +
            collect.reference +
            ' · المتبقي ' +
            money(collect.balance)
          }
          fields={receiptFields({ total: collect.balance, receipts: [] }, { minDay: collect.day })}
          onClose={() => setCollect(undefined)}
          onSave={async (values, requestKey) => {
            onPending?.(true);
            try {
              const receipt = await api(base + '/invoices/' + collect.id + '/receipts', {
                amount: Number(values.amount),
                day: values.day,
                method: values.method,
                requestKey,
              });
              setSaved({
                ...receipt,
                reference: collect.reference,
                customerName: collect.customerName,
              });
              setCollect(undefined);
              setReload((current) => current + 1);
              void refresh().catch(() => {});
            } finally {
              onPending?.(false);
            }
          }}
        />
      )}
      {printing && (
        <PrintDocument>
          {logo && <img src={logo} alt="" className="pharmacy-invoice-logo" />}
          <h1>وصل استلام دفعة</h1>
          <p>{branchName}</p>
          <p>العميل {printing.customerName}</p>
          <p>
            الفاتورة <bdi>{printing.reference}</bdi>
          </p>
          <p>
            رقم الوصل <bdi>{printing.id}</bdi>
          </p>
          <p>تاريخ الاستلام {date(printing.day)}</p>
          <p>طريقة الدفع {methodLabels[printing.method || ''] || 'غير مسجّلة'}</p>
          <h2>المبلغ المقبوض {money(printing.amount)}</h2>
        </PrintDocument>
      )}
    </div>
  );
}
