'use client';
import { useEffect, useRef, useState } from 'react';
import PharmacyOperations from './pharmacy-ops';
import {
  invoiceNet,
  invoiceBalance,
  invoicePaid,
} from '../../../../../packages/contracts/src/pharmacy-operations';
import {
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  AlertTriangle,
  Package,
  Truck,
  Pause,
  Play,
  ReceiptText,
  ScanLine,
  Banknote,
  CreditCard,
  CalendarClock,
  UserPlus,
  Clock3,
  FileText,
  Printer,
  RotateCcw,
  CircleDollarSign,
} from 'lucide-react';
import type {
  SpecialistData,
  SpecialistProduct,
  SpecialistInvoice,
  PharmacyHeldSale,
} from '../../../../../packages/contracts/src/specialist';
import { baghdadDay, addDays } from '../../../../../packages/config/src/clinic-time';
import { shouldAutoPrint } from './pharmacy-print-settings';
import {
  api,
  money,
  number,
  date,
  Stats,
  Empty,
  SearchBox,
  EntryDialog,
  InvoiceList,
  InvoicePreview,
  receiptFields,
  ExportButton,
  type Field,
} from './shared';
type Props = {
  data: SpecialistData;
  view: string;
  base: string;
  refresh: () => Promise<void>;
  can: (p: string) => boolean;
  go: (v: string) => void;
  onPending?: (v: boolean) => void;
};
const stock = (p: SpecialistProduct) =>
  p.batches.filter((b) => b.expiresOn >= baghdadDay()).reduce((v, b) => v + b.quantity, 0);
const productFields: Field[] = [
  { name: 'name', label: 'الاسم التجاري' },
  { name: 'scientificName', label: 'الاسم العلمي', required: false },
  { name: 'strength', label: 'التركيز والشكل الدوائي', required: false },
  { name: 'barcode', label: 'الباركود' },
  {
    name: 'unit',
    label: 'وحدة البيع',
    value: 'علبة',
    options: ['علبة', 'شريط', 'حبة', 'عبوة'].map((v) => ({ value: v, label: v })),
  },
  { name: 'price', label: 'سعر وحدة البيع (د.ع)', type: 'number' },
  { name: 'lowThreshold', label: 'حد تنبيه انخفاض المخزون', type: 'number', value: 5 },
];
export default function Pharmacy({ data, view, base, refresh, can, go, onPending }: Props) {
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState('all'),
    [tab, setTab] = useState('invoices'),
    [modal, setModal] = useState(''),
    [receipt, setReceipt] = useState<SpecialistInvoice | null>(null),
    [selectedContact, setSelectedContact] = useState(''),
    [cart, setCart] = useState<{ id: string; quantity: number; unit?: string }[]>([]),
    [saleTab, setSaleTab] = useState<'pos' | 'invoices' | 'returns'>('pos'),
    [heldSaleId, setHeldSaleId] = useState<string | null>(null),
    [selectedHeldId, setSelectedHeldId] = useState<string | null>(null),
    [holding, setHolding] = useState(false),
    [saleMessage, setSaleMessage] = useState(''),
    [checkoutMethod, setCheckoutMethod] = useState<'cash' | 'card' | 'credit'>('cash'),
    [invoiceSearch, setInvoiceSearch] = useState(''),
    [invoiceStatus, setInvoiceStatus] = useState<'all' | 'paid' | 'credit' | 'held'>('all'),
    [invoiceFrom, setInvoiceFrom] = useState(addDays(baghdadDay(), -30)),
    [invoiceTo, setInvoiceTo] = useState(baghdadDay()),
    [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null),
    [inventoryTab, setInventoryTab] = useState<
      'products' | 'batches' | 'stocktake' | 'movements'
    >('products'),
    [selectedInventoryProductId, setSelectedInventoryProductId] = useState<string | null>(
      data.products[0]?.id || null,
    ),
    [selectedInventoryBatchId, setSelectedInventoryBatchId] = useState<string | null>(null),
    [previewInvoice, setPreviewInvoice] = useState<SpecialistInvoice | null>(null),
    [returnInvoiceId, setReturnInvoiceId] = useState<string | null>(null),
    [showShifts, setShowShifts] = useState(false),
    [autoPrintInvoice, setAutoPrintInvoice] = useState<SpecialistInvoice | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const holdInFlight = useRef(false);
  useEffect(() => {
    if (view === 'sales' && saleTab === 'pos' && !modal && !autoPrintInvoice) {
      searchRef.current?.focus();
    }
  }, [view, saleTab, modal, autoPrintInvoice]);
  const selectedUnit = (p: SpecialistProduct, unit?: string) =>
    p.units?.find((u) => u.label === unit) || { label: p.unit, factor: 1, price: p.price };
  const contacts = data.contacts,
    products = data.products,
    customers = contacts.filter((c) => c.kind === 'customer'),
    suppliers = contacts.filter((c) => c.kind === 'supplier');
  const purchases = data.invoices.filter((i) => i.kind === 'purchase'),
    sales = data.invoices.filter((i) => i.kind === 'sale'),
    heldSales = data.heldSales || [],
    selectedHeld = heldSales.find((h) => h.id === selectedHeldId) || null;
  const inventoryBatches = products.flatMap((product) =>
      product.batches.map((batch) => ({ ...batch, product })),
    ),
    selectedInventoryBatch =
      inventoryBatches.find((batch) => batch.id === selectedInventoryBatchId) ||
      inventoryBatches[0] ||
      null,
    stockValue = inventoryBatches.reduce(
      (total, batch) => total + batch.quantity * (batch.unitCost || 0),
      0,
    );
  const today = baghdadDay(),
    near = addDays(today, 90),
    total = cart.reduce(
      (v, l) =>
        v +
        selectedUnit(
          products.find((p) => p.id === l.id)!,
          l.unit,
        ).price *
          l.quantity,
      0,
    );
  const filteredSales = sales.filter((invoice) => {
      const query = invoiceSearch.trim().toLowerCase(),
        customer = (contacts.find((contact) => contact.id === invoice.contactId)?.name || 'زبون نقدي').toLowerCase(),
        balance = invoiceBalance(invoice);
      return (
        invoice.day >= invoiceFrom &&
        invoice.day <= invoiceTo &&
        (!query || invoice.reference.toLowerCase().includes(query) || customer.includes(query)) &&
        (invoiceStatus === 'all' ||
          (invoiceStatus === 'paid' && balance <= 0) ||
          (invoiceStatus === 'credit' && balance > 0))
      );
    }),
    selectedInvoice =
      filteredSales.find((invoice) => invoice.id === selectedInvoiceId) || filteredSales[0] || null;
  const filtered = products.filter(
    (p) =>
      (view !== 'sales' || p.active !== false) &&
      (p.name + ' ' + p.scientificName + ' ' + p.barcode + ' ' + p.strength)
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (filter === 'all' ||
        (filter === 'low' && stock(p) <= p.lowThreshold) ||
        (filter === 'expiry' &&
          p.batches.some((b) => b.quantity > 0 && b.expiresOn >= today && b.expiresOn <= near)) ||
        (filter === 'expired' && p.batches.some((b) => b.quantity > 0 && b.expiresOn < today))),
  );
  const add = (p: SpecialistProduct) =>
    setCart((old) =>
      old.some((l) => l.id === p.id)
        ? old.map((l) =>
            l.id === p.id
              ? {
                  ...l,
                  quantity: Math.min(
                    Math.floor(stock(p) / selectedUnit(p, l.unit).factor),
                    l.quantity + 1,
                  ),
                }
              : l,
          )
        : [...old, { id: p.id, quantity: 1 }],
    );
  const basketLines = () => cart.map((line) => ({
    productId: line.id,
    quantity: line.quantity,
    unit: selectedUnit(products.find((p) => p.id === line.id)!, line.unit).label,
  }));
  const holdInvoice = async () => {
    if (!cart.length || holdInFlight.current) return;
    holdInFlight.current = true;
    setHolding(true);
    setSaleMessage('');
    try {
      await api(base + '/held-sales' + (heldSaleId ? '/' + heldSaleId : ''), {
        contactId: selectedContact || null,
        lines: basketLines(),
      }, heldSaleId ? 'PATCH' : 'POST');
      setCart([]);
      setHeldSaleId(null);
      setSelectedContact('');
      setSearch('');
      setSaleMessage('تم تعليق الفاتورة. تگدر تستكملها من الفواتير المعلّقة.');
      await refresh();
      searchRef.current?.focus();
    } catch (cause) {
      setSaleMessage((cause as Error).message);
    } finally {
      holdInFlight.current = false;
      setHolding(false);
    }
  };
  useEffect(() => {
    if (view !== 'sales' || saleTab !== 'pos' || modal || autoPrintInvoice) return;
    const shortcuts = (event: KeyboardEvent) => {
      if (event.key === 'F2' && cart.length && !holding) {
        event.preventDefault();
        if (checkoutMethod !== 'credit' || selectedContact) setModal('sale');
      }
      if (event.key === 'F3' && cart.length && !holding) {
        event.preventDefault();
        void holdInvoice();
      }
      if (event.key === 'F4' && cart.length && !holding) {
        event.preventDefault();
        setCart([]);
      }
    };
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  });
  const resumeHeld = (held: PharmacyHeldSale) => {
    if (cart.length && !window.confirm('عندك فاتورة حالية. تريد تتركها وتستكمل الفاتورة المعلّقة؟')) return;
    const next: { id: string; quantity: number; unit: string }[] = [];
    const changed: string[] = [];
    for (const line of held.lines) {
      const product = products.find((p) => p.id === line.productId);
      if (!product || product.active === false) {
        window.alert('أحد أصناف الفاتورة لم يعد متاحاً. راجع المخزون أولاً.');
        return;
      }
      const unit = [{ label: product.unit, factor: 1, price: product.price }, ...(product.units || [])]
        .find((u) => u.label === line.unit);
      if (!unit || stock(product) < line.quantity * unit.factor) {
        window.alert('الكمية أو وحدة البيع لم تعد متاحة ضمن التشغيلات الصالحة. راجع المخزون أولاً.');
        return;
      }
      if (unit.price !== line.price || product.version !== line.version)
        changed.push(product.name);
      next.push({ id: product.id, unit: unit.label, quantity: line.quantity });
    }
    if (changed.length && !window.confirm(
      'تغيّر سعر أو إعداد بعض الأصناف: ' + changed.join('، ') +
      '. سيتم احتساب الأسعار الحالية. هل تريد الاستمرار؟',
    )) return;
    setCart(next);
    setSearch('');
    setSelectedContact(held.contactId || '');
    setHeldSaleId(held.id);
    setSelectedHeldId(held.id);
    setSaleTab('pos');
    setSaleMessage('تم استرجاع الفاتورة. راجع التفاصيل قبل إتمام البيع.');
  };
  const cancelHeld = async (id: string) => {
    if (!window.confirm('إلغاء الفاتورة المعلّقة نهائياً؟')) return;
    try {
      await api(base + '/held-sales/' + id, {}, 'DELETE');
      if (heldSaleId === id) {
        setHeldSaleId(null);
        setCart([]);
        setSelectedContact('');
      }
      setSelectedHeldId(null);
      await refresh();
      setSaleMessage('تم إلغاء الفاتورة المعلّقة.');
    } catch (cause) {
      setSaleMessage((cause as Error).message);
    }
  };
  const close = () => {
    setModal('');
    setReceipt(null);
  };
  const done = async () => {
    await refresh();
    close();
  };
  const contactName = (id: string | null) => contacts.find((c) => c.id === id)?.name || 'زبون نقدي';
  const openReceipt = (i: SpecialistInvoice) => {
    setReceipt(i);
    setModal('receipt');
  };
  const documentList = (rows: SpecialistInvoice[]) => (
    <InvoiceList
      invoices={rows}
      contactName={contactName}
      receiptAllowed={(i) => can(i.kind === 'purchase' ? 'pharmacy.manage' : 'pharmacy.sell')}
      onReceipt={(i) => {
        if (can(i.kind === 'purchase' ? 'pharmacy.manage' : 'pharmacy.sell')) openReceipt(i);
      }}
    />
  );
  return (
    <>
      {view === 'overview' && (
        <>
          <div className="special-toolbar">
            <p>ملخص عمل الصيدلية اليوم</p>
            {can('pharmacy.sell') && (
              <button className="ui-button" onClick={() => go('sales')}>
                <ShoppingCart size={19} />
                بدء البيع
              </button>
            )}
          </div>
          <Stats
            items={[
              {
                label: 'مبيعات اليوم',
                value: money(
                  sales.filter((i) => i.day === today).reduce((v, i) => v + invoiceNet(i), 0),
                ),
              },
              { label: 'فواتير اليوم', value: sales.filter((i) => i.day === today).length },
              {
                label: 'أصناف قاربت النفاد',
                value: products.filter((p) => stock(p) <= p.lowThreshold).length,
                warning: true,
              },
              {
                label: 'صلاحية قريبة خلال ٩٠ يوماً',
                value: products.filter((p) =>
                  p.batches.some(
                    (b) => b.quantity > 0 && b.expiresOn >= today && b.expiresOn <= near,
                  ),
                ).length,
                warning: true,
              },
            ]}
          />
          <div className="special-columns">
            <section className="ui-card">
              <h2>مبيعات آخر ٧ أيام</h2>
              <div className="special-bars">
                {Array.from({ length: 7 }, (_, n) => addDays(today, n - 6)).map((day) => {
                  const amount = sales
                      .filter((i) => i.day === day)
                      .reduce((v, i) => v + invoiceNet(i), 0),
                    max = Math.max(
                      1,
                      ...sales.map((i) =>
                        sales.filter((s) => s.day === i.day).reduce((v, s) => v + invoiceNet(s), 0),
                      ),
                    );
                  return (
                    <div className="special-bar" key={day}>
                      <span>{date(day)}</span>
                      <div>
                        <i style={{ width: Math.min(100, (100 * amount) / max) + '%' }} />
                      </div>
                      <b>{money(amount)}</b>
                    </div>
                  );
                })}
              </div>
            </section>
            <section className="ui-card">
              <h2>
                <AlertTriangle size={21} />
                تنبيهات المخزون
              </h2>
              {products
                .filter(
                  (p) =>
                    stock(p) <= p.lowThreshold ||
                    p.batches.some((b) => b.quantity && b.expiresOn <= near),
                )
                .slice(0, 5)
                .map((p) => (
                  <div className="special-list-row" key={p.id}>
                    <b>{p.name}</b>
                    <span>
                      {number(stock(p))} {p.unit} صالحة
                    </span>
                  </div>
                ))}
              {!products.length && (
                <Empty>أضف الأصناف وسجّل أول فاتورة شراء لتظهر تنبيهات المخزون.</Empty>
              )}
              <button className="ui-button secondary" onClick={() => go('inventory')}>
                عرض المخزون
              </button>
            </section>
          </div>
          <section className="ui-card">
            <h2>آخر عمليات البيع</h2>
            {documentList(sales.slice(0, 5))}
          </section>
        </>
      )}
      {view === 'sales' && (
        <div className="tabs special-sales-tabs" role="tablist" aria-label="أقسام البيع">
          {([
            ['pos', 'الكاشير'],
            ['invoices', 'الفواتير'],
            ['returns', 'المرتجعات'],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={saleTab === id}
              onClick={() => { setSaleTab(id); setSaleMessage(''); }}>
              {label}
            </button>
          ))}
        </div>
      )}
      {view === 'sales' && saleMessage && <p className="special-notice" role="status">{saleMessage}</p>}
      {view === 'sales' && saleTab === 'pos' && (
        <>
          {!can('pharmacy.sell') ? (
            <Empty>ما عندك صلاحية البيع. تواصل مع مسؤول الحساب.</Empty>
          ) : (
            <div className="special-pos pharmacy-pos">
              <section className="ui-card pharmacy-catalog">
                <div className="pharmacy-card-heading">
                  <h2>
                    <Package size={22} />
                    البحث عن الأدوية والمنتجات
                  </h2>
                </div>
                <div className="pharmacy-search-row">
                  <SearchBox
                    value={search}
                    onChange={setSearch}
                    inputRef={searchRef}
                    label="ابحث بالاسم أو الباركود"
                  />
                  <button
                    type="button"
                    className="icon-button pharmacy-scan"
                    aria-label="مسح الباركود"
                    title="مسح الباركود"
                    onClick={() => searchRef.current?.focus()}
                  >
                    <ScanLine size={22} />
                  </button>
                </div>
                <div className="pharmacy-filter-pills" aria-label="تصفية المنتجات">
                  {([
                    ['all', 'الكل'],
                    ['low', 'مخزون منخفض'],
                    ['expiry', 'صلاحية قريبة'],
                    ['expired', 'منتهي'],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={filter === id}
                      onClick={() => setFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="special-help pharmacy-catalog-help">
                  تُصرف التشغيلات الصالحة الأقرب انتهاءً أولاً، والمنتهي محظور من البيع.
                </p>
                {filtered.length ? (
                  <div className="special-table-wrap">
                    <table className="ui-table pharmacy-product-table">
                      <thead>
                        <tr>
                          <th>الدواء</th>
                          <th>المتاح</th>
                          <th>السعر</th>
                          <th>إضافة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((p) => (
                          <tr key={p.id}>
                            <td>
                              <b>{p.name}</b>
                              <small>
                                {p.scientificName} · {p.strength}
                              </small>
                              <small dir="ltr">{p.barcode}</small>
                            </td>
                            <td>
                              <span className={stock(p) <= p.lowThreshold ? 'pharmacy-stock low' : 'pharmacy-stock'}>
                                {number(stock(p))} {p.unit}
                              </span>
                              {p.batches.some((b) => b.quantity > 0 && b.expiresOn >= today && b.expiresOn <= near) && (
                                <span className="special-badge warn pharmacy-expiry-badge">
                                  <Clock3 size={13} /> قريب الانتهاء
                                </span>
                              )}
                            </td>
                            <td>{money(p.price)}</td>
                            <td>
                              <button
                                className="icon-button"
                                aria-label={'إضافة ' + p.name}
                                disabled={!stock(p)}
                                onClick={() => add(p)}
                              >
                                <Plus />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty>
                    لا يوجد أصناف مطابقة. أضف الأصناف ووارد المخزون من قسم المشتريات أولاً.
                  </Empty>
                )}
              </section>
              <aside className="ui-card special-cart pharmacy-cart">
                <div className="pharmacy-card-heading pharmacy-invoice-heading">
                  <h2>
                    <ReceiptText size={22} />
                    الفاتورة الحالية
                  </h2>
                  <span className="pharmacy-item-count">{number(cart.length)} أصناف</span>
                  <button className="ui-button secondary" type="button" onClick={() => {
                    setInvoiceStatus('held'); setSaleTab('invoices');
                  }}>
                    <Pause size={16} /> المعلّقة ({heldSales.length})
                  </button>
                </div>
                <div className="pharmacy-customer-field">
                  <span>العميل</span>
                  <span className="pharmacy-customer-row">
                    <select
                      aria-label="عميل الفاتورة"
                      value={selectedContact}
                      onChange={(e) => setSelectedContact(e.target.value)}
                    >
                      <option value="">زبون نقدي</option>
                      {customers.map((c) => (
                        <option value={c.id} key={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="إضافة عميل جديد"
                      title="إضافة عميل جديد"
                      onClick={() => setModal('customer')}
                    >
                      <UserPlus size={20} />
                    </button>
                  </span>
                </div>
                {cart.length ? (
                  <div className="pharmacy-cart-lines">
                    <div className="pharmacy-cart-head" aria-hidden="true">
                      <span>الدواء</span>
                      <span>الكمية</span>
                      <span>السعر</span>
                      <span>الإجمالي</span>
                    </div>
                    {cart.map((l) => {
                      const p = products.find((p) => p.id === l.id)!,
                        unit = selectedUnit(p, l.unit);
                      return (
                        <div className="special-cart-line pharmacy-cart-line" key={l.id}>
                          <div className="pharmacy-line-product">
                            <b>{p.name}</b>
                            {p.active === false && <span className="special-badge warn">مؤرشف</span>}
                            <select
                              aria-label={'وحدة البيع — ' + p.name}
                              value={unit.label}
                              onChange={(e) =>
                                setCart((old) =>
                                  old.map((x) =>
                                    x.id !== p.id
                                      ? x
                                      : {
                                          ...x,
                                          unit: e.target.value,
                                          quantity: Math.min(
                                            x.quantity,
                                            Math.floor(stock(p) / selectedUnit(p, e.target.value).factor),
                                          ),
                                        },
                                  ),
                                )
                              }
                            >
                              {[{ label: p.unit, factor: 1, price: p.price }, ...(p.units || [])].map((u) => (
                                <option value={u.label} key={u.label} disabled={stock(p) < u.factor}>
                                  {u.label} — {money(u.price)}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="pharmacy-quantity">
                            <button
                              className="icon-button"
                              aria-label={'تقليل ' + p.name}
                              disabled={l.quantity === 1}
                              onClick={() => setCart((old) => old.map((x) =>
                                x.id === l.id ? { ...x, quantity: x.quantity - 1 } : x,
                              ))}
                            >
                              <Minus size={15} />
                            </button>
                            <span>{number(l.quantity)}</span>
                            <button
                              className="icon-button"
                              aria-label={'زيادة ' + p.name}
                              disabled={l.quantity >= Math.floor(stock(p) / unit.factor)}
                              onClick={() => add(p)}
                            >
                              <Plus size={15} />
                            </button>
                          </div>
                          <span className="pharmacy-line-price">{money(unit.price)}</span>
                          <strong className="pharmacy-line-total">{money(unit.price * l.quantity)}</strong>
                          <button
                            className="icon-button pharmacy-remove-line"
                            aria-label={'حذف ' + p.name}
                            onClick={() => setCart((old) => old.filter((x) => x.id !== l.id))}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <Empty>ابحث عن دواء وأضفه للفاتورة.</Empty>
                )}
                <div className={cart.length ? 'special-checkout has-items pharmacy-checkout' : 'special-checkout pharmacy-checkout'}>
                  <div className="pharmacy-totals">
                    <span>المجموع الفرعي <b>{money(total)}</b></span>
                    <span>الخصم <b>{money(0)}</b></span>
                    <div className="special-total">
                      <span>الإجمالي</span>
                      <strong>{money(total)}</strong>
                    </div>
                  </div>
                  <div className="pharmacy-payment-methods" role="group" aria-label="طريقة الدفع">
                    <span>طريقة الدفع</span>
                    <button type="button" aria-pressed={checkoutMethod === 'cash'} onClick={() => setCheckoutMethod('cash')}>
                      <Banknote size={17} /> نقدي
                    </button>
                    <button type="button" aria-pressed={checkoutMethod === 'card'} onClick={() => setCheckoutMethod('card')}>
                      <CreditCard size={17} /> بطاقة
                    </button>
                    <button type="button" aria-pressed={checkoutMethod === 'credit'} onClick={() => setCheckoutMethod('credit')}>
                      <CalendarClock size={17} /> آجل
                    </button>
                  </div>
                  <button
                    className="ui-button pharmacy-complete-sale"
                    disabled={!cart.length || holding || (checkoutMethod === 'credit' && !selectedContact)}
                    onClick={() => setModal('sale')}
                  >
                    <ShoppingCart size={18} /> إتمام البيع <kbd>F2</kbd>
                  </button>
                  <div className="pharmacy-checkout-actions">
                    <button type="button" className="ui-button secondary"
                      disabled={!cart.length || holding}
                      onClick={() => void holdInvoice()}>
                      <Pause size={17} /> {holding ? 'جارٍ الحفظ…' : 'تعليق الفاتورة'} <kbd>F3</kbd>
                    </button>
                    <button type="button" className="ui-button secondary"
                      disabled={!cart.length || holding}
                      onClick={() => setCart([])}>
                      <Trash2 size={17} /> تفريغ الفاتورة <kbd>F4</kbd>
                    </button>
                  </div>
                </div>
                <p className="special-help">
                  {checkoutMethod === 'credit' && !selectedContact
                    ? 'اختر عميلاً مسجلاً حتى تتمكن من إكمال البيع الآجل.'
                    : 'البيع الآجل يتطلب اختيار عميل، والمنتهي غير متاح للبيع.'}
                </p>
                <button className="ui-button secondary" type="button"
                  onClick={() => setShowShifts((open) => !open)}
                  aria-expanded={showShifts}>
                  {showShifts ? 'إخفاء إدارة الوردية' : 'إدارة الوردية'}
                </button>
              </aside>
            </div>
          )}
        </>
      )}
      {view === 'sales' && saleTab === 'invoices' && (
        <div className="pharmacy-invoices-workspace">
          <div className="special-stats pharmacy-invoice-stats">
            <section className="ui-card">
              <ShoppingCart size={22} />
              <span>مبيعات اليوم</span>
              <strong>{money(sales.filter((invoice) => invoice.day === today).reduce((sum, invoice) => sum + invoiceNet(invoice), 0))}</strong>
            </section>
            <section className="ui-card">
              <FileText size={22} />
              <span>عدد الفواتير</span>
              <strong>{number(sales.filter((invoice) => invoice.day === today).length)}</strong>
            </section>
            <section className="ui-card">
              <CircleDollarSign size={22} />
              <span>المقبوض اليوم</span>
              <strong>{money(sales.flatMap((invoice) => invoice.receipts).filter((receipt) => receipt.day === today).reduce((sum, receipt) => sum + receipt.amount, 0))}</strong>
            </section>
            <section className="ui-card">
              <Clock3 size={22} />
              <span>الآجل اليوم</span>
              <strong>{money(sales.filter((invoice) => invoice.day === today).reduce((sum, invoice) => sum + invoiceBalance(invoice), 0))}</strong>
            </section>
          </div>

          <section className="ui-card pharmacy-invoice-filters">
            <div className="pharmacy-card-heading">
              <h2>تصفية الفواتير</h2>
              <ExportButton rows={filteredSales} />
            </div>
            <div className="pharmacy-invoice-filter-grid">
              <SearchBox value={invoiceSearch} onChange={setInvoiceSearch} label="ابحث برقم الفاتورة أو اسم العميل" />
              <label>
                من تاريخ
                <input type="date" value={invoiceFrom} max={invoiceTo} onChange={(event) => setInvoiceFrom(event.target.value)} />
              </label>
              <label>
                إلى تاريخ
                <input type="date" value={invoiceTo} min={invoiceFrom} max={today} onChange={(event) => setInvoiceTo(event.target.value)} />
              </label>
              <div className="pharmacy-invoice-status" role="group" aria-label="حالة الفاتورة">
                {([
                  ['all', 'الكل'],
                  ['paid', 'مكتملة'],
                  ['credit', 'آجلة'],
                  ['held', 'معلّقة'],
                ] as const).map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={invoiceStatus === id}
                    onClick={() => setInvoiceStatus(id)}>
                    {label}{id === 'held' ? ` (${number(heldSales.length)})` : ''}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {!!heldSales.length && (
            <section className="pharmacy-held-strip">
              <div>
                <b>الفواتير المعلّقة ({number(heldSales.length)})</b>
                <span>فواتير محفوظة بانتظار استكمال البيع.</span>
              </div>
              <button className="ui-button secondary" type="button"
                onClick={() => setInvoiceStatus(invoiceStatus === 'held' ? 'all' : 'held')}>
                {invoiceStatus === 'held' ? 'عرض الفواتير المكتملة' : 'عرض المعلّقة'}
              </button>
            </section>
          )}

          {invoiceStatus === 'held' ? (
            <div className="pharmacy-invoice-layout">
              <section className="ui-card pharmacy-held-cards">
                <h2>الفواتير المعلّقة</h2>
                {heldSales.map((held) => (
                  <button key={held.id} type="button"
                    className={selectedHeldId === held.id ? 'pharmacy-held-card selected' : 'pharmacy-held-card'}
                    onClick={() => setSelectedHeldId(held.id)}>
                    <span dir="ltr">HLD-{held.id.slice(0, 8).toUpperCase()}</span>
                    <b>{contactName(held.contactId)}</b>
                    <small>{number(held.lines.length)} أصناف · {date(held.createdAt)}</small>
                    <strong>{money(held.lines.reduce((sum, line) => sum + line.price * line.quantity, 0))}</strong>
                  </button>
                ))}
              </section>
              <aside className="ui-card pharmacy-invoice-detail">
                <h2>تفاصيل الفاتورة المعلّقة</h2>
                {selectedHeld ? (
                  <>
                    <div className="pharmacy-detail-meta">
                      <span>الرقم <b dir="ltr">HLD-{selectedHeld.id.slice(0, 8).toUpperCase()}</b></span>
                      <span>العميل <b>{contactName(selectedHeld.contactId)}</b></span>
                      <span>حُفظت <b>{date(selectedHeld.createdAt)}</b></span>
                    </div>
                    <div className="pharmacy-detail-lines">
                      {selectedHeld.lines.map((line, index) => (
                        <div key={index}>
                          <b>{products.find((product) => product.id === line.productId)?.name || 'صنف غير متاح'}</b>
                          <span>{number(line.quantity)} × {line.unit}</span>
                          <strong>{money(line.price * line.quantity)}</strong>
                        </div>
                      ))}
                    </div>
                    <div className="special-total">
                      <span>الإجمالي وقت التعليق</span>
                      <strong>{money(selectedHeld.lines.reduce((sum, line) => sum + line.price * line.quantity, 0))}</strong>
                    </div>
                    <div className="pharmacy-detail-actions">
                      <button className="ui-button" onClick={() => resumeHeld(selectedHeld)}>
                        <Play size={17} /> استكمال البيع
                      </button>
                      <button className="ui-button secondary" onClick={() => void cancelHeld(selectedHeld.id)}>
                        <Trash2 size={17} /> إلغاء المعلّقة
                      </button>
                    </div>
                  </>
                ) : <Empty>اختر فاتورة معلّقة لعرض تفاصيلها.</Empty>}
              </aside>
            </div>
          ) : (
            <div className="pharmacy-invoice-layout">
              <section className="ui-card pharmacy-invoice-list">
                <div className="special-table-wrap">
                  <table className="ui-table">
                    <thead>
                      <tr>
                        <th>رقم الفاتورة</th>
                        <th>العميل</th>
                        <th>التاريخ</th>
                        <th>الإجمالي</th>
                        <th>المدفوع</th>
                        <th>الحالة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSales.map((invoice) => {
                        const balance = invoiceBalance(invoice),
                          paid = invoicePaid(invoice);
                        return (
                          <tr key={invoice.id} className={selectedInvoice?.id === invoice.id ? 'selected' : ''}
                            onClick={() => setSelectedInvoiceId(invoice.id)}>
                            <td><b dir="ltr">{invoice.reference}</b></td>
                            <td>{contactName(invoice.contactId)}</td>
                            <td>{date(invoice.day)}</td>
                            <td>{money(invoiceNet(invoice))}</td>
                            <td>{money(paid)}</td>
                            <td>
                              <span className={balance > 0 ? 'special-badge warn' : 'special-badge'}>
                                {balance > 0 ? 'آجلة' : 'مكتملة'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {!filteredSales.length && <Empty>لا توجد فواتير ضمن الفلاتر المحددة.</Empty>}
              </section>
              <aside className="ui-card pharmacy-invoice-detail">
                {selectedInvoice ? (
                  <>
                    <div className="pharmacy-card-heading">
                      <h2>تفاصيل الفاتورة <span dir="ltr">{selectedInvoice.reference}</span></h2>
                      <span className={invoiceBalance(selectedInvoice) > 0 ? 'special-badge warn' : 'special-badge'}>
                        {invoiceBalance(selectedInvoice) > 0 ? 'آجلة' : 'مكتملة'}
                      </span>
                    </div>
                    <div className="pharmacy-detail-meta">
                      <span>العميل <b>{contactName(selectedInvoice.contactId)}</b></span>
                      <span>التاريخ <b>{date(selectedInvoice.day)}</b></span>
                    </div>
                    <div className="pharmacy-detail-lines">
                      {selectedInvoice.lines.map((line, index) => (
                        <div key={index}>
                          <b>{line.name}</b>
                          <span>{number(line.quantity)} × {money(line.price)}</span>
                          <strong>{money(line.price * line.quantity)}</strong>
                        </div>
                      ))}
                    </div>
                    <div className="pharmacy-detail-totals">
                      <span>المجموع <b>{money(invoiceNet(selectedInvoice))}</b></span>
                      <span>المدفوع <b>{money(invoicePaid(selectedInvoice))}</b></span>
                      <span className={invoiceBalance(selectedInvoice) > 0 ? 'due' : ''}>
                        المتبقي <b>{money(invoiceBalance(selectedInvoice))}</b>
                      </span>
                    </div>
                    {invoiceBalance(selectedInvoice) > 0 && (
                      <p className="pharmacy-due-notice">توجد مبالغ مستحقة على هذه الفاتورة.</p>
                    )}
                    <div className="pharmacy-detail-actions">
                      <button className="ui-button" onClick={() => setPreviewInvoice(selectedInvoice)}>
                        <Printer size={17} /> طباعة الفاتورة
                      </button>
                      {invoiceBalance(selectedInvoice) > 0 && (
                        <button className="ui-button secondary" onClick={() => openReceipt(selectedInvoice)}>
                          <CircleDollarSign size={17} /> تسجيل دفعة
                        </button>
                      )}
                      <button className="ui-button secondary" onClick={() => {
                        setReturnInvoiceId(selectedInvoice.id);
                        setSaleTab('returns');
                      }}>
                        <RotateCcw size={17} /> فتح المرتجع
                      </button>
                    </div>
                  </>
                ) : <Empty>اختر فاتورة من القائمة لعرض تفاصيلها.</Empty>}
              </aside>
            </div>
          )}
        </div>
      )}
      {view === 'inventory' && (
        <div className="pharmacy-inventory-workspace">
          <div className="tabs pharmacy-inventory-tabs" role="tablist" aria-label="أقسام الأدوية والمخزون">
            {([
              ['products', 'الأدوية والأصناف', <Package size={18} key="products-icon" />],
              ['batches', 'التشغيلات والصلاحية', <CalendarClock size={18} key="batches-icon" />],
              ['stocktake', 'الجرد', <FileText size={18} key="stocktake-icon" />],
              ['movements', 'حركة المخزون', <RotateCcw size={18} key="movements-icon" />],
            ] as const).map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={inventoryTab === id}
                onClick={() => {
                  setInventoryTab(id);
                  setFilter('all');
                  setSearch('');
                }}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>

          {inventoryTab === 'products' && (
            <>
              <div className="special-toolbar pharmacy-inventory-actions">
                <p>إدارة الأدوية والأصناف ووحدات البيع</p>
                {can('pharmacy.manage') && (
                  <button className="ui-button" onClick={() => setModal('product')}>
                    <Plus size={19} />
                    إضافة دواء
                  </button>
                )}
              </div>
              <Stats
                items={[
                  { label: 'إجمالي الأصناف', value: products.length },
                  {
                    label: 'مخزون منخفض',
                    value: products.filter((p) => stock(p) > 0 && stock(p) <= p.lowThreshold).length,
                    warning: true,
                  },
                  {
                    label: 'نافد من المخزون',
                    value: products.filter((p) => stock(p) === 0).length,
                    warning: true,
                  },
                  { label: 'قيمة المخزون الموثقة', value: money(stockValue) },
                ]}
              />
              <div className="pharmacy-inventory-layout">
                <section className="ui-card pharmacy-inventory-list">
                  <div className="pharmacy-inventory-filters">
                    <SearchBox
                      value={search}
                      onChange={setSearch}
                      label="ابحث باسم الدواء أو الاسم العلمي أو الباركود"
                    />
                    <label>
                      حالة المخزون
                      <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                        <option value="all">الكل</option>
                        <option value="low">مخزون منخفض</option>
                        <option value="expiry">صلاحية قريبة</option>
                        <option value="expired">منتهي الصلاحية</option>
                      </select>
                    </label>
                  </div>
                  {filtered.length ? (
                    <div className="special-table-wrap">
                      <table className="ui-table pharmacy-inventory-table">
                        <thead>
                          <tr>
                            <th>الصنف</th>
                            <th>التصنيف</th>
                            <th>وحدة البيع</th>
                            <th>المتاح</th>
                            <th>سعر البيع</th>
                            <th>الحالة</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filtered.map((p) => {
                            const available = stock(p);
                            return (
                              <tr
                                key={p.id}
                                className={selectedInventoryProductId === p.id ? 'selected' : ''}
                                tabIndex={0}
                                onClick={() => setSelectedInventoryProductId(p.id)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter' || event.key === ' ')
                                    setSelectedInventoryProductId(p.id);
                                }}
                              >
                                <td>
                                  <b>{p.name}</b>
                                  <small>{p.scientificName} · {p.strength}</small>
                                  <small dir="ltr">{p.barcode}</small>
                                </td>
                                <td>{p.scientificName || 'غير مصنّف'}</td>
                                <td>{p.unit}</td>
                                <td><b>{number(available)}</b> {p.unit}</td>
                                <td>{money(p.price)}</td>
                                <td>
                                  <span className={'special-badge ' + (
                                    p.active === false || available <= p.lowThreshold ? 'warn' : 'success'
                                  )}>
                                    {p.active === false
                                      ? 'مؤرشف'
                                      : available === 0
                                        ? 'نافد'
                                        : available <= p.lowThreshold
                                          ? 'مخزون منخفض'
                                          : 'متوفر'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : <Empty>لا توجد أصناف تطابق البحث أو التصفية.</Empty>}
                  <p className="special-help">
                    الرصيد المعروض من التشغيلات الصالحة فقط. الأصناف المنتهية لا تدخل ضمن المتاح للبيع.
                  </p>
                </section>
                {can('pharmacy.manage') && (
                  <PharmacyOperations
                    data={data}
                    view={view}
                    base={base}
                    refresh={refresh}
                    can={can}
                    onPending={onPending}
                    inventoryPane="products"
                    inventoryProductId={selectedInventoryProductId}
                    onInventoryProductSelect={setSelectedInventoryProductId}
                  />
                )}
              </div>
            </>
          )}

          {inventoryTab === 'batches' && (
            <>
              <Stats
                items={[
                  { label: 'التشغيلات النشطة', value: inventoryBatches.filter((b) => b.quantity > 0 && b.expiresOn >= today).length },
                  { label: 'تنتهي خلال ٩٠ يوماً', value: inventoryBatches.filter((b) => b.quantity > 0 && b.expiresOn >= today && b.expiresOn <= near).length, warning: true },
                  { label: 'تشغيلات منتهية', value: inventoryBatches.filter((b) => b.quantity > 0 && b.expiresOn < today).length, warning: true },
                  { label: 'قيمة التشغيلات الموثقة', value: money(stockValue) },
                ]}
              />
              <div className="pharmacy-batches-layout">
                <section className="ui-card pharmacy-inventory-list">
                  <div className="pharmacy-inventory-filters">
                    <SearchBox value={search} onChange={setSearch} label="ابحث عن دواء أو رقم تشغيلة" />
                    <label>
                      حالة الصلاحية
                      <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                        <option value="all">الكل</option>
                        <option value="active">صالح</option>
                        <option value="expiry">قريب الانتهاء</option>
                        <option value="expired">منتهي</option>
                      </select>
                    </label>
                  </div>
                  {inventoryBatches.length ? (
                    <div className="special-table-wrap">
                      <table className="ui-table pharmacy-batches-table">
                        <thead>
                          <tr><th>الصنف</th><th>رقم التشغيلة</th><th>تاريخ الانتهاء</th><th>الكمية</th><th>كلفة الوحدة</th><th>الحالة</th></tr>
                        </thead>
                        <tbody>
                          {inventoryBatches
                            .filter((batch) => {
                              const query = search.trim().toLowerCase();
                              const matchesSearch = !query || (batch.product.name + ' ' + batch.product.scientificName + ' ' + batch.batch).toLowerCase().includes(query);
                              const matchesStatus = filter === 'all' ||
                                (filter === 'active' && batch.expiresOn > near) ||
                                (filter === 'expiry' && batch.expiresOn >= today && batch.expiresOn <= near) ||
                                (filter === 'expired' && batch.expiresOn < today);
                              return matchesSearch && matchesStatus;
                            })
                            .map((batch) => (
                              <tr key={batch.id} className={selectedInventoryBatch?.id === batch.id ? 'selected' : ''}
                                tabIndex={0} onClick={() => setSelectedInventoryBatchId(batch.id)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter' || event.key === ' ') setSelectedInventoryBatchId(batch.id);
                                }}>
                                <td><b>{batch.product.name}</b><small>{batch.product.strength}</small></td>
                                <td dir="ltr"><b>{batch.batch}</b></td>
                                <td>{date(batch.expiresOn)}</td>
                                <td>{number(batch.quantity)} {batch.product.unit}</td>
                                <td>{batch.unitCost === undefined ? 'غير موثقة' : money(batch.unitCost)}</td>
                                <td><span className={'special-badge ' + (batch.expiresOn < today || batch.expiresOn <= near ? 'warn' : 'success')}>
                                  {batch.expiresOn < today ? 'منتهي' : batch.expiresOn <= near ? 'قريب الانتهاء' : 'صالح'}
                                </span></td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  ) : <Empty>لا توجد تشغيلات مسجلة بعد. تظهر التشغيلات عند تسجيل فواتير الشراء.</Empty>}
                </section>
                <aside className="ui-card pharmacy-batch-detail">
                  <h2>تفاصيل التشغيلة {selectedInventoryBatch && <span dir="ltr">{selectedInventoryBatch.batch}</span>}</h2>
                  {selectedInventoryBatch ? (
                    <>
                      <div className="pharmacy-detail-meta">
                        <span>الصنف <b>{selectedInventoryBatch.product.name}</b></span>
                        <span>رقم التشغيلة <b dir="ltr">{selectedInventoryBatch.batch}</b></span>
                        <span>الكمية الحالية <b>{number(selectedInventoryBatch.quantity)} {selectedInventoryBatch.product.unit}</b></span>
                        <span>تاريخ الانتهاء <b>{date(selectedInventoryBatch.expiresOn)}</b></span>
                        <span>كلفة الوحدة <b>{selectedInventoryBatch.unitCost === undefined ? 'غير موثقة' : money(selectedInventoryBatch.unitCost)}</b></span>
                        <span>القيمة <b>{selectedInventoryBatch.unitCost === undefined ? 'غير محسوبة' : money(selectedInventoryBatch.quantity * selectedInventoryBatch.unitCost)}</b></span>
                      </div>
                      <p className="special-help">بيانات الاستلام والمورد والفاتورة لا تُعرض هنا إلا عندما تكون مرتبطة فعلياً بالتشغيلة.</p>
                    </>
                  ) : <Empty>اختر تشغيلة لعرض تفاصيلها.</Empty>}
                </aside>
              </div>
            </>
          )}

          {(inventoryTab === 'stocktake' || inventoryTab === 'movements') && can('pharmacy.manage') && (
            <PharmacyOperations
              data={data}
              view={view}
              base={base}
              refresh={refresh}
              can={can}
              onPending={onPending}
              inventoryPane={inventoryTab}
            />
          )}
          {(inventoryTab === 'stocktake' || inventoryTab === 'movements') && !can('pharmacy.manage') && (
            <Empty>ما عندك صلاحية إدارة المخزون.</Empty>
          )}
        </div>
      )}
      {view === 'purchases' && (
        <>
          <div className="special-toolbar">
            <div className="tabs">
              <button aria-pressed={tab === 'invoices'} onClick={() => setTab('invoices')}>
                فواتير الشراء
              </button>
              <button aria-pressed={tab === 'suppliers'} onClick={() => setTab('suppliers')}>
                الموردون
              </button>
            </div>
            {can('pharmacy.manage') && (
              <div className="actions">
                <button className="ui-button secondary" onClick={() => setModal('supplier')}>
                  إضافة مورد
                </button>
                <button
                  className="ui-button"
                  disabled={!products.length || !suppliers.length}
                  onClick={() => setModal('purchase')}
                >
                  <Plus size={18} />
                  فاتورة شراء جديدة
                </button>
              </div>
            )}
          </div>
          <Stats
            items={[
              {
                label: 'إجمالي المشتريات',
                value: money(purchases.reduce((v, i) => v + invoiceNet(i), 0)),
              },
              {
                label: 'مستحقات الموردين',
                value: money(purchases.reduce((v, i) => v + invoiceBalance(i), 0)),
              },
              { label: 'الموردون', value: suppliers.length },
            ]}
          />
          {!suppliers.length && (
            <p className="special-notice">
              أضف مورّداً وصنفاً أولاً، وبعدها تگدر تسجّل فاتورة شراء وتشغيلاتها.
            </p>
          )}
          <section className="ui-card">
            {tab === 'invoices' ? (
              documentList(purchases)
            ) : suppliers.length ? (
              suppliers.map((c) => (
                <div className="special-list-row" key={c.id}>
                  <Truck size={22} />
                  <b>{c.name}</b>
                  <span>{c.phone || 'بدون هاتف'}</span>
                  <span>
                    {money(
                      purchases
                        .filter((i) => i.contactId === c.id)
                        .reduce((v, i) => v + invoiceBalance(i), 0),
                    )}{' '}
                    مستحق
                  </span>
                </div>
              ))
            ) : (
              <Empty />
            )}
          </section>
        </>
      )}
      {view === 'customers' && (
        <>
          <div className="special-toolbar">
            <p>متابعة العملاء والبيع الآجل والتسديدات</p>
            {can('pharmacy.sell') && (
              <button className="ui-button" onClick={() => setModal('customer')}>
                <Plus size={18} />
                إضافة عميل
              </button>
            )}
          </div>
          <Stats
            items={[
              {
                label: 'إجمالي الديون',
                value: money(sales.reduce((v, i) => v + invoiceBalance(i), 0)),
              },
              { label: 'العملاء', value: customers.length },
              {
                label: 'تسديدات اليوم',
                value: money(
                  sales
                    .flatMap((i) => i.receipts)
                    .filter((r) => r.day === today)
                    .reduce((v, r) => v + r.amount, 0),
                ),
              },
            ]}
          />
          <section className="ui-card">
            <SearchBox value={search} onChange={setSearch} label="ابحث باسم العميل أو الهاتف" />
            {customers
              .filter((c) => (c.name + c.phone).includes(search))
              .map((c) => (
                <div key={c.id} className="special-list-row">
                  <div>
                    <b>{c.name}</b>
                    <small>{c.phone || 'بدون هاتف'}</small>
                  </div>
                  <span>
                    {money(
                      sales
                        .filter((i) => i.contactId === c.id)
                        .reduce((v, i) => v + invoiceBalance(i), 0),
                    )}{' '}
                    متبقي
                  </span>
                  <button className="ui-button secondary" onClick={() => setSelectedContact(c.id)}>
                    كشف الحساب
                  </button>
                </div>
              ))}
            {!customers.length && <Empty />}
          </section>
          {selectedContact && (
            <section className="ui-card">
              <h2>كشف حساب {contactName(selectedContact)}</h2>
              {documentList(sales.filter((i) => i.contactId === selectedContact))}
            </section>
          )}
        </>
      )}
      {view === 'reports' && (
        <>
          {!can('finance.manage') ? (
            <Empty>الحسابات والتقارير متاحة للحسابات المخوّلة فقط.</Empty>
          ) : (
            <>
              <div className="special-toolbar">
                <p>الفواتير والتحصيل حسب تاريخ الاستلام</p>
                <ExportButton rows={data.invoices} />
              </div>
              <Stats
                items={[
                  {
                    label: 'إجمالي المبيعات',
                    value: money(sales.reduce((v, i) => v + invoiceNet(i), 0)),
                  },
                  {
                    label: 'المقبوض اليوم',
                    value: money(
                      sales
                        .flatMap((i) => i.receipts)
                        .filter((r) => r.day === today)
                        .reduce((v, r) => v + r.amount, 0),
                    ),
                  },
                  {
                    label: 'ديون العملاء',
                    value: money(sales.reduce((v, i) => v + invoiceBalance(i), 0)),
                  },
                  {
                    label: 'مستحقات الموردين',
                    value: money(purchases.reduce((v, i) => v + invoiceBalance(i), 0)),
                  },
                ]}
              />
              <section className="ui-card">
                <h2>سجل الفواتير والدفعات</h2>
                {documentList(data.invoices)}
              </section>
              <p className="special-notice">
                الكشف أعلاه لكل السجل. استخدم فترة العمليات أدناه لحساب الربح والمصروفات والتدفقات
                وCSV المصفّى؛ تظهر الكلفة عند وجود تخصيص تشغيلات موثق، للفواتير الجديدة أو التاريخية
                التي طابقها المالك مع مستندها الأصلي.
              </p>
            </>
          )}
        </>
      )}
      {(['purchases', 'reports'].includes(view) || (view === 'sales' && (saleTab === 'returns' || (saleTab === 'pos' && showShifts)))) && (
        <PharmacyOperations
          data={data}
          view={view}
          base={base}
          refresh={refresh}
          can={can}
          onPending={onPending}
          salePane={saleTab === 'returns' ? 'returns' : 'shifts'}
          returnInvoiceId={returnInvoiceId}
        />
      )}
      {modal === 'product' && (
        <EntryDialog
          title="إضافة دواء"
          fields={productFields}
          onClose={close}
          onSave={async (d) => {
            await api(base + '/products', {
              ...d,
              price: Number(d.price),
              lowThreshold: Number(d.lowThreshold),
            });
            await done();
          }}
        />
      )}
      {(modal === 'supplier' || modal === 'customer') && (
        <EntryDialog
          title={modal === 'supplier' ? 'إضافة مورد' : 'إضافة عميل'}
          fields={[
            { name: 'name', label: 'الاسم' },
            { name: 'phone', label: 'رقم الهاتف', required: false },
          ]}
          onClose={close}
          onSave={async (d) => {
            await api(base + '/contacts', { ...d, kind: modal });
            await done();
          }}
        />
      )}
      {modal === 'purchase' && (
        <PurchaseDialog
          products={products.filter((p) => p.active !== false)}
          suppliers={suppliers}
          base={base}
          onClose={close}
          onDone={done}
        />
      )}
      {modal === 'sale' && (
        <EntryDialog
          title="تأكيد البيع"
          notice={'الإجمالي ' + money(total) + ' — ' + contactName(selectedContact || null)}
          fields={[
            {
              name: 'paid',
              label: 'المبلغ المقبوض (د.ع)',
              type: 'number',
              value: checkoutMethod === 'credit' ? 0 : total,
              max: total,
            },
            {
              name: 'method',
              label: 'طريقة الدفع',
              value: checkoutMethod === 'credit' ? 'cash' : checkoutMethod,
              options: [
                { value: 'cash', label: 'نقداً' },
                { value: 'card', label: 'بطاقة' },
                { value: 'transfer', label: 'تحويل' },
              ],
            },
          ]}
          onClose={close}
          onSave={async (d, requestKey) => {
            const sold = (await api(base + '/sales', {
              contactId: selectedContact || null,
              heldSaleId: heldSaleId || undefined,
              requestKey,
              paid: Number(d.paid),
              method: d.method,
              lines: cart.map((l) => ({
                productId: l.id,
                quantity: l.quantity,
                unit: l.unit,
                version: products.find((p) => p.id === l.id)?.version,
              })),
            })) as SpecialistInvoice;
            setCart([]);
            setHeldSaleId(null);
            setSelectedContact('');
            setSelectedHeldId(null);
            setSearch('');
            await done();
            setSaleMessage('تم إتمام البيع بنجاح. الكاشير جاهز للزبون التالي.');
            if (shouldAutoPrint(data.branch.id)) {
              setAutoPrintInvoice({
                ...sold,
                receipts: Number(d.paid) > 0
                  ? [{ id: requestKey, day: baghdadDay(), amount: Number(d.paid) }]
                  : [],
              });
            }
          }}
        />
      )}
      {autoPrintInvoice && (
        <InvoicePreview invoice={autoPrintInvoice} autoPrint
          onClose={() => setAutoPrintInvoice(null)} />
      )}
      {previewInvoice && (
        <InvoicePreview invoice={previewInvoice} onClose={() => setPreviewInvoice(null)} />
      )}
      {modal === 'receipt' && receipt && (
        <EntryDialog
          title="تسجيل دفعة"
          fields={receiptFields(receipt)}
          onClose={close}
          onSave={async (d, requestKey) => {
            await api(base + '/invoices/' + receipt.id + '/receipts', {
              amount: Number(d.amount),
              day: d.day,
              method: d.method,
              requestKey,
            });
            await done();
          }}
        />
      )}
    </>
  );
}
function PurchaseDialog({
  products,
  suppliers,
  base,
  onClose,
  onDone,
}: {
  products: SpecialistProduct[];
  suppliers: SpecialistData['contacts'];
  base: string;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [lines, setLines] = useState([0]),
    [selected, setSelected] = useState<Record<number, string>>({});
  return (
    <EntryDialog
      title="فاتورة شراء جديدة"
      notice="الكمية بالوحدة المختارة والتكلفة للوحدة الأساسية؛ كل سطر تشغيلة بصلاحية واضحة. راجع معامل التحويل قبل الحفظ."
      fields={[
        {
          name: 'contactId',
          label: 'المورد',
          value: suppliers[0]?.id,
          options: suppliers.map((c) => ({ value: c.id, label: c.name })),
        },
        { name: 'day', label: 'تاريخ الشراء', type: 'date', value: baghdadDay() },
        { name: 'paid', label: 'المدفوع (د.ع)', type: 'number', value: 0 },
        {
          name: 'method',
          label: 'طريقة الدفع',
          value: 'cash',
          options: [
            { value: 'cash', label: 'نقداً' },
            { value: 'card', label: 'بطاقة' },
            { value: 'transfer', label: 'تحويل' },
          ],
        },
      ]}
      onClose={onClose}
      onSave={async (d, requestKey) => {
        await api(base + '/purchases', {
          contactId: d.contactId,
          day: d.day,
          paid: Number(d.paid),
          method: d.method,
          requestKey,
          lines: lines.map((i) => ({
            productId: d['product' + i],
            version: products.find((p) => p.id === d['product' + i])?.version,
            unit: d['unit' + i],
            batch: d['batch' + i],
            expiresOn: d['expires' + i],
            quantity: Number(d['quantity' + i]),
            unitCost: Number(d['cost' + i]),
          })),
        });
        await onDone();
      }}
    >
      <div className="full special-purchase-lines">
        {lines.map((i, n) => (
          <fieldset key={i}>
            <legend>تشغيلة {number(n + 1)}</legend>
            <label>
              الصنف
              <select
                name={'product' + i}
                required
                value={selected[i] || products[0]?.id}
                onChange={(e) => setSelected((v) => ({ ...v, [i]: e.target.value }))}
              >
                {products.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name} — {p.unit}
                  </option>
                ))}
              </select>
            </label>
            <label>
              وحدة الشراء
              <select key={selected[i]} name={'unit' + i}>
                {(() => {
                  const p = products.find((p) => p.id === (selected[i] || products[0]?.id));
                  return p
                    ? [{ label: p.unit, factor: 1 }, ...(p.units || [])].map((u) => (
                        <option key={u.label} value={u.label}>
                          {u.label} = {u.factor} {p.unit}
                        </option>
                      ))
                    : null;
                })()}
              </select>
            </label>
            <label>
              رقم التشغيلة
              <input dir="auto" name={'batch' + i} minLength={2} maxLength={160} required />
            </label>
            <label>
              تاريخ الصلاحية
              <input name={'expires' + i} type="date" min={baghdadDay()} required />
            </label>
            <label>
              الكمية
              <input
                name={'quantity' + i}
                type="number"
                min={1}
                max={100000}
                defaultValue={1}
                required
              />
            </label>
            <label>
              تكلفة الوحدة (د.ع)
              <input name={'cost' + i} type="number" min={0} max={1000000000} required />
            </label>
            {lines.length > 1 && (
              <button
                type="button"
                className="ui-button secondary"
                onClick={() => setLines((v) => v.filter((x) => x !== i))}
              >
                حذف السطر
              </button>
            )}
          </fieldset>
        ))}
        <button
          type="button"
          className="ui-button secondary"
          disabled={lines.length >= 100}
          onClick={() => setLines((v) => [...v, Math.max(...v) + 1])}
        >
          إضافة تشغيلة
        </button>
      </div>
    </EntryDialog>
  );
}


