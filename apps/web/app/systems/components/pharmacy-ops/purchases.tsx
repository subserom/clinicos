'use client';

import { useEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { ClipboardList, Truck, Undo2, Wallet } from 'lucide-react';
import type {
  SpecialistContact,
  SpecialistData,
  SpecialistInvoice,
  SpecialistProduct,
  purchaseSchema,
} from '../../../../../../packages/contracts/src/specialist';
import {
  invoiceBalance,
  invoiceNet,
  invoicePaid,
  type PharmacyDraft,
} from '../../../../../../packages/contracts/src/pharmacy-operations';
import { baghdadDay } from '../../../../../../packages/config/src/clinic-time';
import SettingsTabs from '../../../components/ui/settings-tabs';
import {
  api,
  date,
  Empty,
  EntryDialog,
  ExportButton,
  InvoiceList,
  InvoicePreview,
  money,
  number,
  PrintDocument,
  SearchBox,
  Stats,
  type Field,
} from '../shared';
import { PharmacyPagination } from './pagination';

type PurchasePayload = Omit<z.input<typeof purchaseSchema>, 'requestKey' | 'draft'>;
type PurchaseDraft = PharmacyDraft<PurchasePayload>;

const paymentOptions = [
  { value: 'cash', label: 'نقداً' },
  { value: 'card', label: 'بطاقة' },
  { value: 'transfer', label: 'تحويل' },
];

export function PurchaseEditor({
  products,
  suppliers,
  base,
  initial,
  onClose,
  onDone,
  onDraft,
}: {
  products: SpecialistProduct[];
  suppliers: SpecialistContact[];
  base: string;
  initial?: PurchaseDraft;
  onClose: () => void;
  onDone: () => Promise<void>;
  onDraft: (draft: PurchaseDraft) => void;
}) {
  type Line = PurchasePayload['lines'][number];
  const [lines, setLines] = useState<{ id: number; line: Line }[]>(() =>
    (
      initial?.payload.lines || [
        {
          productId: products[0]?.id || '',
          version: products[0]?.version,
          batch: '',
          expiresOn: '',
          unit: products[0]?.unit as Line['unit'],
          quantity: 1,
          unitCost: 0,
        },
      ]
    ).map((line, id) => ({ id, line })),
  );
  const nextId = useRef(lines.length);
  const ref = useRef<{ id: string; version?: number } | null>(
    initial ? { id: initial.id, version: initial.version } : null,
  );
  const [discount, setDiscount] = useState(initial?.payload.discount || 0);
  const [message, setMessage] = useState('');
  const [productSearches, setProductSearches] = useState<Record<number, string>>({});
  const activeProducts = products.filter((product) => product.active !== false);
  const gross = (line: Line) => {
    const product = products.find((row) => row.id === line.productId);
    const factor = product?.units?.find((unit) => unit.label === line.unit)?.factor || 1;
    return line.quantity * line.unitCost * factor;
  };
  const subtotal = lines.reduce((sum, { line }) => sum + gross(line), 0);
  const lineDiscount = lines.reduce((sum, { line }) => sum + (line.discount || 0), 0);
  const update = (id: number, patch: Partial<Line>) =>
    setLines((rows) =>
      rows.map((item) => (item.id === id ? { ...item, line: { ...item.line, ...patch } } : item)),
    );
  const payload = (values: Record<string, string>): PurchasePayload => ({
    contactId: values.contactId,
    day: values.day,
    receivedOn: values.receivedOn || undefined,
    supplierReference: values.supplierReference || undefined,
    notes: values.notes || undefined,
    discount,
    paid: Number(values.paid),
    method: values.method as PurchasePayload['method'],
    lines: lines.map((row) => row.line),
  });

  return (
    <EntryDialog
      title={initial ? 'تعديل مسودة شراء' : 'فاتورة شراء جديدة'}
      className="pharmacy-purchase-editor"
      saveLabel="اعتماد الاستلام"
      fields={[
        {
          name: 'contactId',
          label: 'المورد',
          value: initial?.payload.contactId,
          options: suppliers.map(({ id, name }) => ({ value: id, label: name })),
        },
        {
          name: 'supplierReference',
          label: 'رقم فاتورة المورد',
          value: initial?.payload.supplierReference,
          required: false,
        },
        {
          name: 'day',
          label: 'تاريخ الشراء',
          type: 'date',
          value: initial?.payload.day || baghdadDay(),
        },
        {
          name: 'receivedOn',
          label: 'تاريخ الاستلام',
          type: 'date',
          value: initial?.payload.receivedOn,
          required: false,
        },
        { name: 'paid', label: 'المدفوع (د.ع)', type: 'number', value: initial?.payload.paid || 0 },
        {
          name: 'method',
          label: 'طريقة الدفع',
          value: initial?.payload.method || 'cash',
          options: paymentOptions,
        },
        { name: 'notes', label: 'الملاحظات', value: initial?.payload.notes, required: false },
      ]}
      onClose={onClose}
      onSave={async (values, requestKey) => {
        const draft = ref.current?.version === undefined ? undefined : ref.current;
        await api(base + '/purchases', { ...payload(values), requestKey, draft });
        await onDone();
      }}
      onDraft={async (values) => {
        ref.current ??= { id: crypto.randomUUID() };
        const saved: PurchaseDraft = await api(base + '/operations/drafts/purchase', {
          ...ref.current,
          payload: payload(values),
        });
        ref.current = { id: saved.id, version: saved.version };
        onDraft(saved);
        setMessage('تم حفظ مسودة الشراء.');
      }}
    >
      <div className="full special-purchase-lines">
        {lines.map(({ id, line }, index) => {
          const product = products.find((row) => row.id === line.productId);
          const units = product
            ? [{ label: product.unit, factor: 1 }, ...(product.units || [])]
            : [];
          const search = (productSearches[id] || '').trim().toLowerCase();
          const matches = activeProducts.filter(
            (row) =>
              row.id === line.productId ||
              [row.name, row.scientificName, row.barcode].some((value) =>
                value.toLowerCase().includes(search),
              ),
          );
          const factor = units.find((unit) => unit.label === line.unit)?.factor || 1;
          return (
            <fieldset key={id}>
              <legend>تشغيلة {number(index + 1)}</legend>
              <SearchBox
                value={productSearches[id] || ''}
                onChange={(value) => setProductSearches((old) => ({ ...old, [id]: value }))}
                label={`ابحث عن دواء أو باركود — تشغيلة ${number(index + 1)}`}
              />
              <label>
                الصنف
                <select
                  required
                  value={line.productId}
                  onChange={(e) => {
                    const next = activeProducts.find((row) => row.id === e.target.value);
                    update(id, {
                      productId: e.target.value,
                      version: next?.version,
                      unit: next?.unit as Line['unit'],
                    });
                  }}
                >
                  {!activeProducts.some((row) => row.id === line.productId) && (
                    <option value={line.productId}>اختر صنفًا متاحًا</option>
                  )}
                  {matches.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name} — {row.barcode}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                وحدة الشراء
                <select
                  value={line.unit || product?.unit || ''}
                  onChange={(e) => update(id, { unit: e.target.value as Line['unit'] })}
                >
                  {units.map((unit) => (
                    <option key={unit.label} value={unit.label}>
                      {unit.label} = {number(unit.factor)} {product?.unit}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                رقم التشغيلة
                <input
                  dir="auto"
                  value={line.batch}
                  minLength={2}
                  maxLength={160}
                  required
                  onChange={(e) => update(id, { batch: e.target.value })}
                />
              </label>
              <label>
                تاريخ الصلاحية
                <input
                  type="date"
                  value={line.expiresOn}
                  min={baghdadDay()}
                  required
                  onChange={(e) => update(id, { expiresOn: e.target.value })}
                />
              </label>
              <label>
                الكمية
                <input
                  type="number"
                  value={line.quantity}
                  min={1}
                  max={100000}
                  required
                  onChange={(e) => update(id, { quantity: Number(e.target.value) })}
                />
              </label>
              <label>
                تكلفة {product?.unit || 'الوحدة الأساسية'} الواحدة (د.ع)
                <input
                  type="number"
                  value={line.unitCost}
                  min={0}
                  max={1000000000}
                  required
                  onChange={(e) => update(id, { unitCost: Number(e.target.value) })}
                />
                {factor > 1 && (
                  <small>
                    تكلفة {line.unit} بـ{number(factor)} {product?.unit} ={' '}
                    {money(line.unitCost * factor)}
                  </small>
                )}
              </label>
              <label>
                الكمية المجانية
                <input
                  type="number"
                  value={line.bonus || 0}
                  min={0}
                  max={100000}
                  onChange={(e) => update(id, { bonus: Number(e.target.value) })}
                />
              </label>
              <label>
                خصم السطر (د.ع)
                <input
                  type="number"
                  value={line.discount || 0}
                  min={0}
                  max={gross(line)}
                  onChange={(e) => update(id, { discount: Number(e.target.value) })}
                />
              </label>
              <p>بعد خصم السطر {money(gross(line) - (line.discount || 0))}</p>
              {product?.version !== line.version && (
                <button
                  type="button"
                  className="ui-button secondary"
                  onClick={() =>
                    update(id, { version: product?.version, unit: product?.unit as Line['unit'] })
                  }
                >
                  مراجعة الوحدة بعد تحديث الصنف
                </button>
              )}
              {lines.length > 1 && (
                <button
                  type="button"
                  className="ui-button secondary"
                  onClick={() => setLines((rows) => rows.filter((row) => row.id !== id))}
                >
                  حذف السطر
                </button>
              )}
            </fieldset>
          );
        })}
        <button
          className="ui-button secondary"
          type="button"
          disabled={!activeProducts.length || lines.length >= 100}
          onClick={() => {
            const product = activeProducts[0];
            setLines([
              ...lines,
              {
                id: nextId.current++,
                line: {
                  productId: product.id,
                  version: product.version,
                  unit: product.unit as Line['unit'],
                  batch: '',
                  expiresOn: '',
                  quantity: 1,
                  unitCost: 0,
                },
              },
            ]);
          }}
        >
          إضافة تشغيلة
        </button>
      </div>
      <div className="full control-stack">
        <label className="field">
          خصم الفاتورة (د.ع)
          <input
            type="number"
            min={0}
            max={Math.max(0, subtotal - lineDiscount)}
            value={discount}
            onChange={(e) => setDiscount(Number(e.target.value))}
          />
        </label>
        <p>
          قبل الخصم {money(subtotal)} · الخصومات {money(lineDiscount + discount)} · الصافي{' '}
          {money(subtotal - lineDiscount - discount)}
        </p>
        {message && <p role="status">{message}</p>}
      </div>
    </EntryDialog>
  );
}
const supplierFields = (supplier?: SpecialistContact): Field[] => [
  { name: 'name', label: 'اسم المورد', value: supplier?.name },
  { name: 'phone', label: 'الهاتف', value: supplier?.phone, required: false },
  {
    name: 'representative',
    label: 'مسؤول التواصل',
    value: supplier?.representative,
    required: false,
  },
  { name: 'alternatePhone', label: 'هاتف إضافي', value: supplier?.alternatePhone, required: false },
  { name: 'address', label: 'العنوان', value: supplier?.address, required: false },
  { name: 'supplierType', label: 'نوع المورد', value: supplier?.supplierType, required: false },
  { name: 'notes', label: 'الملاحظات', value: supplier?.notes, required: false },
];

export function PharmacyPurchases({
  data,
  base,
  refresh,
  onReceipt,
  returns,
  pane,
  onPane,
  newPurchase,
  onPurchaseClosed,
}: {
  data: SpecialistData;
  base: string;
  refresh: () => Promise<void>;
  onReceipt: (invoice: SpecialistInvoice) => void;
  returns: React.ReactNode;
  pane: string;
  onPane: (id: string) => void;
  newPurchase: boolean;
  onPurchaseClosed: () => void;
}) {
  const [search, setSearch] = useState('');
  const [payment, setPayment] = useState('all');
  const [selectedInvoiceId, selectInvoice] = useState('');
  const [printingInvoice, setPrintingInvoice] = useState(false);
  const [page, setPage] = useState(0);
  const [drafts, setDrafts] = useState<PurchaseDraft[]>([]);
  const [activeDraft, editDraft] = useState<PurchaseDraft>();
  const [newSupplier, addSupplier] = useState(false);
  const [editing, setEditing] = useState<SpecialistContact>();
  const [selectedSupplier, setSupplier] = useState('');
  const [error, setError] = useState('');
  const [printing, setPrinting] = useState(false);
  const [ledger, setLedger] = useState<
    { id: string; type: string; reference: string; day: string; delta: number; balance: number }[]
  >([]);
  const [ledgerPage, setLedgerPage] = useState(0);
  const invoices = data.invoices.filter((invoice) => invoice.kind === 'purchase');
  const suppliers = data.contacts.filter((value) => value.kind === 'supplier');
  const supplier = suppliers.find((value) => value.id === selectedSupplier);
  const contacts = new Map(suppliers.map((value) => [value.id, value.name]));
  const name = (id: string | null) => contacts.get(id || '') || '—';
  const matches = (query: string) => query.toLowerCase().includes(search.trim().toLowerCase());
  const filtered = invoices.filter(
    (invoice) =>
      matches([invoice.reference, invoice.supplierReference, name(invoice.contactId)].join(' ')) &&
      (payment === 'all' ||
        (payment === 'due' && invoiceBalance(invoice) > 0) ||
        (payment === 'paid' && invoiceBalance(invoice) === 0)),
  );
  const accounts = new Map(suppliers.map((value) => [value.id, [] as SpecialistInvoice[]]));
  for (const invoice of invoices) accounts.get(invoice.contactId || '')?.push(invoice);
  const sum = (rows: SpecialistInvoice[], calc: (invoice: SpecialistInvoice) => number) =>
    rows.reduce((total, row) => total + calc(row), 0);
  const supplierInvoices = accounts.get(supplier?.id || '') || [];
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const periodRows = filtered.filter((i) => (!from || i.day >= from) && (!to || i.day <= to));
  const current = Math.min(page, Math.max(0, Math.ceil(periodRows.length / 10) - 1));
  const selectedInvoice = periodRows.find((invoice) => invoice.id === selectedInvoiceId);
  const draftPath = base + '/operations/drafts/purchase';
  useEffect(() => {
    const controller = new AbortController();
    void api(draftPath, undefined, 'GET', controller.signal)
      .then(setDrafts)
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [draftPath]);
  useEffect(() => {
    if (printing) {
      window.print();
      setPrinting(false);
    }
  }, [printing]);

  useEffect(() => {
    if (!selectedSupplier) return;
    const controller = new AbortController();
    void api(
      base + '/suppliers/' + selectedSupplier + '/statement',
      undefined,
      'GET',
      controller.signal,
    )
      .then((rows) => {
        if (!controller.signal.aborted) setLedger(rows);
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [base, selectedSupplier, data]);
  const eventLabels: Record<string, string> = {
    purchase: 'فاتورة شراء',
    payment: 'دفعة',
    return: 'مرتجع',
    refund: 'استرداد من المورد',
  };
  const statement = (rows: typeof ledger) => (
    <table className="ui-table">
      <thead>
        <tr>
          <th>التاريخ</th>
          <th>العملية</th>
          <th>الفاتورة</th>
          <th>التغير</th>
          <th>الرصيد الجاري</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td>{date(row.day)}</td>
            <td>{eventLabels[row.type]}</td>
            <td>
              <bdi>{row.reference}</bdi>
            </td>
            <td>{money(row.delta)}</td>
            <td>{money(row.balance)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const supplierTable = (finance: boolean) => (
    <section className="ui-card control-stack">
      <div className="special-toolbar">
        <SearchBox label="البحث عن مورد" value={search} onChange={setSearch} />
        {!finance && (
          <button type="button" className="ui-button" onClick={() => addSupplier(true)}>
            إضافة مورد
          </button>
        )}
      </div>
      <div className="pharmacy-split">
        <div className="special-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>المورد</th>
                <th>الفواتير</th>
                <th>إجمالي المشتريات</th>
                <th>المدفوع</th>
                <th>المتبقي</th>
              </tr>
            </thead>
            <tbody>
              {suppliers
                .filter((value) => matches(value.name + ' ' + value.phone))
                .map((value) => {
                  const rows = accounts.get(value.id) || [];
                  return (
                    <tr key={value.id} aria-selected={selectedSupplier === value.id}>
                      <td>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => {
                            if (selectedSupplier !== value.id) {
                              setLedger([]);
                              setLedgerPage(0);
                            }
                            setSupplier(value.id);
                          }}
                        >
                          {value.name}
                        </button>
                        <small>
                          <bdi>{value.phone}</bdi>
                        </small>
                      </td>
                      <td>{number(rows.length)}</td>
                      <td>{money(sum(rows, invoiceNet))}</td>
                      <td>{money(sum(rows, invoicePaid))}</td>
                      <td>{money(sum(rows, invoiceBalance))}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
        <article className="control-stack">
          {supplier ? (
            <>
              <h2>{supplier.name}</h2>
              <p>
                <bdi>{supplier.phone}</bdi> {supplier.supplierType}
              </p>
              {supplier.address && <p>{supplier.address}</p>}
              {supplier.representative && <p>{supplier.representative}</p>}
              {supplier.notes && <p>{supplier.notes}</p>}
              <div className="actions">
                <button
                  type="button"
                  className="ui-button secondary"
                  onClick={() => setEditing(supplier)}
                >
                  تعديل بيانات المورد
                </button>
                <button
                  type="button"
                  className="ui-button secondary"
                  onClick={() => setPrinting(true)}
                >
                  طباعة كشف المورد
                </button>
              </div>
              {finance ? (
                <>
                  <h3>كشف الحساب</h3>
                  {ledger.length ? (
                    <div className="special-table-wrap">
                      {statement(ledger.slice(ledgerPage * 10, (ledgerPage + 1) * 10))}
                    </div>
                  ) : (
                    <Empty>لا توجد معاملات مسجلة.</Empty>
                  )}
                  <PharmacyPagination
                    page={ledgerPage}
                    pageSize={10}
                    total={ledger.length}
                    onChange={setLedgerPage}
                  />
                </>
              ) : (
                <InvoiceList
                  invoices={supplierInvoices.slice(0, 10)}
                  onReceipt={onReceipt}
                  contactName={name}
                  logo={data.pharmacyBranding?.logo}
                />
              )}
              {printing && (
                <PrintDocument>
                  <h1>كشف حساب {supplier.name}</h1>
                  {statement(ledger)}
                  <strong>إجمالي المستحق {money(sum(supplierInvoices, invoiceBalance))}</strong>
                </PrintDocument>
              )}
            </>
          ) : (
            <Empty>اختر موردًا لعرض فواتيره ودفعاته.</Empty>
          )}
        </article>
      </div>
    </section>
  );
  return (
    <div className="pharmacy-workspace-tabs pharmacy-purchases-workspace">
      {error && (
        <p role="alert" className="ui-error">
          {error}
        </p>
      )}
      <SettingsTabs
        label="أقسام المشتريات والموردين"
        value={pane}
        onChange={(id) => {
          onPane(id);
          setSearch('');
          setPage(0);
        }}
        activeOnly
        tabs={[
          {
            id: 'invoices',
            label: 'فواتير الشراء',
            icon: <ClipboardList size={17} />,
            content: (
              <>
                <Stats
                  items={[
                    { label: 'إجمالي المشتريات', value: money(sum(periodRows, invoiceNet)) },
                    { label: 'عدد الفواتير', value: periodRows.length },
                    { label: 'المدفوع حتى الآن', value: money(sum(periodRows, invoicePaid)) },
                    { label: 'المستحق', value: money(sum(periodRows, invoiceBalance)) },
                  ]}
                />
                <section className="ui-card control-stack">
                  <div className="special-toolbar pharmacy-purchase-filters">
                    <SearchBox
                      label="رقم الفاتورة أو اسم المورد"
                      value={search}
                      onChange={(value) => {
                        setSearch(value);
                        setPage(0);
                      }}
                    />
                    <label className="field">
                      حالة الدفع
                      <select
                        value={payment}
                        onChange={(e) => {
                          setPayment(e.target.value);
                          setPage(0);
                        }}
                      >
                        <option value="all">الكل</option>
                        <option value="due">توجد مستحقات</option>
                        <option value="paid">مدفوعة بالكامل</option>
                      </select>
                    </label>
                    <label className="field">
                      من تاريخ
                      <input
                        type="date"
                        value={from}
                        onChange={(e) => {
                          setFrom(e.target.value);
                          setPage(0);
                        }}
                      />
                    </label>
                    <label className="field">
                      إلى تاريخ
                      <input
                        type="date"
                        value={to}
                        onChange={(e) => {
                          setTo(e.target.value);
                          setPage(0);
                        }}
                      />
                    </label>
                    <div className="actions compact">
                      {' '}
                      <ExportButton rows={periodRows} />
                      {!suppliers.length && (
                        <button
                          type="button"
                          className="ui-button secondary"
                          onClick={() => addSupplier(true)}
                        >
                          إضافة مورد
                        </button>
                      )}
                      <button
                        type="button"
                        className="ui-button"
                        disabled={
                          !suppliers.length || !data.products.some((row) => row.active !== false)
                        }
                        onClick={() => onPane('new')}
                      >
                        فاتورة شراء جديدة
                      </button>
                    </div>{' '}
                  </div>
                  {drafts.length > 0 && (
                    <section className="control-stack">
                      <h3>مسودات الشراء</h3>
                      {drafts.map((row) => (
                        <button
                          key={row.id}
                          type="button"
                          className="ui-button secondary"
                          onClick={() => editDraft(row)}
                        >
                          {name(row.payload.contactId)} ·{' '}
                          {row.payload.supplierReference || date(row.updatedAt)} · مسودة
                        </button>
                      ))}
                    </section>
                  )}
                </section>
                <div className="pharmacy-split pharmacy-record-layout">
                  <section className="ui-card control-stack">
                    <h2>الفواتير المعتمدة والمستلمة</h2>
                    <InvoiceList
                      invoices={periodRows.slice(current * 10, (current + 1) * 10)}
                      selectedId={selectedInvoiceId}
                      onSelect={(invoice) => selectInvoice(invoice.id)}
                      contactName={name}
                      onReceipt={onReceipt}
                    />
                    <PharmacyPagination
                      page={current}
                      pageSize={10}
                      total={periodRows.length}
                      onChange={setPage}
                    />
                  </section>
                  <aside className="ui-card control-stack pharmacy-record-detail">
                    <h2>تفاصيل فاتورة الشراء</h2>
                    {selectedInvoice ? (
                      <>
                        <bdi>{selectedInvoice.reference}</bdi>
                        <p>
                          {name(selectedInvoice.contactId)} · {date(selectedInvoice.day)}
                        </p>
                        {selectedInvoice.supplierReference && (
                          <p>
                            رقم فاتورة المورد <bdi>{selectedInvoice.supplierReference}</bdi>
                          </p>
                        )}
                        {selectedInvoice.lines.map((line, index) => (
                          <div className="special-list-row" key={index}>
                            <b>{line.name}</b>
                            <span>
                              {number(line.quantity)} {line.unit} ·{' '}
                              {money(line.total ?? line.price * line.quantity)}
                            </span>
                          </div>
                        ))}
                        <div className="pharmacy-record-balances">
                          <span>
                            الإجمالي <strong>{money(invoiceNet(selectedInvoice))}</strong>
                          </span>
                          <span>
                            المدفوع <strong>{money(invoicePaid(selectedInvoice))}</strong>
                          </span>
                          <span>
                            المتبقي <strong>{money(invoiceBalance(selectedInvoice))}</strong>
                          </span>
                        </div>
                        <div className="actions">
                          <button
                            type="button"
                            className="ui-button secondary"
                            onClick={() => setPrintingInvoice(true)}
                          >
                            معاينة وطباعة
                          </button>
                          {invoiceBalance(selectedInvoice) > 0 && (
                            <button
                              type="button"
                              className="ui-button"
                              onClick={() => onReceipt(selectedInvoice)}
                            >
                              تسجيل دفعة للمورد
                            </button>
                          )}
                        </div>
                        {printingInvoice && (
                          <InvoicePreview
                            invoice={selectedInvoice}
                            logo={data.pharmacyBranding?.logo}
                            onClose={() => setPrintingInvoice(false)}
                          />
                        )}
                      </>
                    ) : (
                      <Empty>اختر فاتورة من القائمة لعرض تفاصيلها.</Empty>
                    )}
                  </aside>
                </div>
              </>
            ),
          },
          {
            id: 'suppliers',
            label: 'الموردون',
            icon: <Truck size={17} />,
            content: supplierTable(false),
          },
          { id: 'returns', label: 'مرتجعات الشراء', icon: <Undo2 size={17} />, content: returns },
          {
            id: 'accounts',
            label: 'حسابات الموردين',
            icon: <Wallet size={17} />,
            content: supplierTable(true),
          },
        ]}
      />
      {(newPurchase || activeDraft) && (
        <PurchaseEditor
          products={data.products}
          suppliers={suppliers}
          base={base}
          initial={activeDraft}
          onClose={() => {
            editDraft(undefined);
            onPurchaseClosed();
          }}
          onDraft={(row) =>
            setDrafts((old) => [row, ...old.filter((entry) => entry.id !== row.id)])
          }
          onDone={async () => {
            const rows = await api(draftPath);
            setDrafts(rows);
            await refresh();
            editDraft(undefined);
            onPurchaseClosed();
          }}
        />
      )}
      {(newSupplier || editing) && (
        <EntryDialog
          title={editing ? 'تعديل بيانات المورد' : 'إضافة مورد'}
          fields={supplierFields(editing)}
          onClose={() => {
            addSupplier(false);
            setEditing(undefined);
          }}
          onSave={async (values) => {
            if (editing) await api(base + '/suppliers/' + editing.id, values, 'PATCH');
            else await api(base + '/contacts', { ...values, kind: 'supplier' });
            await refresh();
            addSupplier(false);
            setEditing(undefined);
          }}
        />
      )}
    </div>
  );
}
