'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  BookOpenText,
  CircleDollarSign,
  Clock3,
  Plus,
  Printer,
  UserRound,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  PharmacyAccountMove,
  PharmacyCustomerAccounts,
  PharmacyCustomerStatement,
  PharmacyDebtStatus,
} from '../../../../../../packages/contracts/src/pharmacy-accounts';
import SettingsTabs from '../../../components/ui/settings-tabs';
import { api, date, Empty, money, number, SearchBox } from '../shared';
import {
  AccountHeading,
  AccountPrint,
  AccountSwitch,
  Balance,
  normalizeTerm,
  pageOf,
  phoneDigits,
} from './account-controls';
import { FilterMenu, MetricCards, type MetricItem } from './controls';
import { CustomerPayment, methods, type Receipt } from './customer-payment';
import { PharmacyPagination } from './pagination';

const states: Record<PharmacyDebtStatus, string> = {
  open: 'مفتوحة',
  partial: 'مدفوعة جزئيًا',
  settled: 'مسدّدة',
};
const moveLabels = { sale: 'فاتورة بيع', payment: 'دفعة', return: 'مرتجع', refund: 'ردّ مبلغ' };
const methodLabel = (method: string | null) =>
  method ? (methods[method as keyof typeof methods] ?? method) : 'غير مسجّلة';
const pageSize = 10;
const statementSize = 6;

function StatementTable({
  rows,
  onPrint,
}: {
  rows: PharmacyAccountMove[];
  onPrint?: (row: PharmacyAccountMove) => void;
}) {
  return (
    <table className="ui-table pharmacy-mobile-table" role="table">
      <thead>
        <tr>
          <th>التاريخ</th>
          <th>الحركة</th>
          <th>الفاتورة</th>
          <th>المبلغ</th>
          <th>الرصيد</th>
          {onPrint && <th>الوصل</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td data-label="التاريخ">{date(row.day)}</td>
            <td data-label="الحركة">
              {moveLabels[row.type]}
              {row.method && <small>{methodLabel(row.method)}</small>}
            </td>
            <td data-label="الفاتورة">
              <bdi>{row.reference}</bdi>
            </td>
            <td data-label="المبلغ">{number(row.delta)}</td>
            <td data-label="الرصيد بعد الحركة">{money(row.balance)}</td>
            {onPrint && (
              <td data-label="الوصل">
                {row.type === 'payment' && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={'طباعة وصل ' + row.reference}
                    onClick={() => onPrint(row)}
                  >
                    <Printer size={16} />
                  </button>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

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
  const [query, setQuery] = useState('');
  const [balanceFilter, setBalanceFilter] = useState('all');
  const [debtQuery, setDebtQuery] = useState('');
  const [debtCustomer, setDebtCustomer] = useState('');
  const [filter, setFilter] = useState('all');
  const [dates, setDates] = useState({ from: '', to: '' });
  const [draft, setDraft] = useState(dates);
  const [listPage, setListPage] = useState(0);
  const [debtPage, setDebtPage] = useState(0);
  const [statementPage, setStatementPage] = useState(0);
  const [data, setData] = useState<PharmacyCustomerAccounts>();
  const [statement, setStatement] = useState<PharmacyCustomerStatement>();
  const [error, setError] = useState('');
  const [statementError, setStatementError] = useState('');
  const [collectId, setCollectId] = useState('');
  const [saved, setSaved] = useState<Receipt>();
  const [printing, setPrinting] = useState<Receipt | 'statement'>();
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const root = base + '/operations/customers';
  const [linked, setLinked] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const customer = params.get('customer') || '';
    setLinked(customer);
    setSelected(customer);
    if (params.get('customerView') === 'debts') setView('debts');
  }, [root]);

  useEffect(() => {
    const controller = new AbortController();
    void api(root, undefined, 'GET', controller.signal)
      .then((next: PharmacyCustomerAccounts) => {
        if (!controller.signal.aborted) {
          setData(next);
          setError('');
          setSyncing(false);
          if (linked) {
            const idx = next.customers.findIndex((row) => row.id === linked);
            if (idx >= 0) setListPage(Math.floor(idx / pageSize));
          }
        }
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [root, revision, reload, linked]);

  const customers = useMemo(() => {
    const term = normalizeTerm(query),
      digits = phoneDigits(query);
    return (
      data?.customers.filter(
        (row) =>
          (balanceFilter !== 'due' || row.balance > 0) &&
          (normalizeTerm(row.name).includes(term) ||
            (digits && phoneDigits(row.phone).includes(digits))),
      ) ?? []
    );
  }, [data, query, balanceFilter]);
  const listIndex = pageOf(listPage, customers.length);
  const visible = customers.slice(listIndex * pageSize, (listIndex + 1) * pageSize);
  const customer = visible.find((row) => row.id === selected) ?? (!linked ? visible[0] : undefined);
  const customerId = customer?.id;
  useEffect(() => {
    if (!customerId || view !== 'customers') return;
    const controller = new AbortController();
    setStatementError('');
    void api(
      root + '/' + encodeURIComponent(customerId) + '/statement',
      undefined,
      'GET',
      controller.signal,
    )
      .then((next: PharmacyCustomerStatement) => {
        if (!controller.signal.aborted) setStatement(next);
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setStatementError(failure.message);
      });
    return () => controller.abort();
  }, [root, customerId, view, revision, reload]);

  const counts = useMemo(() => {
    const result = new Map<string, { all: number; open: number }>();
    for (const d of data?.debts ?? []) {
      const row = result.get(d.customerId) ?? { all: 0, open: 0 };
      row.all++;
      if (d.balance > 0) row.open++;
      result.set(d.customerId, row);
    }
    return result;
  }, [data]);
  if (!data)
    return error ? (
      <p role="alert" className="ui-error">
        {error}
      </p>
    ) : (
      <p role="status">جارٍ تحميل حسابات العملاء…</p>
    );
  const term = normalizeTerm(debtQuery);
  const debts = data.debts.filter(
    (row) =>
      (filter === 'all' || row.status === filter) &&
      (!debtCustomer || row.customerId === debtCustomer) &&
      (!dates.from || row.day >= dates.from) &&
      (!dates.to || row.day <= dates.to) &&
      normalizeTerm(row.customerName + ' ' + row.reference).includes(term),
  );
  const debtIndex = pageOf(debtPage, debts.length);
  const visibleDebts = debts.slice(debtIndex * pageSize, (debtIndex + 1) * pageSize);
  const collect = visibleDebts.find((d) => d.id === collectId && d.balance > 0);
  const payer = data.customers.find((row) => row.id === collect?.customerId);
  const scopedCustomer = data.customers.find((row) => row.id === debtCustomer);
  const rows = statement?.customer.id === customerId ? (statement?.rows ?? []) : [];
  const statementIndex = pageOf(statementPage, rows.length, statementSize);
  const end = rows.length - statementIndex * statementSize;
  const currentRows = rows.slice(Math.max(0, end - statementSize), end).reverse();
  const canPay = data.canReceivePayment && !syncing;
  const goToCustomer = (id: string) => {
    if (busy) return;
    setLinked('');
    setQuery('');
    setBalanceFilter('all');
    setListPage(Math.floor(data.customers.findIndex((row) => row.id === id) / pageSize));
    setSelected(id);
    setStatementPage(0);
    setCollectId('');
    setView('customers');
  };
  const setDebtFilter = (next: string) => {
    setCollectId('');
    setFilter(next);
    setDebtPage(0);
  };
  const openPayment = (id: string) => {
    const unpaid = data.debts.filter((row) => row.customerId === id && row.balance > 0);
    setDebtCustomer(id);
    setFilter('all');
    setDebtQuery('');
    setDates({ from: '', to: '' });
    setDebtPage(0);
    setView('debts');
    setCollectId(unpaid.length === 1 ? unpaid[0].id : '');
  };
  const metrics: MetricItem[] = [
    { label: 'عدد العملاء', value: number(data.customers.length), icon: Users, tone: 'teal' },
    {
      label: 'عملاء عليهم ديون',
      value: number(data.customers.filter((c) => c.balance > 0).length),
      icon: UserRound,
      tone: 'blue',
    },
    {
      label: 'المدفوع من الفواتير الآجلة',
      value: money(data.customers.reduce((s, c) => s + c.paid, 0)),
      icon: CircleDollarSign,
      tone: 'green',
    },
    { label: 'إجمالي الديون المتبقية', value: money(data.balance), icon: Clock3, tone: 'orange' },
  ];
  const list = (
    <div className="account-main account-grid">
      <section className="ui-card account-panel">
        <div className="account-toolbar">
          <SearchBox
            value={query}
            label="ابحث باسم العميل أو الهاتف"
            onChange={(v) => {
              setLinked('');
              setQuery(v);
              setListPage(0);
              setStatementPage(0);
            }}
          />
          <AccountSwitch
            label="رصيد العميل"
            value={balanceFilter}
            choices={[
              { id: 'all', label: 'كل العملاء' },
              { id: 'due', label: 'عليهم ديون' },
            ]}
            onChange={(v) => {
              setLinked('');
              setBalanceFilter(v);
              setListPage(0);
              setStatementPage(0);
            }}
          />
        </div>
        {visible.length ? (
          <div className="special-table-wrap">
            <table className="ui-table pharmacy-mobile-table">
              <thead>
                <tr>
                  <th>العميل</th>
                  <th>عدد الفواتير</th>
                  <th>إجمالي الآجل</th>
                  <th>المدفوع</th>
                  <th>المتبقي</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const choose = () => {
                    setSelected(row.id);
                    setLinked('');
                    setStatementPage(0);
                  };
                  return (
                    <tr key={row.id} aria-selected={row.id === customerId} onClick={choose}>
                      <td data-label="العميل">
                        <button type="button" className="text-button" onClick={choose}>
                          {row.name}
                        </button>
                        <small>{row.phone ? <bdi>{row.phone}</bdi> : 'بدون رقم هاتف'}</small>
                      </td>
                      <td data-label="عدد الفواتير">{number(counts.get(row.id)?.all ?? 0)}</td>
                      <td data-label="إجمالي الآجل">{number(row.creditTotal)}</td>
                      <td data-label="المدفوع">{number(row.paid)}</td>
                      <td data-label="المتبقي">
                        <Balance amount={row.balance} paidLabel="مسدّد" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>{query ? 'لا توجد نتائج مطابقة.' : 'لا يوجد عملاء ضمن هذا الاختيار.'}</Empty>
        )}
        <PharmacyPagination
          page={listIndex}
          pageSize={pageSize}
          total={customers.length}
          onChange={(v) => {
            setLinked('');
            setListPage(v);
            setStatementPage(0);
          }}
        />
        <small>المبالغ بالدينار العراقي</small>
      </section>
      <section className="ui-card account-panel" aria-label="تفاصيل العميل">
        {customer ? (
          <>
            <AccountHeading
              icon={UserRound}
              title={customer.name}
              sub={customer.phone && <bdi>{customer.phone}</bdi>}
            >
              <span className={'special-badge' + (customer.balance > 0 ? ' warn' : '')}>
                فواتير غير مسدّدة · {number(counts.get(customer.id)?.open ?? 0)}
              </span>
            </AccountHeading>
            <div className="pharmacy-record-balances">
              <span>
                إجمالي الآجل<strong>{money(customer.creditTotal)}</strong>
              </span>
              <span>
                صافي المدفوع<strong>{money(customer.paid)}</strong>
              </span>
              <span>
                المتبقي عليه<strong>{money(customer.balance)}</strong>
              </span>
            </div>
            <h3 className="account-subtitle">
              <BookOpenText size={17} />
              كشف الحساب<small>بالدينار العراقي</small>
            </h3>
            {statementError ? (
              <p role="alert" className="ui-error">
                {statementError}
              </p>
            ) : statement?.customer.id !== customer.id ? (
              <p role="status">جارٍ تحميل كشف الحساب…</p>
            ) : rows.length ? (
              <>
                <div
                  className="special-table-wrap"
                  role="region"
                  tabIndex={0}
                  aria-label="حركات كشف الحساب"
                >
                  <StatementTable
                    rows={currentRows}
                    onPrint={(row) => setPrinting({ ...row, customerName: customer.name })}
                  />
                </div>
                <PharmacyPagination
                  page={statementIndex}
                  pageSize={statementSize}
                  total={rows.length}
                  onChange={setStatementPage}
                />
              </>
            ) : (
              <Empty>لا توجد فواتير أو حركات لهذا العميل.</Empty>
            )}
            <div className="account-actions">
              {canPay && customer.balance > 0 && (
                <button
                  type="button"
                  className="ui-button"
                  onClick={() => openPayment(customer.id)}
                >
                  <Wallet size={16} />
                  استلام دفعة
                </button>
              )}
              <button
                type="button"
                className="ui-button secondary"
                disabled={!rows.length || !!statementError}
                onClick={() => setPrinting('statement')}
              >
                <Printer size={16} />
                طباعة الكشف
              </button>
            </div>
          </>
        ) : (
          <Empty>
            {linked ? 'لا يوجد عميل بهذا المعرّف في الفرع الحالي.' : 'اختر عميلاً لعرض كشف حسابه.'}
          </Empty>
        )}
      </section>
    </div>
  );
  const debtList = (
    <div className="account-main account-grid">
      <section className="ui-card account-panel" inert={busy}>
        <div className="account-toolbar">
          <SearchBox
            label="اسم العميل أو رقم الفاتورة"
            value={debtQuery}
            onChange={(v) => {
              setDebtQuery(v);
              setDebtPage(0);
              setCollectId('');
            }}
          />
          <AccountSwitch
            label="حالة السداد"
            value={filter}
            choices={[
              { id: 'all', label: 'الكل' },
              ...Object.entries(states).map(([id, label]) => ({ id, label })),
            ]}
            onChange={setDebtFilter}
          />
          <FilterMenu
            active={!!dates.from || !!dates.to}
            onOpen={() => setDraft(dates)}
            onReset={() => {
              setDates({ from: '', to: '' });
              setDebtFilter(filter);
            }}
            onApply={() => {
              setDates(draft);
              setDebtFilter(filter);
            }}
          >
            <label className="field">
              من تاريخ
              <input
                type="date"
                max={draft.to || undefined}
                value={draft.from}
                onChange={(e) => setDraft({ ...draft, from: e.target.value })}
              />
            </label>
            <label className="field">
              إلى تاريخ
              <input
                type="date"
                min={draft.from || undefined}
                value={draft.to}
                onChange={(e) => setDraft({ ...draft, to: e.target.value })}
              />
            </label>
          </FilterMenu>
        </div>
        {scopedCustomer && (
          <button
            type="button"
            className="ui-button secondary account-scope"
            onClick={() => {
              setDebtCustomer('');
              setDebtFilter(filter);
            }}
          >
            {scopedCustomer.name}
            <X size={16} />
            عرض كل العملاء
          </button>
        )}
        {visibleDebts.length ? (
          <div
            className="special-table-wrap"
            role="region"
            aria-label="قائمة فواتير الديون"
            tabIndex={0}
          >
            <table className="ui-table pharmacy-mobile-table" role="table">
              <thead>
                <tr>
                  <th>العميل</th>
                  <th>الفاتورة</th>
                  <th>الإجمالي</th>
                  <th>المدفوع</th>
                  <th>المتبقي</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {visibleDebts.map((row) => {
                  const payable = canPay && row.balance > 0;
                  return (
                    <tr
                      key={row.id}
                      aria-selected={collectId === row.id}
                      onClick={() => payable && setCollectId(row.id)}
                    >
                      <td data-label="العميل">
                        <button
                          type="button"
                          className="text-button"
                          onClick={(e) => {
                            e.stopPropagation();
                            goToCustomer(row.customerId);
                          }}
                        >
                          {row.customerName}
                        </button>
                      </td>
                      <td data-label="الفاتورة">
                        {payable ? (
                          <button
                            type="button"
                            className="text-button"
                            aria-label={'استلام دفعة على الفاتورة ' + row.reference}
                            onClick={() => setCollectId(row.id)}
                          >
                            <bdi>{row.reference}</bdi>
                          </button>
                        ) : (
                          <bdi>{row.reference}</bdi>
                        )}
                        <small>{date(row.day)}</small>
                      </td>
                      <td data-label="المبلغ الأصلي">
                        {money(row.total)}
                        {row.returnedTotal > 0 && <small>المرتجع {money(row.returnedTotal)}</small>}
                      </td>
                      <td data-label="المدفوع">{money(row.paid)}</td>
                      <td data-label="المتبقي">
                        <strong>{money(row.balance)}</strong>
                      </td>
                      <td data-label="الحالة">
                        <span
                          className={
                            'special-badge ' +
                            (row.status === 'open'
                              ? 'account-open'
                              : row.status === 'partial'
                                ? 'warn'
                                : '')
                          }
                        >
                          {states[row.status]}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>لا توجد فواتير آجلة ضمن هذا الفلتر.</Empty>
        )}
        <PharmacyPagination
          page={debtIndex}
          pageSize={pageSize}
          total={debts.length}
          onChange={(v) => {
            setDebtPage(v);
            setCollectId('');
          }}
        />
      </section>
      <aside className="ui-card account-panel">
        {collect && payer && canPay ? (
          <CustomerPayment
            key={collect.id}
            base={base}
            debt={collect}
            customer={payer}
            busy={busy}
            onBusy={(value) => {
              setBusy(value);
              onPending?.(value);
            }}
            onBack={() => goToCustomer(collect.customerId)}
            onClose={() => setCollectId('')}
            onSaved={(receipt, print) => {
              setCollectId('');
              setSaved(receipt);
              setSyncing(true);
              setStatement(undefined);
              if (print) setPrinting(receipt);
              setReload((k) => k + 1);
              void refresh().catch(() => {});
            }}
          />
        ) : syncing ? (
          <p role="status">جارٍ تحديث الأرصدة…</p>
        ) : (
          <Empty>
            {canPay
              ? 'اختر رقم الفاتورة لاستلام دفعة، أو اسم العميل لعرض كشف حسابه.'
              : 'اختر اسم العميل لعرض كشف حسابه.'}
          </Empty>
        )}
      </aside>
    </div>
  );

  return (
    <div className="pharmacy-workspace-tabs pharmacy-account-workspace">
      {canAdd && (
        <div className="pharmacy-head-actions">
          <button type="button" className="ui-button" disabled={busy} onClick={onAdd}>
            <Plus size={18} />
            إضافة عميل
          </button>
        </div>
      )}
      <SettingsTabs
        label="أقسام العملاء والديون"
        value={view}
        activeOnly
        onChange={(next) => {
          if (!busy && next !== view) {
            setView(next);
            setCollectId('');
            setDebtCustomer('');
          }
        }}
        tabs={[
          { id: 'customers', label: 'العملاء', icon: <UserRound size={18} />, content: list },
          { id: 'debts', label: 'الديون', icon: <Wallet size={18} />, content: debtList },
        ].map((tab) => ({
          ...tab,
          content: (
            <>
              {error && (
                <p className="ui-error" role="alert">
                  {error}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setReload((v) => v + 1)}
                  >
                    إعادة المحاولة
                  </button>
                </p>
              )}
              {saved && (
                <div className="special-notice actions">
                  <span role="status">
                    تم استلام دفعة {money(saved.amount)} على الفاتورة <bdi>{saved.reference}</bdi>.
                  </span>
                  <button
                    className="ui-button secondary"
                    type="button"
                    onClick={() => setPrinting(saved)}
                  >
                    <Printer size={16} />
                    طباعة وصل الاستلام
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="إخفاء التنبيه"
                    onClick={() => setSaved(undefined)}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              <MetricCards items={metrics} />
              {tab.content}
            </>
          ),
        }))}
      />
      {printing && (
        <AccountPrint onDone={() => setPrinting(undefined)}>
          {logo && <img src={logo} alt="" className="pharmacy-invoice-logo" />}
          <h1>{printing === 'statement' ? 'كشف حساب العميل' : 'وصل استلام دفعة'}</h1>
          <p>{branchName}</p>
          {printing === 'statement' ? (
            <>
              <h2>{customer?.name}</h2>
              <p>المبالغ بالدينار العراقي</p>
              <StatementTable rows={rows} />
              {customer && <strong>المتبقي عليه {money(customer.balance)}</strong>}
            </>
          ) : (
            <>
              <p>العميل {printing.customerName}</p>
              <p>
                الفاتورة <bdi>{printing.reference}</bdi>
              </p>
              <p>
                رقم الوصل <bdi>{printing.id}</bdi>
              </p>
              <p>تاريخ الاستلام {date(printing.day)}</p>
              <p>طريقة الدفع {methodLabel(printing.method)}</p>
              <h2>المبلغ المقبوض {money(printing.amount)}</h2>
            </>
          )}
        </AccountPrint>
      )}
    </div>
  );
}
