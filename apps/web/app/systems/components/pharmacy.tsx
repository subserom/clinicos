'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import PharmacyOperations from './pharmacy-ops';
import StockIntake from './pharmacy-ops/stock-intake';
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
  Banknote,
  CreditCard,
  ScanLine,
  CalendarClock,
  Wallet,
} from 'lucide-react';
import type {
  SpecialistData,
  SpecialistProduct,
  SpecialistInvoice,
  PharmacyHeldSale,
} from '../../../../../packages/contracts/src/specialist';
import { baghdadDay, addDays } from '../../../../../packages/config/src/clinic-time';
import SettingsTabs from '../../components/ui/settings-tabs';
import PharmacyOverview from './pharmacy-ops/overview';
import PharmacyCustomers from './pharmacy-ops/customers';
import PharmacyReports from './pharmacy-ops/reports';
import { PharmacyPurchases } from './pharmacy-ops/purchases';
import {
  PharmacyBatches,
  PharmacyMovements,
  PharmacyPurchaseList,
  StockTableTools,
} from './pharmacy-ops/inventory-tables';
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
} from './shared';
type Props = {
  data: SpecialistData;
  view: string;
  base: string;
  refresh: () => Promise<void>;
  can: (p: string) => boolean;
  go: (v: string) => void;
  customerHref: (branchId: string, customerId: string) => string;
  onPending?: (v: boolean) => void;
  onDraftChange: (hasDraft: boolean) => void;
  ready: boolean;
};
// Refresh inventory at the same time as the server snapshot, or when the Baghdad day changes.
function indexCatalog(products: SpecialistProduct[], today: string) {
  const near = addDays(today, 90);
  const byId = new Map<string, SpecialistProduct>();
  const available = new Map<string, number>();
  const searchText = new Map<string, string>();
  const nearExpiry = new Set<string>();
  const expired = new Set<string>();
  const low: SpecialistProduct[] = [];
  let expiredBatches = 0;
  for (const p of products) {
    byId.set(p.id, p);
    searchText.set(p.id, [p.name, p.scientificName, p.barcode, p.strength].join(' ').toLowerCase());
    let quantity = 0;
    for (const batch of p.batches) {
      if (batch.expiresOn >= today) {
        quantity += batch.quantity;
        if (batch.quantity > 0 && batch.expiresOn <= near) nearExpiry.add(p.id);
      } else if (batch.quantity > 0) {
        expired.add(p.id);
        expiredBatches++;
      }
    }
    available.set(p.id, quantity);
    if (quantity <= p.lowThreshold) low.push(p);
  }
  return {
    byId,
    searchText,
    nearExpiry,
    expired,
    expiredBatches,
    low,
    stock: (p: SpecialistProduct) => available.get(p.id) ?? 0,
  };
}
const stockFilters = [
  ['all', 'الكل'],
  ['expired', 'منتهي الصلاحية'],
  ['expiry', 'صلاحية قريبة'],
  ['low', 'مخزون منخفض'],
] as const;
type StockFilter = (typeof stockFilters)[number][0];
export default function Pharmacy({
  data,
  view,
  base,
  refresh,
  can,
  go,
  customerHref,
  onPending,
  onDraftChange,
  ready,
}: Props) {
  const [salesSearch, setSalesSearch] = useState(''),
    [stockSearch, setStockSearch] = useState(''),
    [showFinanceOperations, setShowFinanceOperations] = useState(false),
    [filter, setFilter] = useState<StockFilter>('all'),
    [catalogFilter, setCatalogFilter] = useState<StockFilter>('all'),
    [checkoutMethod, setCheckoutMethod] = useState<'cash' | 'card' | 'transfer' | 'credit'>('cash'),
    [selectedProductId, selectProduct] = useState(''),
    [inventoryTab, setInventoryTab] = useState('products'),
    [showPurchaseList, setShowPurchaseList] = useState(false),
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
    [invoiceFrom, setInvoiceFrom] = useState(''),
    [invoiceTo, setInvoiceTo] = useState(''),
    [invoicePage, setInvoicePage] = useState(0),
    [productPage, setProductPage] = useState(0),
    [selectedSaleId, setSelectedSaleId] = useState(''),
    [returnInvoice, setReturnInvoice] = useState(''),
    [saleDiscount, setSaleDiscount] = useState(0),
    [salePaid, setSalePaid] = useState<number>(),
    [previewSale, setPreviewSale] = useState(false),
    [heldSale, setHeldSale] = useState<Pick<PharmacyHeldSale, 'id' | 'version'> | null>(null),
    [selectedHeldId, setSelectedHeldId] = useState<string | null>(null),
    [holding, setHolding] = useState(false),
    [saleMessage, setSaleMessage] = useState(''),
    [showShifts, setShowShifts] = useState(false),
    [autoPrintInvoice, setAutoPrintInvoice] = useState<SpecialistInvoice | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const holdInFlight = useRef(false);
  useEffect(() => {
    if (!ready || view !== 'sales' || saleTab !== 'pos' || modal || autoPrintInvoice) return;
    const frame = window.requestAnimationFrame(() => searchRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [ready, view, saleTab, modal, autoPrintInvoice]);
  useEffect(() => {
    onDraftChange(modal !== '');
    return () => onDraftChange(false);
  }, [modal, onDraftChange]);
  const selectedUnit = (p: SpecialistProduct, unit?: string) =>
    p.units?.find((u) => u.label === unit) || { label: p.unit, factor: 1, price: p.price };
  const { contacts, products } = data;
  const customers = useMemo(() => contacts.filter((c) => c.kind === 'customer'), [contacts]);
  const contactNames = useMemo(() => new Map(contacts.map((c) => [c.id, c.name])), [contacts]);
  const sales = useMemo(() => data.invoices.filter((i) => i.kind === 'sale'), [data.invoices]);
  const heldSales = data.heldSales || [],
    selectedHeld = heldSales.find((h) => h.id === selectedHeldId) || null;
  const today = baghdadDay();
  const catalog = useMemo(() => indexCatalog(products, today), [products, today]);
  const { byId, stock } = catalog;
  const total = cart.reduce(
    (v, l) => v + selectedUnit(byId.get(l.id)!, l.unit).price * l.quantity,
    0,
  );
  const cartUnavailable = cart.some((line) => {
    const product = byId.get(line.id);
    if (!product || product.active === false) return true;
    const unit = selectedUnit(product, line.unit);
    return (
      (line.unit && line.unit !== unit.label) ||
      line.quantity < 1 ||
      stock(product) < line.quantity * unit.factor
    );
  });
  const openCheckout = () => {
    setSaleDiscount(0);
    setSalePaid(checkoutMethod === 'credit' ? 0 : undefined);
    setModal('sale');
  };
  const isLow = (p: SpecialistProduct) => stock(p) <= p.lowThreshold;
  const search = (view === 'sales' ? salesSearch : stockSearch).toLowerCase();
  const stockFilter = view === 'sales' ? catalogFilter : filter;
  const filtered = useMemo(
    () =>
      products.filter(
        (p) =>
          (view !== 'sales' || p.active !== false) &&
          (!search || catalog.searchText.get(p.id)?.includes(search)) &&
          (stockFilter === 'all' ||
            (stockFilter === 'low' && p.active !== false && catalog.stock(p) <= p.lowThreshold) ||
            (stockFilter === 'expiry' && catalog.nearExpiry.has(p.id)) ||
            (stockFilter === 'expired' && catalog.expired.has(p.id))),
      ),
    [catalog, products, search, stockFilter, view],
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
        : [...old, { id: p.id, quantity: 1, unit: p.unit }],
    );
  const basketLines = () =>
    cart.map((line) => ({
      productId: line.id,
      quantity: line.quantity,
      unit: selectedUnit(byId.get(line.id)!, line.unit).label,
    }));
  const holdInvoice = async () => {
    if (!cart.length || holdInFlight.current) return;
    holdInFlight.current = true;
    setHolding(true);
    setSaleMessage('');
    try {
      await api(
        base + '/held-sales' + (heldSale ? '/' + heldSale.id : ''),
        {
          contactId: selectedContact || null,
          version: heldSale?.version,
          lines: basketLines(),
        },
        heldSale ? 'PATCH' : 'POST',
      );
      setCart([]);
      setHeldSale(null);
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
      const product = byId.get(line.productId);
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
    setHeldSale({ id: held.id, version: held.version });
    setSelectedHeldId(held.id);
    setSaleTab('pos');
    setSaleMessage('تم استرجاع الفاتورة. راجع التفاصيل قبل إتمام البيع.');
  };
  const cancelHeld = async ({ id, version }: PharmacyHeldSale) => {
    if (!window.confirm('إلغاء الفاتورة المعلّقة نهائياً؟')) return;
    try {
      await api(base + '/held-sales/' + id, { version }, 'DELETE');
      if (heldSale?.id === id) {
        setHeldSale(null);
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
  const contactName = (id: string | null) => (id && contactNames.get(id)) || 'زبون نقدي';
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
      pharmacyName={data.organization.name}
      logo={data.pharmacyBranding?.logo}
      contactName={contactName}
      selectedId={selectedSaleId}
      receiptAllowed={(i) => can(i.kind === 'purchase' ? 'pharmacy.manage' : 'pharmacy.sell')}
      onReceipt={(i) => {
        if (can(i.kind === 'purchase' ? 'pharmacy.manage' : 'pharmacy.sell')) openReceipt(i);
      }}
    />
  );
  const canViewInventory = can('pharmacy.manage') || can('pharmacy.sell');
  const openInventory = (next: StockFilter) => {
    setStockSearch('');
    setFilter(next);
    setInventoryTab('products');
    setInventoryPage(0);
    go('inventory');
  };
  const invoiceInPeriod = (day: string) =>
    (!invoiceFrom || day >= invoiceFrom) && (!invoiceTo || day <= invoiceTo);
  const invoiceListOpen = view === 'sales' && saleTab === 'invoices';
  const matchingHeld =
    !invoiceListOpen || invoiceFilter !== 'held'
      ? []
      : heldSales.filter(
          (row) =>
            invoiceInPeriod(baghdadDay(new Date(row.updatedAt))) &&
            ('HLD-' + row.id.slice(0, 8) + ' ' + contactName(row.contactId))
              .toLowerCase()
              .includes(invoiceSearch.trim().toLowerCase()),
        );
  const matchingSales =
    !invoiceListOpen || invoiceFilter === 'held'
      ? []
      : sales.filter(
          (i) =>
            invoiceInPeriod(i.day) &&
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
  function scanInvoice(value: string) {
    const code = value.trim().toLowerCase();
    if (!/^inv-[a-f0-9]{8}$/.test(code)) return false;
    const found = sales.filter((i) => i.reference.toLowerCase() === code);
    setSalesSearch('');
    if (found.length !== 1) {
      setSaleMessage(
        found.length
          ? 'رقم الفاتورة مكرر، راجع قائمة الفواتير.'
          : 'لم يتم العثور على الفاتورة في هذا الفرع.',
      );
      setSelectedSaleId('');
      return true;
    }
    setSaleMessage('');
    setInvoiceFilter('all');
    setInvoiceFrom('');
    setInvoiceTo('');
    setInvoicePage(0);
    setInvoiceSearch(found[0].reference);
    setSelectedHeldId(null);
    setSelectedSaleId(found[0].id);
    setSaleTab('invoices');
    return true;
  }
  const clearCart = () => {
    if (!cart.length || !window.confirm('تفريغ الفاتورة الحالية؟')) return;
    setCart([]);
    setSelectedContact('');
    setHeldSale(null);
    searchRef.current?.focus();
  };
  return (
    <>
      {view === 'overview' && (
        <PharmacyOverview
          base={base}
          invoices={sales}
          revision={data}
          allowed={canViewInventory || can('finance.manage')}
          openStock={(stockAction) => {
            if (stockAction === 'low') {
              openInventory('low');
              return;
            }
            setInventoryTab('batches');
            setBatchFilter(stockAction);
            go('inventory');
          }}
          openSales={
            can('pharmacy.sell')
              ? () => {
                  setSaleTab('invoices');
                  setInvoiceFilter('all');
                  go('sales');
                }
              : undefined
          }
          openPurchases={
            can('pharmacy.manage')
              ? () => {
                  setTab('invoices');
                  go('purchases');
                }
              : undefined
          }
          actions={[
            ...(can('pharmacy.sell')
              ? [
                  {
                    label: 'فتح الكاشير',
                    icon: ShoppingCart,
                    primary: true,
                    run: () => {
                      setSaleTab('pos');
                      go('sales');
                    },
                  },
                ]
              : []),
            ...(can('pharmacy.manage')
              ? [
                  {
                    label: 'فاتورة شراء',
                    icon: Truck,
                    run: () => {
                      setTab('invoices');
                      go('purchases');
                      setModal('purchase');
                    },
                  },
                  {
                    label: 'إضافة للمخزون',
                    icon: Plus,
                    run: () => {
                      openInventory('all');
                      setModal('product');
                    },
                  },
                  {
                    label: 'جرد المخزون',
                    icon: Package,
                    run: () => {
                      setInventoryTab('count');
                      go('inventory');
                    },
                  },
                  {
                    label: 'حسابات الموردين',
                    icon: Truck,
                    run: () => {
                      setTab('accounts');
                      go('purchases');
                    },
                  },
                ]
              : []),
            ...(can('finance.manage')
              ? [{ label: 'التقارير', icon: ReceiptText, run: () => go('reports') }]
              : []),
          ]}
        />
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
                        className="special-pos pharmacy-split pharmacy-pos"
                        onKeyDown={(event) => {
                          if (modal || autoPrintInvoice || !cart.length || holding || event.repeat)
                            return;
                          if ((event.key === 'F2' || event.key === 'F12') && !cartUnavailable) {
                            event.preventDefault();
                            openCheckout();
                          } else if (event.key === 'F3') {
                            event.preventDefault();
                            void holdInvoice();
                          } else if (event.key === 'F4') {
                            event.preventDefault();
                            clearCart();
                          }
                        }}
                      >
                        <section className="ui-card">
                          <h2>
                            <Package size={19} /> البحث عن الأدوية والمنتجات
                          </h2>
                          <div className="pharmacy-search-row">
                            <SearchBox
                              value={salesSearch}
                              onChange={(value) => {
                                setSalesSearch(value);
                                setProductPage(0);
                              }}
                              inputRef={searchRef}
                              onKeyDown={(event) => {
                                if (event.key !== 'Enter') return;
                                if (scanInvoice(event.currentTarget.value)) {
                                  event.preventDefault();
                                  return;
                                }
                                const code = salesSearch.trim().toLowerCase();
                                const match =
                                  products.find(
                                    (product) =>
                                      product.active !== false &&
                                      product.barcode.toLowerCase() === code,
                                  ) || (filtered.length === 1 ? filtered[0] : undefined);
                                if (!match || !stock(match)) return;
                                event.preventDefault();
                                add(match);
                                setSalesSearch('');
                                setProductPage(0);
                              }}
                              label="امسح الباركود أو ابحث عن دواء"
                            />
                            <button
                              type="button"
                              className="icon-button pharmacy-scan"
                              aria-label="مسح الباركود"
                              onClick={() => searchRef.current?.focus()}
                            >
                              <ScanLine size={20} />
                            </button>
                          </div>
                          <div
                            className="pharmacy-filter-pills"
                            role="group"
                            aria-label="تصفية منتجات الكاشير"
                          >
                            {stockFilters.map(([id, label]) => (
                              <button
                                type="button"
                                key={id}
                                aria-pressed={catalogFilter === id}
                                onClick={() => {
                                  setCatalogFilter(id);
                                  setProductPage(0);
                                }}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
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
                                          <span className="pharmacy-stock" data-low={isLow(p)}>
                                            {number(stock(p))} {p.unit}
                                          </span>
                                        </td>
                                        <td>{money(p.price)}</td>
                                        <td>
                                          <button
                                            className="icon-button"
                                            aria-label={'إضافة ' + p.name}
                                            disabled={!stock(p)}
                                            onClick={() => {
                                              add(p);
                                              searchRef.current?.focus({ preventScroll: true });
                                            }}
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
                              const p = byId.get(l.id)!,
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
                          {cartUnavailable && (
                            <p className="special-notice" role="alert">
                              تغيّر توفر أحد الأصناف أو وحداته. راجع الكميات والوحدات قبل إتمام
                              البيع.
                            </p>
                          )}
                          <div className="special-checkout pharmacy-checkout">
                            <div
                              className="pharmacy-payment-methods"
                              role="group"
                              aria-label="اختيار الدفع في الكاشير"
                            >
                              {(
                                [
                                  ['cash', 'نقدي', Banknote],
                                  ['card', 'بطاقة', CreditCard],
                                  ['transfer', 'تحويل', Wallet],
                                  ['credit', 'آجل', CalendarClock],
                                ] as const
                              ).map(([method, label, Icon]) => (
                                <button
                                  key={method}
                                  type="button"
                                  aria-pressed={checkoutMethod === method}
                                  onClick={() => setCheckoutMethod(method)}
                                >
                                  <Icon size={16} /> {label}
                                </button>
                              ))}
                            </div>
                            <div className="special-total">
                              <span>الإجمالي</span>
                              <strong>{money(total)}</strong>
                            </div>
                            <button
                              className="ui-button pharmacy-complete-sale"
                              disabled={!cart.length || holding || cartUnavailable}
                              onClick={openCheckout}
                            >
                              إتمام البيع <kbd aria-hidden="true">F2</kbd>
                            </button>
                            <button
                              type="button"
                              className="ui-button secondary"
                              disabled={!cart.length || holding}
                              onClick={() => void holdInvoice()}
                            >
                              <Pause size={17} /> {holding ? 'جارٍ الحفظ…' : 'تعليق الفاتورة'}{' '}
                              <kbd aria-hidden="true">F3</kbd>
                            </button>
                            <button
                              className="ui-button secondary"
                              type="button"
                              disabled={!cart.length || holding}
                              onClick={clearCart}
                            >
                              <Trash2 size={16} /> تفريغ الفاتورة <kbd aria-hidden="true">F4</kbd>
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
                            {showShifts ? 'إخفاء إدارة الدخل' : 'إدارة الدخل'}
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
                  <div className="pharmacy-split pharmacy-record-layout">
                    <section className="ui-card">
                      <div className="special-toolbar">
                        <h2>الفواتير</h2>
                        <label className="field">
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
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && scanInvoice(e.currentTarget.value))
                            e.preventDefault();
                        }}
                        onChange={(value) => {
                          setInvoiceSearch(value);
                          setInvoicePage(0);
                        }}
                      />
                      <div className="pharmacy-period-fields">
                        <label className="field">
                          من تاريخ
                          <input
                            type="date"
                            value={invoiceFrom}
                            max={invoiceTo || undefined}
                            onChange={(event) => {
                              setInvoiceFrom(event.target.value);
                              setInvoicePage(0);
                            }}
                          />
                        </label>
                        <label className="field">
                          إلى تاريخ
                          <input
                            type="date"
                            value={invoiceTo}
                            min={invoiceFrom || undefined}
                            onChange={(event) => {
                              setInvoiceTo(event.target.value);
                              setInvoicePage(0);
                            }}
                          />
                        </label>
                      </div>
                      {(invoiceFilter === 'all' || invoiceFilter === 'held') && (
                        <div className="special-held-list">
                          <h3>الفواتير المعلّقة</h3>
                          {!matchingHeld.length && (
                            <Empty>لا توجد فواتير معلّقة ضمن الفلاتر.</Empty>
                          )}
                          {matchingHeld.map((h) => (
                            <article
                              key={h.id}
                              className="ui-card"
                              data-selected={selectedHeldId === h.id}
                            >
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
                    <aside className="ui-card special-cart pharmacy-record-detail">
                      <h2>تفاصيل الفاتورة</h2>
                      {selectedHeld ? (
                        <>
                          <p dir="ltr">HLD-{selectedHeld.id.slice(0, 8).toUpperCase()}</p>
                          <p>{contactName(selectedHeld.contactId)}</p>
                          <p>حُفظت: {date(selectedHeld.createdAt)}</p>
                          {selectedHeld.lines.map((line, index) => (
                            <div className="special-cart-line" key={index}>
                              <b>{byId.get(line.productId)?.name || 'صنف غير متاح'}</b>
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
                            onClick={() => void cancelHeld(selectedHeld)}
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
                          <div className="pharmacy-record-balances">
                            <span>
                              الإجمالي <strong>{money(invoiceNet(selectedSale))}</strong>
                            </span>
                            <span>
                              المدفوع <strong>{money(invoicePaid(selectedSale))}</strong>
                            </span>
                            <span>
                              المتبقي <strong>{money(invoiceBalance(selectedSale))}</strong>
                            </span>
                          </div>
                          <div className="actions">
                            <button
                              className="ui-button secondary"
                              onClick={() => setPreviewSale(true)}
                            >
                              معاينة وطباعة
                            </button>
                            {can('pharmacy.manage') && can('pharmacy.sell') && (
                              <button
                                className="ui-button secondary"
                                onClick={() => {
                                  setReturnInvoice(selectedSale.id);
                                  setSaleTab('returns');
                                }}
                              >
                                إنشاء مرتجع
                              </button>
                            )}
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
                              pharmacyName={data.organization.name}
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
                    initialReturnInvoice={returnInvoice}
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
                        <div className="actions">
                          <button
                            className="ui-button secondary"
                            aria-expanded={showPurchaseList}
                            onClick={() => setShowPurchaseList((visible) => !visible)}
                          >
                            قائمة شراء النواقص
                          </button>
                          <button className="ui-button" onClick={() => setModal('product')}>
                            <Plus size={19} />
                            إضافة للمخزون
                          </button>
                        </div>
                      )}
                    </div>
                    {showPurchaseList && can('pharmacy.manage') && (
                      <PharmacyPurchaseList
                        rows={catalog.low
                          .filter((p) => p.active !== false)
                          .map((product) => ({
                            id: product.id,
                            name: product.name,
                            barcode: product.barcode,
                            unit: product.unit,
                            available: stock(product),
                            threshold: product.lowThreshold,
                          }))}
                      />
                    )}
                    <Stats
                      items={[
                        { label: 'إجمالي الأصناف', value: products.length },
                        {
                          label: 'مخزون منخفض',
                          value: catalog.low.length,
                          warning: true,
                        },
                        {
                          label: 'قرب انتهاء الصلاحية',
                          value: catalog.nearExpiry.size,
                          warning: true,
                        },
                        {
                          label: 'تشغيلات منتهية',
                          value: catalog.expiredBatches,
                          warning: true,
                        },
                      ]}
                    />
                    <div
                      className={
                        can('pharmacy.manage') ? 'pharmacy-split pharmacy-record-layout' : undefined
                      }
                    >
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
                          <label className="field">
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
                        <StockTableTools
                          title="الأدوية والأصناف"
                          filename="pharmacy-products"
                          columns={[
                            'الصنف',
                            'الاسم العلمي',
                            'التركيز',
                            'الباركود',
                            'الرصيد المتاح',
                            'الوحدة',
                            'السعر',
                          ]}
                          rows={filtered.map((p) => [
                            p.name,
                            p.scientificName,
                            p.strength,
                            p.barcode,
                            stock(p),
                            p.unit,
                            p.price,
                          ])}
                        />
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
                                    <tr key={p.id} aria-selected={selectedProductId === p.id}>
                                      <td>
                                        <b>
                                          {can('pharmacy.manage') ? (
                                            <button
                                              type="button"
                                              className="text-button"
                                              onClick={() => selectProduct(p.id)}
                                            >
                                              {p.name}
                                            </button>
                                          ) : (
                                            p.name
                                          )}
                                        </b>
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
                                                {b.batch} · {date(b.expiresOn)} ·{' '}
                                                {number(b.quantity)}{' '}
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
                      {can('pharmacy.manage') && (
                        <aside className="ui-card pharmacy-record-detail">
                          <PharmacyOperations
                            data={data}
                            view="inventory"
                            base={base}
                            refresh={refresh}
                            can={can}
                            onPending={onPending}
                            selectedProductId={selectedProductId}
                            onSelectProduct={selectProduct}
                          />
                        </aside>
                      )}
                    </div>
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
        <PharmacyPurchases
          data={data}
          base={base}
          refresh={refresh}
          onReceipt={openReceipt}
          pane={tab}
          onPane={(id) => {
            if (id === 'new') setModal('purchase');
            else setTab(id);
          }}
          newPurchase={modal === 'purchase'}
          onPurchaseClosed={close}
          returns={
            <PharmacyOperations
              data={data}
              view="purchases"
              base={base}
              refresh={refresh}
              can={can}
              onPending={onPending}
              salePane="returns"
            />
          }
        />
      )}
      {view === 'customers' && (
        <PharmacyCustomers
          base={base}
          revision={data}
          branchName={data.branch.name}
          logo={data.pharmacyBranding?.logo}
          canAdd={can('pharmacy.sell')}
          onAdd={() => setModal('customer')}
          refresh={refresh}
          onPending={onPending}
        />
      )}
      {view === 'reports' && can('finance.manage') && (
        <>
          <PharmacyReports
            base={base}
            branchId={data.branch.id}
            revision={data}
            customerHref={customerHref}
          />
          <div className="actions">
            <button
              type="button"
              className="ui-button secondary"
              aria-expanded={showFinanceOperations}
              onClick={() => setShowFinanceOperations((open) => !open)}
            >
              العمليات المالية والمطابقة
            </button>
          </div>
          {showFinanceOperations && (
            <PharmacyOperations
              data={data}
              view="reports"
              base={base}
              refresh={refresh}
              can={can}
              onPending={onPending}
            />
          )}
        </>
      )}
      {view === 'sales' && saleTab === 'pos' && showShifts && (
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
      {modal === 'product' && can('pharmacy.manage') && (
        <StockIntake data={data} base={base} refresh={refresh} onClose={close} />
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
      {modal === 'sale' && (
        <EntryDialog
          title="تأكيد البيع"
          notice={'قبل الخصم ' + money(total) + ' — ' + contactName(selectedContact || null)}
          fields={[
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
              heldSaleId: heldSale?.id,
              heldSaleVersion: heldSale?.version,
              requestKey,
              discount: saleDiscount || undefined,
              paid: Number(d.paid),
              method: d.method,
              lines: cart.map((l) => ({
                productId: l.id,
                quantity: l.quantity,
                unit: l.unit,
                version: byId.get(l.id)?.version,
              })),
            })) as SpecialistInvoice;
            setCart([]);
            setHeldSale(null);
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
        >
          {can('pharmacy.manage') && (
            <label>
              خصم الفاتورة (د.ع)
              <input
                type="number"
                min={0}
                max={total}
                step={1}
                value={saleDiscount}
                onChange={(event) => setSaleDiscount(Number(event.target.value))}
              />
            </label>
          )}
          <label>
            المبلغ المقبوض (د.ع)
            <input
              name="paid"
              required
              type="number"
              min={0}
              max={Math.max(0, total - saleDiscount)}
              step={1}
              value={salePaid ?? Math.max(0, total - saleDiscount)}
              onChange={(event) => setSalePaid(Number(event.target.value))}
            />
          </label>
          {salePaid !== undefined && salePaid < total - saleDiscount && (
            <label>
              العميل للبيع الآجل
              <select
                value={selectedContact}
                onChange={(event) => setSelectedContact(event.target.value)}
                required
              >
                <option value="">اختر عميلًا</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p>الإجمالي المستحق {money(Math.max(0, total - saleDiscount))}</p>
        </EntryDialog>
      )}
      {autoPrintInvoice && (
        <InvoicePreview
          invoice={autoPrintInvoice}
          pharmacyName={data.organization.name}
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
