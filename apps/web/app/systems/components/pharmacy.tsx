'use client';
import { useEffect, useRef, useState } from 'react';
import PharmacyOperations from './pharmacy-ops';
import {
  invoiceNet,
  invoicePaid,
  invoiceBalance,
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
  UserRoundPlus,
} from 'lucide-react';
import type {
  SpecialistData,
  SpecialistProduct,
  SpecialistInvoice,
  PharmacyHeldSale,
} from '../../../../../packages/contracts/src/specialist';
import { baghdadDay, addDays } from '../../../../../packages/config/src/clinic-time';
import SettingsTabs from '../../components/ui/settings-tabs';
import { PharmacyBatches, PharmacyMovements } from './pharmacy-ops/inventory-tables';
import { PharmacyPagination } from './pharmacy-ops/pagination';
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
  onDraftChange: (hasDraft: boolean) => void;
};
const stock = (p: SpecialistProduct) =>
  p.batches.filter((b) => b.expiresOn >= baghdadDay()).reduce((v, b) => v + b.quantity, 0);
const stockFilters = [
  ['all', 'الكل'],
  ['expired', 'منتهي الصلاحية'],
  ['expiry', 'صلاحية قريبة'],
  ['low', 'مخزون منخفض'],
] as const;
type StockFilter = (typeof stockFilters)[number][0];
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
export default function Pharmacy({
  data,
  view,
  base,
  refresh,
  can,
  go,
  onPending,
  onDraftChange,
}: Props) {
  const [salesSearch, setSalesSearch] = useState(''),
    [stockSearch, setStockSearch] = useState(''),
    [customerSearch, setCustomerSearch] = useState(''),
    [filter, setFilter] = useState<StockFilter>('all'),
    [inventoryTab, setInventoryTab] = useState('products'),
    [batchFilter, setBatchFilter] = useState<'all' | 'soon' | 'expired'>('all'),
    [movementBatch, setMovementBatch] = useState(''),
    [inventoryPage, setInventoryPage] = useState(0),
    [inventoryPageSize, setInventoryPageSize] = useState(10),
    [tab, setTab] = useState('invoices'),
    [modal, setModal] = useState(''),
    [receipt, setReceipt] = useState<SpecialistInvoice | null>(null),
    [selectedContact, setSelectedContact] = useState(''),
    [cart, setCart] = useState<{ id: string; quantity: number; unit?: string }[]>([]),
    [saleTab, setSaleTab] = useState<'pos' | 'invoices' | 'returns'>('pos'),
    [invoiceFilter, setInvoiceFilter] = useState<'all' | 'complete' | 'credit' | 'held'>('all'),
    [invoiceSearch, setInvoiceSearch] = useState(''),
    [invoicePage, setInvoicePage] = useState(0),
    [productPage, setProductPage] = useState(0),
    [selectedSaleId, setSelectedSaleId] = useState(''),
    [previewSale, setPreviewSale] = useState(false),
    [heldSaleId, setHeldSaleId] = useState<string | null>(null),
    [selectedHeldId, setSelectedHeldId] = useState<string | null>(null),
    [holding, setHolding] = useState(false),
    [saleMessage, setSaleMessage] = useState(''),
    [showShifts, setShowShifts] = useState(false),
    [autoPrintInvoice, setAutoPrintInvoice] = useState<SpecialistInvoice | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const holdInFlight = useRef(false);
  useEffect(() => {
    if (view === 'sales' && saleTab === 'pos' && !modal && !autoPrintInvoice) {
      searchRef.current?.focus();
    }
  }, [view, saleTab, modal, autoPrintInvoice]);
  const hasDraft = cart.length > 0 || modal !== '';
  useEffect(() => {
    onDraftChange(hasDraft);
    return () => onDraftChange(false);
  }, [hasDraft, onDraftChange]);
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
  const isLow = (p: SpecialistProduct) => stock(p) <= p.lowThreshold;
  const isNearExpiry = (p: SpecialistProduct) =>
    p.batches.some((b) => b.quantity > 0 && b.expiresOn >= today && b.expiresOn <= near);
  const isExpired = (p: SpecialistProduct) =>
    p.batches.some((b) => b.quantity > 0 && b.expiresOn < today);
  const search = view === 'sales' ? salesSearch : stockSearch;
  const filtered = products.filter(
    (p) =>
      (view !== 'sales' || p.active !== false) &&
      (p.name + ' ' + p.scientificName + ' ' + p.barcode + ' ' + p.strength)
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (view === 'sales' ||
        filter === 'all' ||
        (filter === 'low' && p.active !== false && isLow(p)) ||
        (filter === 'expiry' && isNearExpiry(p)) ||
        (filter === 'expired' && isExpired(p))),
  );
  const currentInventoryPage = Math.min(
    inventoryPage,
    Math.max(0, Math.ceil(filtered.length / inventoryPageSize) - 1),
  );
  const currentProductPage = Math.min(productPage, Math.max(0, Math.ceil(filtered.length / 8) - 1));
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
  const basketLines = () =>
    cart.map((line) => ({
      productId: line.id,
      quantity: line.quantity,
      unit: selectedUnit(
        products.find((p) => p.id === line.id)!,
        line.unit,
      ).label,
    }));
  const holdInvoice = async () => {
    if (!cart.length || holdInFlight.current) return;
    holdInFlight.current = true;
    setHolding(true);
    setSaleMessage('');
    try {
      await api(
        base + '/held-sales' + (heldSaleId ? '/' + heldSaleId : ''),
        {
          contactId: selectedContact || null,
          lines: basketLines(),
        },
        heldSaleId ? 'PATCH' : 'POST',
      );
      setCart([]);
      setHeldSaleId(null);
      setSelectedContact('');
      setSalesSearch('');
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
  const resumeHeld = (held: PharmacyHeldSale) => {
    if (cart.length && !window.confirm('عندك فاتورة حالية. تريد تتركها وتستكمل الفاتورة المعلّقة؟'))
      return;
    const next: { id: string; quantity: number; unit: string }[] = [];
    const changed: string[] = [];
    for (const line of held.lines) {
      const product = products.find((p) => p.id === line.productId);
      if (!product || product.active === false) {
        window.alert('أحد أصناف الفاتورة لم يعد متاحاً. راجع المخزون أولاً.');
        return;
      }
      const unit = [
        { label: product.unit, factor: 1, price: product.price },
        ...(product.units || []),
      ].find((u) => u.label === line.unit);
      if (!unit || stock(product) < line.quantity * unit.factor) {
        window.alert(
          'الكمية أو وحدة البيع لم تعد متاحة ضمن التشغيلات الصالحة. راجع المخزون أولاً.',
        );
        return;
      }
      if (unit.price !== line.price || product.version !== line.version) changed.push(product.name);
      next.push({ id: product.id, unit: unit.label, quantity: line.quantity });
    }
    if (
      changed.length &&
      !window.confirm(
        'تغيّر سعر أو إعداد بعض الأصناف: ' +
          changed.join('، ') +
          '. سيتم احتساب الأسعار الحالية. هل تريد الاستمرار؟',
      )
    )
      return;
    setCart(next);
    setSalesSearch('');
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
  const documentList = (
    rows: SpecialistInvoice[],
    onSelect?: (invoice: SpecialistInvoice) => void,
  ) => (
    <InvoiceList
      invoices={rows}
      onSelect={onSelect}
      logo={data.pharmacyBranding?.logo}
      contactName={contactName}
      receiptAllowed={(i) => can(i.kind === 'purchase' ? 'pharmacy.manage' : 'pharmacy.sell')}
      onReceipt={(i) => {
        if (can(i.kind === 'purchase' ? 'pharmacy.manage' : 'pharmacy.sell')) openReceipt(i);
      }}
    />
  );
  const activeProducts = products.filter((p) => p.active !== false);
  const lowProducts = activeProducts.filter(isLow);
  const nearExpiryProducts = products.filter(isNearExpiry);
  const expiredProducts = products.filter(isExpired);
  const canViewInventory = can('pharmacy.manage') || can('pharmacy.sell');
  const openInventory = (next: StockFilter) => {
    setStockSearch('');
    setFilter(next);
    setInventoryTab('products');
    setInventoryPage(0);
    go('inventory');
  };
  const matchingSales = sales.filter(
    (i) =>
      (invoiceFilter !== 'credit' || invoiceBalance(i) > 0) &&
      (invoiceFilter !== 'complete' || invoiceBalance(i) === 0) &&
      (i.reference + ' ' + contactName(i.contactId))
        .toLowerCase()
        .includes(invoiceSearch.trim().toLowerCase()),
  );
  const currentInvoicePage = Math.min(
    invoicePage,
    Math.max(0, Math.ceil(matchingSales.length / 10) - 1),
  );
  const selectedSale = sales.find((i) => i.id === selectedSaleId);
  const clearCart = () => {
    if (!cart.length || !window.confirm('تفريغ الفاتورة الحالية؟')) return;
    setCart([]);
    setSelectedContact('');
    setHeldSaleId(null);
    searchRef.current?.focus();
  };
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
              ...(canViewInventory
                ? [
                    {
                      label: 'أصناف قاربت النفاد',
                      value: lowProducts.length,
                      warning: lowProducts.length > 0,
                    },
                    {
                      label: 'صلاحية قريبة خلال ٩٠ يوماً',
                      value: nearExpiryProducts.length,
                      warning: nearExpiryProducts.length > 0,
                    },
                  ]
                : []),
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
            {canViewInventory && (
              <section className="ui-card control-stack">
                <h2>
                  <AlertTriangle size={21} />
                  متابعة المخزون
                </h2>
                <div className="actions compact">
                  {(
                    [
                      ['expired', 'أصناف بتشغيلات منتهية', expiredProducts],
                      ['expiry', 'أصناف قريبة الصلاحية', nearExpiryProducts],
                      ['low', 'أصناف بمخزون منخفض', lowProducts],
                    ] as const
                  ).map(
                    ([value, label, rows]) =>
                      rows.length > 0 && (
                        <button
                          type="button"
                          key={value}
                          className="ui-button secondary"
                          onClick={() => openInventory(value)}
                        >
                          {label} ({number(rows.length)})
                        </button>
                      ),
                  )}
                </div>
                {lowProducts.length + nearExpiryProducts.length + expiredProducts.length === 0 && (
                  <p>
                    {products.length
                      ? 'لا توجد أصناف تحتاج متابعة حالياً.'
                      : 'أضف صنفًا لبدء متابعة المخزون.'}
                  </p>
                )}
                <button
                  type="button"
                  className="ui-button secondary"
                  onClick={() => openInventory('all')}
                >
                  عرض المخزون
                </button>
              </section>
            )}
          </div>
          <section className="ui-card">
            <h2>آخر عمليات البيع</h2>
            {documentList(sales.slice(0, 5))}
          </section>
        </>
      )}
      {view === 'sales' && saleMessage && (
        <p className="special-notice" role="status">
          {saleMessage}
        </p>
      )}
      {view === 'sales' && (
        <div className="pharmacy-workspace-tabs">
          <SettingsTabs
            label="أقسام البيع"
            value={saleTab}
            onChange={(id) => {
              setSaleTab(id as typeof saleTab);
              setSaleMessage('');
            }}
            activeOnly
            tabs={[
              {
                id: 'pos',
                label: 'الكاشير',
                icon: <ShoppingCart size={18} />,
                content: (
                  <>
                    {!can('pharmacy.sell') ? (
                      <Empty>ما عندك صلاحية البيع. تواصل مع مسؤول الحساب.</Empty>
                    ) : (
                      <div
                        className="special-pos pharmacy-split"
                        onKeyDown={(event) => {
                          if (event.key === 'F12' && cart.length && !holding) {
                            event.preventDefault();
                            setModal('sale');
                          }
                        }}
                      >
                        <section className="ui-card">
                          <h2>
                            <Package size={19} /> البحث عن الأدوية والمنتجات
                          </h2>
                          <SearchBox
                            value={salesSearch}
                            onChange={(value) => {
                              setSalesSearch(value);
                              setProductPage(0);
                            }}
                            inputRef={searchRef}
                            onKeyDown={(event) => {
                              if (event.key !== 'Enter') return;
                              const code = salesSearch.trim().toLowerCase();
                              const match =
                                filtered.find(
                                  (product) => product.barcode.toLowerCase() === code,
                                ) || (filtered.length === 1 ? filtered[0] : undefined);
                              if (!match || !stock(match)) return;
                              event.preventDefault();
                              add(match);
                              setSalesSearch('');
                              setProductPage(0);
                            }}
                            label="امسح الباركود أو ابحث عن دواء"
                          />
                          <p className="special-help">
                            الكمية بوحدة الصنف المحددة؛ تُصرف التشغيلات الصالحة الأقرب انتهاءً
                            أولاً.
                          </p>
                          {filtered.length ? (
                            <div className="special-table-wrap pharmacy-sale-results">
                              <table className="ui-table">
                                <thead>
                                  <tr>
                                    <th>الدواء</th>
                                    <th>المتاح</th>
                                    <th>السعر</th>
                                    <th>إضافة</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {filtered
                                    .slice(currentProductPage * 8, (currentProductPage + 1) * 8)
                                    .map((p) => (
                                      <tr key={p.id}>
                                        <td>
                                          <b>{p.name}</b>
                                          <small>
                                            {p.scientificName} · {p.strength}
                                          </small>
                                          <small>
                                            <bdi>{p.barcode}</bdi>
                                          </small>
                                        </td>
                                        <td>
                                          {number(stock(p))} {p.unit}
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
                              لا يوجد أصناف مطابقة. أضف الأصناف ووارد المخزون من قسم المشتريات
                              أولاً.
                            </Empty>
                          )}
                          <PharmacyPagination
                            page={currentProductPage}
                            pageSize={8}
                            total={filtered.length}
                            onChange={setProductPage}
                          />
                        </section>
                        <aside className="ui-card special-cart">
                          <div className="special-toolbar">
                            <h2>الفاتورة الحالية</h2>
                            <button
                              className="ui-button secondary"
                              type="button"
                              onClick={() => {
                                setInvoiceFilter('held');
                                setSaleTab('invoices');
                              }}
                            >
                              <Pause size={16} /> المعلّقة ({heldSales.length})
                            </button>
                          </div>
                          <div className="pharmacy-customer-line">
                            <label className="field">
                              العميل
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
                            </label>
                            <button
                              type="button"
                              className="icon-button"
                              aria-label="إضافة عميل"
                              onClick={() => setModal('customer')}
                            >
                              <UserRoundPlus size={19} />
                            </button>
                          </div>
                          {cart.length ? (
                            cart.map((l) => {
                              const p = products.find((p) => p.id === l.id)!,
                                unit = selectedUnit(p, l.unit);
                              return (
                                <div className="special-cart-line" key={l.id}>
                                  <div>
                                    <b>{p.name}</b>
                                    {p.active === false && (
                                      <span className="special-badge warn">مؤرشف</span>
                                    )}
                                    <small>
                                      {unit.label} · {money(unit.price)}
                                    </small>
                                  </div>
                                  <label>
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
                                                    Math.floor(
                                                      stock(p) /
                                                        selectedUnit(p, e.target.value).factor,
                                                    ),
                                                  ),
                                                },
                                          ),
                                        )
                                      }
                                    >
                                      {[
                                        { label: p.unit, factor: 1, price: p.price },
                                        ...(p.units || []),
                                      ].map((u) => (
                                        <option
                                          value={u.label}
                                          key={u.label}
                                          disabled={stock(p) < u.factor}
                                        >
                                          {u.label} — {money(u.price)}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                  <div className="actions">
                                    <button
                                      className="icon-button"
                                      aria-label={'تقليل ' + p.name}
                                      disabled={l.quantity === 1}
                                      onClick={() =>
                                        setCart((old) =>
                                          old.map((x) =>
                                            x.id === l.id ? { ...x, quantity: x.quantity - 1 } : x,
                                          ),
                                        )
                                      }
                                    >
                                      <Minus size={16} />
                                    </button>
                                    <span>{number(l.quantity)}</span>
                                    <button
                                      className="icon-button"
                                      aria-label={'زيادة ' + p.name}
                                      disabled={l.quantity >= Math.floor(stock(p) / unit.factor)}
                                      onClick={() => add(p)}
                                    >
                                      <Plus size={16} />
                                    </button>
                                    <button
                                      className="icon-button"
                                      aria-label={'حذف ' + p.name}
                                      onClick={() =>
                                        setCart((old) => old.filter((x) => x.id !== l.id))
                                      }
                                    >
                                      <Trash2 size={16} />
                                    </button>
                                  </div>
                                  <strong className="pharmacy-line-total">
                                    {money(unit.price * l.quantity)}
                                  </strong>
                                </div>
                              );
                            })
                          ) : (
                            <Empty>ابحث عن دواء وأضفه للفاتورة.</Empty>
                          )}
                          <div
                            className={
                              cart.length ? 'special-checkout has-items' : 'special-checkout'
                            }
                          >
                            <div className="special-total">
                              <span>الإجمالي</span>
                              <strong>{money(total)}</strong>
                            </div>
                            <button
                              className="ui-button"
                              disabled={!cart.length || holding}
                              onClick={() => setModal('sale')}
                            >
                              إتمام البيع
                            </button>
                            <button
                              type="button"
                              className="ui-button secondary"
                              disabled={!cart.length || holding}
                              onClick={() => void holdInvoice()}
                            >
                              <Pause size={17} /> {holding ? 'جارٍ الحفظ…' : 'تعليق الفاتورة'}
                            </button>
                            <button
                              className="ui-button secondary"
                              type="button"
                              disabled={!cart.length || holding}
                              onClick={clearCart}
                            >
                              <Trash2 size={16} /> تفريغ الفاتورة
                            </button>
                          </div>
                          <p className="special-help">
                            البيع الآجل يتطلب اختيار عميل. المنتهي غير متاح للبيع.
                          </p>
                          <button
                            className="ui-button secondary"
                            type="button"
                            onClick={() => setShowShifts((open) => !open)}
                            aria-expanded={showShifts}
                          >
                            {showShifts ? 'إخفاء إدارة الوردية' : 'إدارة الوردية'}
                          </button>
                        </aside>
                      </div>
                    )}
                  </>
                ),
              },
              {
                id: 'invoices',
                label: 'الفواتير',
                icon: <ReceiptText size={18} />,
                content: (
                  <div className="special-pos">
                    <section className="ui-card">
                      <div className="special-toolbar">
                        <h2>الفواتير</h2>
                        <label>
                          الحالة
                          <select
                            aria-label="تصفية الفواتير حسب الحالة"
                            value={invoiceFilter}
                            onChange={(e) => {
                              setInvoiceFilter(e.target.value as typeof invoiceFilter);
                              setInvoicePage(0);
                              setSelectedSaleId('');
                              setSelectedHeldId(null);
                            }}
                          >
                            <option value="all">الكل</option>
                            <option value="complete">مكتملة الدفع</option>
                            <option value="credit">آجلة</option>
                            <option value="held">المعلّقة ({heldSales.length})</option>
                          </select>
                        </label>
                      </div>
                      <SearchBox
                        label="ابحث برقم الفاتورة أو اسم العميل"
                        value={invoiceSearch}
                        onChange={(value) => {
                          setInvoiceSearch(value);
                          setInvoicePage(0);
                        }}
                      />
                      {(invoiceFilter === 'all' || invoiceFilter === 'held') && (
                        <div className="special-held-list">
                          <h3>الفواتير المعلّقة</h3>
                          {!heldSales.length && <Empty>لا توجد فواتير معلّقة.</Empty>}
                          {heldSales
                            .filter((h) =>
                              ('HLD-' + h.id.slice(0, 8) + ' ' + contactName(h.contactId))
                                .toLowerCase()
                                .includes(invoiceSearch.trim().toLowerCase()),
                            )
                            .map((h) => (
                              <article key={h.id} className="ui-card">
                                <div className="special-toolbar">
                                  <div>
                                    <b>HLD-{h.id.slice(0, 8).toUpperCase()}</b>
                                    <small>
                                      {' '}
                                      · {contactName(h.contactId)} · {h.lines.length} أصناف
                                    </small>
                                  </div>
                                  <span className="special-badge warn">معلّقة</span>
                                </div>
                                <div className="actions">
                                  <button
                                    className="ui-button secondary"
                                    onClick={() => {
                                      setSelectedHeldId(h.id);
                                      setSelectedSaleId('');
                                    }}
                                  >
                                    تفاصيل
                                  </button>
                                  <button className="ui-button" onClick={() => resumeHeld(h)}>
                                    <Play size={16} /> استكمال البيع
                                  </button>
                                </div>
                              </article>
                            ))}
                        </div>
                      )}
                      {invoiceFilter !== 'held' && (
                        <div>
                          <h3>فواتير البيع المسجّلة</h3>
                          {documentList(
                            matchingSales.slice(
                              currentInvoicePage * 10,
                              (currentInvoicePage + 1) * 10,
                            ),
                            (invoice) => {
                              setSelectedSaleId(invoice.id);
                              setSelectedHeldId(null);
                            },
                          )}
                          <PharmacyPagination
                            page={currentInvoicePage}
                            pageSize={10}
                            total={matchingSales.length}
                            onChange={setInvoicePage}
                          />
                        </div>
                      )}
                    </section>
                    <aside className="ui-card special-cart">
                      <h2>تفاصيل الفاتورة</h2>
                      {selectedHeld ? (
                        <>
                          <p dir="ltr">HLD-{selectedHeld.id.slice(0, 8).toUpperCase()}</p>
                          <p>{contactName(selectedHeld.contactId)}</p>
                          <p>حُفظت: {date(selectedHeld.createdAt)}</p>
                          {selectedHeld.lines.map((line, index) => (
                            <div className="special-cart-line" key={index}>
                              <b>
                                {products.find((p) => p.id === line.productId)?.name ||
                                  'صنف غير متاح'}
                              </b>
                              <span>
                                {line.quantity} × {line.unit} · {money(line.price * line.quantity)}
                              </span>
                            </div>
                          ))}
                          <div className="special-total">
                            <span>الإجمالي وقت التعليق (قابل للتغيير)</span>
                            <strong>
                              {money(
                                selectedHeld.lines.reduce(
                                  (sum, line) => sum + line.price * line.quantity,
                                  0,
                                ),
                              )}
                            </strong>
                          </div>
                          <button className="ui-button" onClick={() => resumeHeld(selectedHeld)}>
                            <Play size={17} /> استكمال البيع
                          </button>
                          <button
                            className="ui-button secondary"
                            onClick={() => void cancelHeld(selectedHeld.id)}
                          >
                            <Trash2 size={17} /> إلغاء المعلّقة
                          </button>
                        </>
                      ) : selectedSale ? (
                        <div className="control-stack">
                          <bdi>{selectedSale.reference}</bdi>
                          <p>
                            {contactName(selectedSale.contactId)} · {date(selectedSale.day)}
                          </p>
                          {selectedSale.lines.map((line, index) => (
                            <div className="special-list-row" key={index}>
                              <b>{line.name}</b>
                              <span>
                                {number(line.quantity)} × {money(line.price)}
                              </span>
                            </div>
                          ))}
                          <p>
                            الإجمالي {money(invoiceNet(selectedSale))} · المدفوع{' '}
                            {money(invoicePaid(selectedSale))} · المتبقي{' '}
                            {money(invoiceBalance(selectedSale))}
                          </p>
                          <div className="actions">
                            <button
                              className="ui-button secondary"
                              onClick={() => setPreviewSale(true)}
                            >
                              معاينة وطباعة
                            </button>
                            {invoiceBalance(selectedSale) > 0 && can('pharmacy.sell') && (
                              <button
                                className="ui-button"
                                onClick={() => openReceipt(selectedSale)}
                              >
                                تسجيل دفعة
                              </button>
                            )}
                          </div>
                          {previewSale && (
                            <InvoicePreview
                              invoice={selectedSale}
                              logo={data.pharmacyBranding?.logo}
                              onClose={() => setPreviewSale(false)}
                            />
                          )}
                        </div>
                      ) : (
                        <Empty>اختر فاتورة من القائمة لعرض تفاصيلها.</Empty>
                      )}
                    </aside>
                  </div>
                ),
              },
              {
                id: 'returns',
                label: 'المرتجعات',
                icon: <Truck size={18} />,
                content: can('pharmacy.manage') ? (
                  <PharmacyOperations
                    data={data}
                    view="sales"
                    base={base}
                    refresh={refresh}
                    can={can}
                    onPending={onPending}
                    salePane="returns"
                  />
                ) : (
                  <Empty>تتطلب مرتجعات البيع صلاحية إدارة الصيدلية.</Empty>
                ),
              },
            ]}
          />
        </div>
      )}
      {view === 'inventory' && (
        <div className="pharmacy-workspace-tabs">
          <SettingsTabs
            label="أقسام الأدوية والمخزون"
            value={inventoryTab}
            onChange={setInventoryTab}
            activeOnly
            tabs={[
              {
                id: 'products',
                label: 'الأدوية والأصناف',
                icon: <Package size={18} />,
                content: (
                  <>
                    <div className="special-toolbar">
                      <p>الأصناف والتشغيلات والصلاحية</p>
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
                          value: products.filter((p) => stock(p) <= p.lowThreshold).length,
                          warning: true,
                        },
                        {
                          label: 'قرب انتهاء الصلاحية',
                          value: products.filter((p) =>
                            p.batches.some(
                              (b) => b.quantity > 0 && b.expiresOn >= today && b.expiresOn <= near,
                            ),
                          ).length,
                          warning: true,
                        },
                        {
                          label: 'تشغيلات منتهية',
                          value: products
                            .flatMap((p) => p.batches)
                            .filter((b) => b.quantity > 0 && b.expiresOn < today).length,
                          warning: true,
                        },
                      ]}
                    />
                    <section className="ui-card">
                      <div className="special-toolbar">
                        <SearchBox
                          value={stockSearch}
                          onChange={(value) => {
                            setStockSearch(value);
                            setInventoryPage(0);
                          }}
                          label="ابحث عن صنف بالاسم أو الباركود"
                        />
                        <label>
                          حالة المخزون
                          <select
                            value={filter}
                            onChange={(e) => {
                              const selected = stockFilters.find(
                                ([value]) => value === e.target.value,
                              );
                              if (selected) {
                                setFilter(selected[0]);
                                setInventoryPage(0);
                              }
                            }}
                          >
                            {stockFilters.map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field">
                          عدد النتائج
                          <select
                            value={inventoryPageSize}
                            onChange={(e) => {
                              setInventoryPageSize(Number(e.target.value));
                              setInventoryPage(0);
                            }}
                          >
                            <option value={10}>١٠</option>
                            <option value={25}>٢٥</option>
                            <option value={50}>٥٠</option>
                          </select>
                        </label>
                      </div>
                      {filtered.length ? (
                        <div className="special-table-wrap">
                          <table className="ui-table">
                            <thead>
                              <tr>
                                <th>الصنف</th>
                                <th>المتاح للبيع</th>
                                <th>سعر البيع</th>
                                <th>التشغيلات والصلاحية</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filtered
                                .slice(
                                  currentInventoryPage * inventoryPageSize,
                                  (currentInventoryPage + 1) * inventoryPageSize,
                                )
                                .map((p) => (
                                  <tr key={p.id}>
                                    <td>
                                      <b>{p.name}</b>
                                      {p.active === false && (
                                        <span className="special-badge warn">مؤرشف</span>
                                      )}
                                      <small>
                                        {p.scientificName} {p.strength}
                                      </small>
                                      <small>
                                        <bdi>{p.barcode}</bdi>
                                      </small>
                                    </td>
                                    <td>
                                      <span
                                        className={
                                          'special-badge ' +
                                          (stock(p) <= p.lowThreshold ? 'warn' : '')
                                        }
                                      >
                                        {number(stock(p))} {p.unit}
                                      </span>
                                    </td>
                                    <td>{money(p.price)}</td>
                                    <td>
                                      {p.batches.length
                                        ? p.batches.map((b) => (
                                            <small
                                              className={
                                                b.expiresOn < today ? 'special-expired' : ''
                                              }
                                              key={b.id}
                                            >
                                              {b.batch} · {date(b.expiresOn)} · {number(b.quantity)}{' '}
                                              {b.expiresOn < today ? '— محظور البيع' : ''}
                                            </small>
                                          ))
                                        : 'لم يُسجّل وارد بعد'}
                                    </td>
                                  </tr>
                                ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <Empty />
                      )}
                      <PharmacyPagination
                        page={currentInventoryPage}
                        pageSize={inventoryPageSize}
                        total={filtered.length}
                        onChange={setInventoryPage}
                      />
                      <p className="special-help">
                        رصيد التشغيلات بوحدة المخزون الأساسية؛ يمكن تعريف وحدات أكبر بمعامل تحويل
                        وسعر واضحين أدناه. لا يتغيّر تاريخ الفواتير عند تعديل السعر.
                      </p>
                    </section>
                  </>
                ),
              },
              {
                id: 'batches',
                label: 'التشغيلات والصلاحيات',
                content: (
                  <PharmacyBatches
                    products={products}
                    initialFilter={batchFilter}
                    onMovement={
                      can('pharmacy.manage')
                        ? (id) => {
                            setMovementBatch(id);
                            setInventoryTab('movements');
                          }
                        : undefined
                    }
                  />
                ),
              },
              ...(can('pharmacy.manage')
                ? [
                    {
                      id: 'count',
                      label: 'الجرد',
                      content: (
                        <PharmacyOperations
                          data={data}
                          view="inventory"
                          inventoryPane="count"
                          base={base}
                          refresh={refresh}
                          can={can}
                          onPending={onPending}
                        />
                      ),
                    },
                    {
                      id: 'movements',
                      label: 'حركة المخزون',
                      content: (
                        <PharmacyMovements
                          base={base}
                          products={products}
                          initialBatch={movementBatch}
                          revision={data}
                        />
                      ),
                    },
                  ]
                : []),
            ]}
          />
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
            <SearchBox
              value={customerSearch}
              onChange={setCustomerSearch}
              label="ابحث باسم العميل أو الهاتف"
            />
            {customers
              .filter((c) => (c.name + c.phone).includes(customerSearch))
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
      {((view === 'inventory' && inventoryTab === 'products' && can('pharmacy.manage')) ||
        ['purchases', 'reports'].includes(view) ||
        (view === 'sales' && saleTab === 'pos' && showShifts)) && (
        <PharmacyOperations
          data={data}
          view={view}
          base={base}
          refresh={refresh}
          can={can}
          onPending={onPending}
          salePane="shifts"
        />
      )}
      {modal === 'product' && (
        <EntryDialog
          className="pharmacy-product-dialog"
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
            const contact = await api(base + '/contacts', { ...d, kind: modal });
            if (modal === 'customer' && view === 'sales') setSelectedContact(contact.id);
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
              value: total,
              max: total,
            },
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
            setSalesSearch('');
            close();
            setSaleMessage('تم إتمام البيع بنجاح. الكاشير جاهز للزبون التالي.');
            void refresh().catch(() =>
              setSaleMessage('تم إتمام البيع. جارٍ تحديث الأرصدة تلقائيًا.'),
            );
            if (shouldAutoPrint(data.branch.id)) {
              setAutoPrintInvoice({
                ...sold,
                receipts:
                  Number(d.paid) > 0
                    ? [{ id: requestKey, day: baghdadDay(), amount: Number(d.paid) }]
                    : [],
              });
            }
          }}
        />
      )}
      {autoPrintInvoice && (
        <InvoicePreview
          invoice={autoPrintInvoice}
          logo={data.pharmacyBranding?.logo}
          autoPrint
          onClose={() => setAutoPrintInvoice(null)}
        />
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
