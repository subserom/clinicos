'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { z } from 'zod';
import {
  ClipboardList,
  Truck,
  Undo2,
  Wallet,
  UserPlus,
  ShoppingBag,
  Files,
  Clock3,
  FilePenLine,
  ReceiptText,
  CalendarDays,
  Hash,
  Package,
  Printer,
  Plus,
} from 'lucide-react';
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
  InvoicePreview,
  money,
  number,
  SearchBox,
  type Field,
} from '../shared';
import { PharmacyPagination } from './pagination';

import { AccountHeading, AccountSwitch, Balance, normalizeTerm, pageOf } from './account-controls';
import { daySchema } from '../../../../../../packages/contracts/src/clinic';
import { RecordFilters, type RecordFilter, MetricCards } from './controls';
import { SupplierAccounts } from './supplier-accounts';

const sum = (rows: SpecialistInvoice[], get: (i: SpecialistInvoice) => number) =>
  rows.reduce((total, row) => total + get(row), 0);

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
  const [selectedInvoiceId, selectInvoice] = useState('');
  const [preview, setPreview] = useState<SpecialistInvoice>();
  const [page, setPage] = useState(0);
  const [drafts, setDrafts] = useState<PurchaseDraft[]>([]);
  const [activeDraft, editDraft] = useState<PurchaseDraft>();
  const [newSupplier, addSupplier] = useState(false);
  const [editing, setEditing] = useState<SpecialistContact>();
  const [selectedSupplier, setSupplier] = useState('');
  const [error, setError] = useState('');
  const [list, setList] = useState('approved');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<RecordFilter>({ from: '', to: '', status: 'all' });
  const { from, to, status: payment } = filters;
  const invoices = useMemo(
    () => data.invoices.filter((invoice) => invoice.kind === 'purchase'),
    [data.invoices],
  );
  const suppliers = useMemo(
    () => data.contacts.filter((contact) => contact.kind === 'supplier'),
    [data.contacts],
  );
  const contacts = new Map(suppliers.map((value) => [value.id, value.name]));
  const name = (id: string | null) => contacts.get(id || '') || '—';
  const term = normalizeTerm(query);
  const matches = (ref: string | undefined | null, contact: string | null, code = '') =>
    normalizeTerm([ref, name(contact), code].join(' ')).includes(term);
  const filtered = invoices.filter(
    (invoice) =>
      matches(invoice.supplierReference, invoice.contactId, invoice.reference) &&
      (!from || invoice.day >= from) &&
      (!to || invoice.day <= to) &&
      (payment === 'all' ||
        (payment === 'complete' ? invoiceBalance(invoice) === 0 : invoiceBalance(invoice) > 0)),
  );
  const matchingDrafts = drafts.filter(({ payload }) =>
    matches(payload.supplierReference, payload.contactId),
  );
  const showDrafts = list === 'drafts';
  const records = showDrafts ? matchingDrafts : filtered;
  const current = pageOf(page, records.length);
  const visible = filtered.slice(current * 10, current * 10 + 10);
  const selected = visible.find((row) => row.id === selectedInvoiceId) ?? visible[0];
  const draftPath = base + '/operations/drafts/purchase';
  useEffect(() => {
    const controller = new AbortController();
    void api(draftPath, undefined, 'GET', controller.signal)
      .then((rows: PurchaseDraft[]) => {
        if (!controller.signal.aborted) setDrafts(rows);
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [draftPath]);
  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current) return;
    mounted.current = true;
    const params = new URLSearchParams(window.location.search);
    const start = daySchema.safeParse(params.get('from')).data;
    const end = daySchema.safeParse(params.get('to')).data;
    if ((start || end) && !(start && end && start > end))
      setFilters({ from: start || '', to: end || '', status: 'all' });
    const linkedSupplier = params.get('supplier');
    const linkedInvoice = params.get('purchaseInvoice');
    if (linkedSupplier && contacts.has(linkedSupplier)) {
      setSupplier(linkedSupplier);
      onPane('suppliers');
    } else if (linkedInvoice) {
      const index = invoices.findIndex((row) => row.id === linkedInvoice);
      if (index >= 0) {
        setPage(Math.floor(index / 10));
        selectInvoice(linkedInvoice);
        onPane('invoices');
      } else setError('فاتورة الشراء المطلوبة غير متاحة في هذا الفرع.');
    }
  }, [contacts, invoices, onPane]);

  const supplierView = pane === 'suppliers' || pane === 'accounts';
  const addButton = (
    <button
      type="button"
      className={'ui-button' + (supplierView ? '' : ' secondary')}
      onClick={() => addSupplier(true)}
    >
      <UserPlus size={17} />
      إضافة مورد
    </button>
  );

  const invoicePane = (
    <>
      <MetricCards
        items={[
          {
            label: 'صافي المشتريات',
            value: money(sum(filtered, invoiceNet)),
            tone: 'teal',
            icon: ShoppingBag,
          },
          { label: 'فواتير معتمدة', value: number(filtered.length), tone: 'blue', icon: Files },
          {
            label: 'المدفوع',
            value: money(sum(filtered, invoicePaid)),
            tone: 'green',
            icon: Wallet,
          },
          {
            label: 'المستحق للموردين',
            value: money(sum(filtered, invoiceBalance)),
            tone: 'orange',
            icon: Clock3,
          },
        ]}
      />
      <div className={showDrafts ? 'account-main' : 'account-main account-grid purchase-grid'}>
        <section className="ui-card account-panel">
          <div className="account-toolbar">
            <AccountSwitch
              label="نوع فواتير الشراء"
              choices={[
                { id: 'approved', label: 'المعتمدة', count: filtered.length },
                { id: 'drafts', label: 'المسودات', count: matchingDrafts.length },
              ]}
              value={list}
              onChange={(v) => {
                setList(v);
                setPage(0);
              }}
            />
            <SearchBox
              label="رقم الفاتورة أو اسم المورد"
              value={query}
              onChange={(v) => {
                setQuery(v);
                setPage(0);
              }}
            />
            {!showDrafts && (
              <RecordFilters
                value={filters}
                onFilter={(next) => {
                  setFilters(next);
                  setPage(0);
                }}
              />
            )}
          </div>
          {showDrafts ? (
            <div className="account-drafts">
              {matchingDrafts.length ? (
                matchingDrafts.slice(current * 10, current * 10 + 10).map((row) => (
                  <button
                    key={row.id}
                    className="account-draft"
                    type="button"
                    onClick={() => editDraft(row)}
                  >
                    <FilePenLine size={20} />
                    <span>
                      <strong>{name(row.payload.contactId)}</strong>
                      <small>
                        <bdi>{row.payload.supplierReference}</bdi> · {date(row.updatedAt)}
                      </small>
                    </span>
                    <span>{number(row.payload.lines.length)} تشغيلة</span>
                    <span className="special-badge warn">مسودة</span>
                  </button>
                ))
              ) : (
                <Empty>لا توجد مسودات شراء مطابقة.</Empty>
              )}
            </div>
          ) : (
            <>
              {from && to && from > to ? (
                <p className="ui-error">تاريخ البداية يسبق تاريخ النهاية أو يساويه.</p>
              ) : visible.length ? (
                <div
                  className="special-table-wrap"
                  role="region"
                  aria-label="الفواتير المعتمدة والمستلمة"
                >
                  <table className="ui-table">
                    <thead>
                      <tr>
                        <th>الفاتورة</th>
                        <th>المورد</th>
                        <th>الصافي (د.ع)</th>
                        <th>المدفوع</th>
                        <th>المتبقي</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((invoice) => (
                        <tr
                          key={invoice.id}
                          aria-selected={selected?.id === invoice.id}
                          onClick={() => selectInvoice(invoice.id)}
                        >
                          <td>
                            <button
                              type="button"
                              className="text-button"
                              onClick={() => selectInvoice(invoice.id)}
                            >
                              <bdi>{invoice.reference}</bdi>
                            </button>
                            <small>{date(invoice.day)}</small>
                          </td>
                          <td>{name(invoice.contactId)}</td>
                          <td>{number(invoiceNet(invoice))}</td>
                          <td>{number(invoicePaid(invoice))}</td>
                          <td>
                            <Balance amount={invoiceBalance(invoice)} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty>لا توجد فواتير شراء مطابقة.</Empty>
              )}
              <div className="account-export">
                <ExportButton rows={filtered} />
              </div>
            </>
          )}
          <PharmacyPagination
            page={current}
            pageSize={10}
            total={records.length}
            onChange={setPage}
          />
        </section>
        {!showDrafts && (
          <aside className="ui-card account-panel" aria-label="تفاصيل فاتورة الشراء">
            {selected ? (
              <>
                <AccountHeading
                  icon={ReceiptText}
                  title={
                    <>
                      فاتورة الشراء <bdi>{selected.reference}</bdi>
                    </>
                  }
                  sub={name(selected.contactId)}
                >
                  {invoiceBalance(selected) > 0 ? (
                    <span className="special-badge warn">
                      {invoicePaid(selected) > 0 ? 'مدفوعة جزئياً' : 'غير مدفوعة'}
                    </span>
                  ) : (
                    <Balance amount={0} />
                  )}
                </AccountHeading>
                <div className="account-fields">
                  {selected.supplierReference && (
                    <div>
                      <Hash size={15} />
                      رقم فاتورة المورد
                      <strong>
                        <bdi>{selected.supplierReference}</bdi>
                      </strong>
                    </div>
                  )}
                  <div>
                    <CalendarDays size={15} />
                    تاريخ الاستلام<strong>{date(selected.receivedOn || selected.day)}</strong>
                  </div>
                  {selected.notes && <p>{selected.notes}</p>}
                </div>
                <h3 className="account-subtitle">
                  <Package size={18} />
                  أصناف الفاتورة
                </h3>
                <div className="special-table-wrap">
                  <table className="ui-table">
                    <thead>
                      <tr>
                        <th>الصنف</th>
                        <th>الكمية</th>
                        <th>المجموع (د.ع)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.lines.map((line, k) => (
                        <tr key={k}>
                          <td>
                            {line.name}
                            {line.batch && (
                              <small>
                                <bdi>{line.batch}</bdi>
                              </small>
                            )}
                          </td>
                          <td>
                            {number(line.quantity)} {line.unit}
                            {!!line.bonus && <small>مجاني {number(line.bonus)}</small>}
                          </td>
                          <td>{number(line.total ?? line.price * line.quantity)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="account-fields account-totals">
                  {!!selected.returnedTotal && (
                    <div>
                      المرتجع<strong>{money(selected.returnedTotal)}</strong>
                    </div>
                  )}
                  <div>
                    صافي الفاتورة<strong>{money(invoiceNet(selected))}</strong>
                  </div>
                  <div>
                    المدفوع<strong>{money(invoicePaid(selected))}</strong>
                  </div>
                  <div>
                    المتبقي للمورد<strong>{money(invoiceBalance(selected))}</strong>
                  </div>
                </div>
                <div className="account-actions">
                  {invoiceBalance(selected) > 0 && (
                    <button type="button" className="ui-button" onClick={() => onReceipt(selected)}>
                      <Wallet size={16} />
                      تسجيل دفعة للمورد
                    </button>
                  )}
                  <button
                    type="button"
                    className="ui-button secondary"
                    onClick={() => setPreview(selected)}
                  >
                    <Printer size={16} />
                    معاينة وطباعة
                  </button>
                </div>
              </>
            ) : (
              <Empty>اختر فاتورة من القائمة لعرض تفاصيلها.</Empty>
            )}
          </aside>
        )}
      </div>
    </>
  );

  return (
    <div className="pharmacy-workspace-tabs pharmacy-purchases-workspace">
      {pane !== 'returns' && (
        <div className="pharmacy-head-actions">
          {addButton}
          {!supplierView && (
            <button
              className="ui-button"
              type="button"
              disabled={!suppliers.length || !data.products.some((row) => row.active !== false)}
              onClick={() => onPane('new')}
            >
              <Plus size={17} />
              فاتورة شراء جديدة
            </button>
          )}
        </div>
      )}
      <SettingsTabs
        label="أقسام المشتريات والموردين"
        value={supplierView ? 'suppliers' : pane}
        onChange={(id) => {
          if (!(supplierView && id === 'suppliers')) onPane(id);
        }}
        activeOnly
        tabs={[
          {
            id: 'invoices',
            label: 'فواتير الشراء',
            icon: <ClipboardList size={17} />,
            content: (
              <>
                {error && (
                  <p role="alert" className="ui-error">
                    {error}
                  </p>
                )}
                {invoicePane}
              </>
            ),
          },
          {
            id: 'suppliers',
            label: 'الموردون وحساباتهم',
            icon: <Truck size={17} />,
            content: (
              <SupplierAccounts
                base={base}
                invoices={invoices}
                suppliers={suppliers}
                initialLedger={pane === 'accounts'}
                selectedId={selectedSupplier}
                onSelect={setSupplier}
                onEdit={setEditing}
                onPreview={setPreview}
                onReceipt={onReceipt}
              />
            ),
          },
          { id: 'returns', label: 'مرتجعات الشراء', icon: <Undo2 size={17} />, content: returns },
        ]}
      />
      {preview && (
        <InvoicePreview
          invoice={preview}
          logo={data.pharmacyBranding?.logo}
          onClose={() => setPreview(undefined)}
        />
      )}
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
            setList('approved');
            setQuery('');
            setFilters({ from: '', to: '', status: 'all' });
            setPage(0);
            selectInvoice('');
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
