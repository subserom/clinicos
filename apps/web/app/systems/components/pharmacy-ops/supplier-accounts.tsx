'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  BookOpenText,
  Clock3,
  Pencil,
  Phone,
  Printer,
  ReceiptText,
  Truck,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  SpecialistContact,
  SpecialistInvoice,
} from '../../../../../../packages/contracts/src/specialist';
import {
  invoiceBalance,
  invoiceNet,
  invoicePaid,
} from '../../../../../../packages/contracts/src/pharmacy-operations';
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
import { MetricCards, FilterMenu } from './controls';
import { PharmacyPagination } from './pagination';

type LedgerRow = {
  id: string;
  type: 'purchase' | 'payment' | 'return' | 'refund';
  reference: string;
  day: string;
  delta: number;
  balance: number;
};
const labels = {
  purchase: 'فاتورة شراء',
  payment: 'دفعة',
  return: 'مرتجع',
  refund: 'استرداد من المورد',
};
type Account = {
  contact: SpecialistContact;
  invoices: SpecialistInvoice[];
  total: number;
  paid: number;
  due: number;
};
type Props = {
  base: string;
  invoices: SpecialistInvoice[];
  suppliers: SpecialistContact[];
  initialLedger: boolean;
  selectedId: string;
  onSelect: (id: string) => void;
  onEdit: (value: SpecialistContact) => void;
  onPreview: (invoice: SpecialistInvoice) => void;
  onReceipt: (invoice: SpecialistInvoice) => void;
};

function statement(rows: LedgerRow[]) {
  return (
    <table className="ui-table">
      <thead>
        <tr>
          <th>التاريخ</th>
          <th>العملية</th>
          <th>الفاتورة</th>
          <th>التغيّر</th>
          <th>الرصيد</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td>{date(row.day)}</td>
            <td>{labels[row.type]}</td>
            <td>
              <bdi>{row.reference}</bdi>
            </td>
            <td>{number(row.delta)}</td>
            <td>{number(row.balance)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SupplierDetail({
  account,
  base,
  onEdit,
  onPreview,
  onReceipt,
  mode,
  onMode,
}: Pick<Props, 'base' | 'onEdit' | 'onPreview' | 'onReceipt'> & {
  account: Account;
  mode: string;
  onMode: (value: string) => void;
}) {
  const { contact, invoices, due } = account;
  const [ledger, setLedger] = useState<LedgerRow[]>();
  const [error, setError] = useState('');
  const [printing, setPrinting] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const [paymentId, setPaymentId] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    void api(base + '/suppliers/' + contact.id + '/statement', undefined, 'GET', controller.signal)
      .then((result: LedgerRow[]) => {
        if (!controller.signal.aborted) setLedger(result);
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) {
          setError(failure.message);
          setLedger(undefined);
        }
      });
    return () => controller.abort();
  }, [base, contact.id, invoices]);
  const open = invoices.filter((i) => invoiceBalance(i) > 0);
  const pay = open.length === 1 ? open[0] : open.find((i) => i.id === paymentId);
  const isLedger = mode === 'ledger';
  const pageSize = 5;
  const count = isLedger ? (ledger?.length ?? 0) : invoices.length;
  const current = pageOf(page, count, pageSize);
  const start = current * pageSize;
  const visible = ledger?.slice(Math.max(0, count - start - pageSize), count - start).reverse();
  return (
    <>
      <AccountHeading
        icon={Truck}
        title={contact.name}
        sub={[contact.supplierType, contact.address].filter(Boolean).join(' · ')}
      >
        <button
          type="button"
          className="ui-button secondary account-edit"
          aria-label="تعديل بيانات المورد"
          onClick={() => onEdit(contact)}
        >
          <Pencil size={15} />
          تعديل
        </button>
      </AccountHeading>
      <div className="account-fields">
        {contact.representative && (
          <div>
            <UserRound size={16} />
            مسؤول التواصل<strong>{contact.representative}</strong>
          </div>
        )}
        {contact.phone && (
          <div>
            <Phone size={16} />
            رقم الهاتف
            <strong>
              <bdi>{contact.phone}</bdi>
            </strong>
          </div>
        )}
        {contact.alternatePhone && (
          <div>
            <Phone size={16} />
            هاتف إضافي
            <strong>
              <bdi>{contact.alternatePhone}</bdi>
            </strong>
          </div>
        )}
        {contact.notes && <p>{contact.notes}</p>}
      </div>
      <div className="account-balance">
        المستحق للمورد<strong>{money(due)}</strong>
      </div>
      <AccountSwitch
        choices={[
          { id: 'invoices', label: 'فواتيره', icon: ReceiptText },
          { id: 'ledger', label: 'كشف الحساب', icon: BookOpenText },
        ]}
        label="عرض حساب المورد"
        value={mode}
        onChange={(v) => {
          onMode(v);
          setPage(0);
          setExpanded(false);
        }}
      />
      {error && (
        <p role="alert" className="ui-error">
          {error}
        </p>
      )}
      <div key={mode} className="account-slice" data-index={isLedger ? 1 : 0}>
        {isLedger ? (
          !ledger ? (
            !error && <p role="status">جارٍ تحميل كشف الحساب…</p>
          ) : ledger.length ? (
            <div
              className="special-table-wrap"
              role="region"
              aria-label="كشف حساب المورد بالدينار العراقي"
            >
              {statement(expanded ? ledger : (visible ?? []))}
            </div>
          ) : (
            <Empty>لا توجد معاملات مسجلة.</Empty>
          )
        ) : invoices.length ? (
          <div
            className="special-table-wrap"
            role="region"
            aria-label="فواتير المورد بالدينار العراقي"
          >
            <table className="ui-table">
              <thead>
                <tr>
                  <th>الفاتورة</th>
                  <th>التاريخ</th>
                  <th>الصافي</th>
                  <th>المتبقي</th>
                </tr>
              </thead>
              <tbody>
                {invoices.slice(start, start + pageSize).map((invoice) => (
                  <tr key={invoice.id}>
                    <td>
                      <button
                        type="button"
                        className="text-button"
                        title="معاينة وطباعة"
                        onClick={() => onPreview(invoice)}
                      >
                        <bdi>{invoice.reference}</bdi>
                      </button>
                    </td>
                    <td>{date(invoice.day)}</td>
                    <td>{number(invoiceNet(invoice))}</td>
                    <td>
                      <Balance amount={invoiceBalance(invoice)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>لا توجد فواتير لهذا المورد.</Empty>
        )}
        {!expanded && (
          <PharmacyPagination page={current} pageSize={pageSize} total={count} onChange={setPage} />
        )}
      </div>
      {!isLedger && open.length > 1 && (
        <label className="field">
          الفاتورة المطلوب تسديدها
          <select value={pay?.id ?? ''} onChange={(e) => setPaymentId(e.target.value)}>
            <option value="">اختر الفاتورة</option>
            {open.map((invoice) => (
              <option key={invoice.id} value={invoice.id}>
                {invoice.reference} · {money(invoiceBalance(invoice))}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="account-actions">
        {!isLedger && open.length > 0 && (
          <button
            className="ui-button"
            type="button"
            disabled={!pay}
            onClick={() => pay && onReceipt(pay)}
          >
            <Wallet size={17} />
            تسجيل دفعة
          </button>
        )}
        {isLedger && count > pageSize && (
          <button type="button" className="ui-button" onClick={() => setExpanded(!expanded)}>
            <BookOpenText size={17} />
            {expanded ? 'العودة للصفحات' : 'عرض الكشف الكامل'}
          </button>
        )}
        <button
          type="button"
          className="ui-button secondary"
          aria-label="طباعة كشف المورد"
          disabled={!ledger}
          onClick={() => setPrinting(true)}
        >
          <Printer size={16} />
          طباعة الكشف
        </button>
      </div>
      {printing && ledger && (
        <AccountPrint onDone={() => setPrinting(false)}>
          <h1>كشف حساب {contact.name}</h1>
          <p>المبالغ بالدينار العراقي</p>
          {statement(ledger)}
          <strong>إجمالي المستحق {money(due)}</strong>
        </AccountPrint>
      )}
    </>
  );
}

export function SupplierAccounts({
  base,
  invoices,
  suppliers,
  selectedId,
  initialLedger,
  onSelect,
  onEdit,
  onReceipt,
  onPreview,
}: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [draftFilter, setDraftFilter] = useState('all');
  const [mode, setMode] = useState(initialLedger ? 'ledger' : 'invoices');
  const [page, setPage] = useState(() =>
    Math.max(0, Math.floor(suppliers.findIndex((row) => row.id === selectedId) / 10)),
  );
  const accounts = useMemo(() => {
    const bySupplier = new Map<string, Account>();
    for (const contact of suppliers)
      bySupplier.set(contact.id, { contact, invoices: [], paid: 0, total: 0, due: 0 });
    for (const invoice of invoices) {
      const row = bySupplier.get(invoice.contactId ?? '');
      if (row) {
        row.invoices.push(invoice);
        row.paid += invoicePaid(invoice);
        row.total += invoiceNet(invoice);
        row.due += invoiceBalance(invoice);
      }
    }
    return [...bySupplier.values()];
  }, [suppliers, invoices]);
  const term = normalizeTerm(query),
    digits = phoneDigits(query);
  const filtered = accounts.filter(
    ({ contact, due }) =>
      (filter === 'all' || (filter === 'due' ? due > 0 : due === 0)) &&
      (normalizeTerm(contact.name).includes(term) ||
        (digits &&
          [contact.phone, contact.alternatePhone].some(
            (t) => t && phoneDigits(t).includes(digits),
          ))),
  );
  const current = pageOf(page, filtered.length);
  const visible = filtered.slice(current * 10, current * 10 + 10);
  const selected = visible.find((a) => a.contact.id === selectedId) ?? visible[0];
  return (
    <>
      <MetricCards
        items={[
          { label: 'عدد الموردين', value: number(filtered.length), icon: Truck, tone: 'teal' },
          {
            label: 'موردون لهم مستحقات',
            value: number(filtered.filter((row) => row.due > 0).length),
            icon: Users,
            tone: 'orange',
          },
          {
            label: 'المدفوع',
            value: money(filtered.reduce((sum, row) => sum + row.paid, 0)),
            icon: Wallet,
            tone: 'green',
          },
          {
            label: 'المستحق للموردين',
            value: money(filtered.reduce((sum, row) => sum + row.due, 0)),
            icon: Clock3,
            tone: 'orange',
          },
        ]}
      />
      <div className="account-main account-grid purchase-grid">
        <section className="ui-card account-panel">
          <div className="account-toolbar">
            <SearchBox
              label="البحث عن مورد بالاسم أو الهاتف"
              value={query}
              onChange={(v) => {
                setQuery(v);
                setPage(0);
              }}
            />
            <FilterMenu
              active={filter !== 'all'}
              onOpen={() => setDraftFilter(filter)}
              onApply={() => {
                setFilter(draftFilter);
                setPage(0);
              }}
              onReset={() => {
                setFilter('all');
                setPage(0);
              }}
            >
              <label className="field">
                رصيد المورد
                <select value={draftFilter} onChange={(e) => setDraftFilter(e.target.value)}>
                  <option value="all">كل الموردين</option>
                  <option value="due">لهم مستحقات</option>
                  <option value="paid">مسدّدون</option>
                </select>
              </label>
            </FilterMenu>
          </div>
          {visible.length ? (
            <div className="special-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>المورد</th>
                    <th>الفواتير</th>
                    <th>المشتريات (د.ع)</th>
                    <th>المدفوع</th>
                    <th>المتبقي</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map(({ contact, invoices, total, paid, due }) => (
                    <tr
                      key={contact.id}
                      aria-selected={selected?.contact.id === contact.id}
                      onClick={() => onSelect(contact.id)}
                    >
                      <td>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => onSelect(contact.id)}
                        >
                          {contact.name}
                        </button>
                        <small>
                          <bdi>{contact.phone}</bdi>
                        </small>
                      </td>
                      <td>{number(invoices.length)}</td>
                      <td>{number(total)}</td>
                      <td>{number(paid)}</td>
                      <td>
                        <Balance amount={due} paidLabel="مسدّد" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>لا يوجد موردون مطابقون.</Empty>
          )}
          <PharmacyPagination
            page={current}
            pageSize={10}
            total={filtered.length}
            onChange={setPage}
          />
        </section>
        <aside className="ui-card account-panel">
          {selected ? (
            <SupplierDetail
              key={selected.contact.id}
              account={selected}
              base={base}
              mode={mode}
              onMode={setMode}
              onEdit={onEdit}
              onPreview={onPreview}
              onReceipt={onReceipt}
            />
          ) : (
            <Empty>اختر مورداً لعرض فواتيره وكشف حسابه.</Empty>
          )}
        </aside>
      </div>
    </>
  );
}
