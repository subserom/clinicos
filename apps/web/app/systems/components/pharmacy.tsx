'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SaleProduct, ProductIcon } from './pharmacy-ops/sale-product';
import { RecordFilters } from './pharmacy-ops/controls';
import { AccountSwitch } from './pharmacy-ops/account-controls';
import PharmacyOperations from './pharmacy-ops';
import StockIntake from './pharmacy-ops/stock-intake';
import {
  invoiceNet,
  invoicePaid,
  invoiceBalance,
} from '../../../../../packages/contracts/src/pharmacy-operations';
import {
  Plus,
  ClipboardList,
  ArrowLeftRight,
  Minus,
  Trash2,
  CheckCheck,
  ShoppingCart,
  AlertTriangle,
  Package,
  Truck,
  Pause,
  Play,
  ReceiptText,
  UserRoundPlus,
  UserRound,
  Info,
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
import { InventoryProducts, PharmacyPurchaseList } from './pharmacy-ops/inventory-tables';
import { InventoryActionTarget } from './pharmacy-ops/inventory-actions';
import { PharmacyMovements } from './pharmacy-ops/movements';
import { PharmacyPagination } from './pharmacy-ops/pagination';
import { shouldAutoPrint } from './pharmacy-print-settings';
import {
  api,
  money,
  number,
  date,
  Empty,
  SearchBox,
  EntryDialog,
  InvoiceList,
  InvoicePreview,
  AutomaticSalePrint,
  receiptFields,
} from './shared';
type Props = {
  data: SpecialistData;
  view: string;
  base: string;
  refresh: () => Promise<void>;
  can: (p: string) => boolean;
  go: (v: string, params?: Record<string, string>) => void;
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
    [showFinanceOperations, setShowFinanceOperations] = useState(false),
    [filter, setFilter] = useState<StockFilter>('all'),
    [catalogFilter, setCatalogFilter] = useState<StockFilter>('all'),
    [checkoutMethod, setCheckoutMethod] = useState<'cash' | 'card' | 'transfer' | 'credit'>('cash'),
    [inventoryTab, setInventoryTab] = useState('products'),
    [inventoryActions, setInventoryActions] = useState<HTMLDivElement | null>(null),
    [showPurchaseList, setShowPurchaseList] = useState(false),
    [movementProduct, setMovementProduct] = useState(''),
    [movementBatch, setMovementBatch] = useState(''),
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
    [selling, setSelling] = useState(false),
    [saleCompleted, setSaleCompleted] = useState(false),
    [saleMessage, setSaleMessage] = useState(''),
    [showShifts, setShowShifts] = useState(false),
    [autoPrintInvoice, setAutoPrintInvoice] = useState<SpecialistInvoice | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const holdInFlight = useRef(false);
  const saleInFlight = useRef(false);
  const saleRequestKey = useRef('');
  useEffect(() => {
    if (!ready || view !== 'sales' || saleTab !== 'pos' || modal || autoPrintInvoice || selling) return;
    const frame = window.requestAnimationFrame(() => searchRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [ready, view, saleTab, modal, autoPrintInvoice, selling]);
  useEffect(() => {
    if (!saleCompleted) return;
    const timer = window.setTimeout(() => setSaleCompleted(false), 1400);
    return () => window.clearTimeout(timer);
  }, [saleCompleted]);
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
  const heldSales = data.heldSales || [];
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
  const canDiscount = can('pharmacy.manage');
  const discount = canDiscount ? saleDiscount : 0;
  const saleDue = Math.max(0, total - discount);
  const paid = salePaid ?? (checkoutMethod === 'credit' ? 0 : saleDue);
  const needsCustomer = checkoutMethod === 'credit' || paid < saleDue;
  const paymentInvalid =
    !Number.isSafeInteger(discount) || discount < 0 || discount > total ||
    !Number.isSafeInteger(paid) || paid < 0 || paid > saleDue;

  function resetSaleAmounts() {
    setSaleDiscount(0);
    setSalePaid(undefined);
    saleRequestKey.current = '';
  }

  async function completeSale() {
    if (!ready || !can('pharmacy.sell') || !cart.length || cartUnavailable ||
        saleInFlight.current || holdInFlight.current || modal || autoPrintInvoice) return;
    if (paymentInvalid || (needsCustomer && !selectedContact)) return;

    const requestKey = saleRequestKey.current || crypto.randomUUID();
    saleRequestKey.current = requestKey;
    saleInFlight.current = true;
    setSelling(true);
    setSaleCompleted(false);
    onPending?.(true);
    setSaleMessage('');
    try {
      const sold = (await api(base + '/sales', {
        contactId: selectedContact || null,
        heldSaleId: heldSale?.id,
        heldSaleVersion: heldSale?.version,
        requestKey,
        discount: discount || undefined,
        paid,
        method: checkoutMethod === 'credit' ? 'cash' : checkoutMethod,
        lines: cart.map((line) => ({
          productId: line.id,
          quantity: line.quantity,
          unit: line.unit,
          version: byId.get(line.id)?.version,
        })),
      })) as SpecialistInvoice;
      setCart([]);
      setHeldSale(null);
      setSelectedContact('');
      setSelectedHeldId(null);
      setSalesSearch('');
      resetSaleAmounts();
      setSaleCompleted(true);
      const refreshSale = refresh().catch(() =>
        setSaleMessage('تعذّر تحديث الأرصدة. ستتم إعادة المحاولة تلقائيًا.'),
      );
      if (shouldAutoPrint(data.branch.id)) {
        // Let the cashier see the success cue before native print opens.
        await new Promise<void>((resolve) => window.setTimeout(resolve, 400));
        setAutoPrintInvoice({
          ...sold,
          receipts: paid > 0 ? [{ id: requestKey, day: sold.day, amount: paid }] : [],
        });
      }
      await refreshSale;
    } catch (cause) {
      setSaleMessage((cause as Error).message);
    } finally {
      saleInFlight.current = false;
      setSelling(false);
      onPending?.(false);
    }
  }

  const search = salesSearch.toLowerCase();
  const stockFilter = catalogFilter;
  const filtered = useMemo(
    () =>
      view !== 'sales'
        ? []
        : products.filter(
            (p) =>
              p.active !== false &&
              (!search || catalog.searchText.get(p.id)?.includes(search)) &&
              (stockFilter === 'all' ||
                (stockFilter === 'low' && catalog.stock(p) <= p.lowThreshold) ||
                (stockFilter === 'expiry' && catalog.nearExpiry.has(p.id)) ||
                (stockFilter === 'expired' && catalog.expired.has(p.id))),
          ),
    [catalog, products, search, stockFilter, view],
  );
  const currentProductPage = Math.min(productPage, Math.max(0, Math.ceil(filtered.length / 8) - 1));
  const add = (p: SpecialistProduct) => {
    setSaleCompleted(false);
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
  };
  const basketLines = () =>
    cart.map((line) => ({
      productId: line.id,
      quantity: line.quantity,
      unit: selectedUnit(byId.get(line.id)!, line.unit).label,
    }));
  const holdInvoice = async () => {
    if (!cart.length || holdInFlight.current || saleInFlight.current) return;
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
      resetSaleAmounts();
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
    if (saleInFlight.current) return;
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
    setSaleCompleted(false);
    setCart(next);
    resetSaleAmounts();
    setSalesSearch('');
    setSelectedContact(held.contactId || '');
    setHeldSale({ id: held.id, version: held.version });
    setSelectedHeldId(held.id);
    setSaleTab('pos');
    setSaleMessage('تم استرجاع الفاتورة. راجع التفاصيل قبل إتمام البيع.');
  };
  const cancelHeld = async ({ id, version }: PharmacyHeldSale) => {
    if (saleInFlight.current) return;
    if (!window.confirm('إلغاء الفاتورة المعلّقة نهائياً؟')) return;
    try {
      await api(base + '/held-sales/' + id, { version }, 'DELETE');
      if (heldSale?.id === id) {
        setHeldSale(null);
        setCart([]);
        resetSaleAmounts();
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
      selectedId={selectedSale?.id}
      receiptAllowed={(i) => can(i.kind === 'purchase' ? 'pharmacy.manage' : 'pharmacy.sell')}
      onReceipt={(i) => {
        if (can(i.kind === 'purchase' ? 'pharmacy.manage' : 'pharmacy.sell')) openReceipt(i);
      }}
    />
  );
  const canViewInventory = can('pharmacy.manage') || can('pharmacy.sell');
  const openInventory = (next: StockFilter) => {
    setFilter(next);
    setInventoryTab('products');
    setShowPurchaseList(false);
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
  const selectedHeld = matchingHeld.find((h) => h.id === selectedHeldId) ?? matchingHeld[0];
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
  const visibleSales = matchingSales.slice(currentInvoicePage * 10, (currentInvoicePage + 1) * 10);
  const selectedSale = visibleSales.find((i) => i.id === selectedSaleId) ?? visibleSales[0];
  const changeList = (next: typeof invoiceFilter, from = '', to = '', term = '') => {
    setInvoiceFilter(next);
    setInvoiceFrom(from);
    setInvoiceTo(to);
    setInvoiceSearch(term);
    setInvoicePage(0);
    setSelectedSaleId('');
    setSelectedHeldId(null);
    setPreviewSale(false);
  };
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
    changeList('all', '', '', found[0].reference);
    setSelectedSaleId(found[0].id);
    setSaleTab('invoices');
    return true;
  }
  const clearCart = () => {
    if (!cart.length || saleInFlight.current || !window.confirm('تفريغ الفاتورة الحالية؟')) return;
    setCart([]);
    resetSaleAmounts();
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
          openStock={(action) => openInventory(action === 'soon' ? 'expiry' : action)}
          openSales={
            can('pharmacy.sell')
              ? () => {
                  setSaleTab('invoices');
                  changeList('all');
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
        <div className="pharmacy-workspace-tabs pharmacy-sales">
          {saleTab === 'pos' && (
            <div className="pharmacy-head-actions">
              <button
                className="ui-button secondary"
                type="button"
                onClick={() => setShowShifts((open) => !open)}
                aria-expanded={showShifts}
              >
                <Wallet size={17} /> {showShifts ? 'إخفاء إدارة الدخل' : 'إدارة الدخل'}
              </button>
              <button
                className="ui-button secondary"
                type="button"
                onClick={() => {
                  changeList('held');
                  setSaleTab('invoices');
                }}
              >
                <Pause size={16} /> المعلّقة ({number(heldSales.length)})
              </button>
            </div>
          )}
          <SettingsTabs
            label="أقسام البيع"
            value={saleTab}
            onChange={(id) => {
              if (id !== saleTab) {
                if (id === 'invoices') changeList('all');
                if (id === 'returns') setReturnInvoice('');
                setSaleTab(id as typeof saleTab);
                setSaleMessage('');
              }
            }}
            activeOnly
            tabs={[
              {
                id: 'pos',
                label: 'الكاشير',
                icon: <ShoppingCart size={18} />,
                content: (
                  <>
                    {showShifts && (
                      <div className="pharmacy-income">
                        <PharmacyOperations
                          data={data}
                          view={view}
                          base={base}
                          refresh={refresh}
                          can={can}
                          onPending={onPending}
                          salePane="shifts"
                        />
                      </div>
                    )}
                    {!can('pharmacy.sell') ? (
                      <Empty>ما عندك صلاحية البيع. تواصل مع مسؤول الحساب.</Empty>
                    ) : (
                      <div
                        className="special-pos pharmacy-split pharmacy-pos"
                        onKeyDown={(event) => {
                          if (modal || autoPrintInvoice || !cart.length || holding || selling || event.repeat)
                            return;
                          if ((event.key === 'F2' || event.key === 'F12') && !cartUnavailable) {
                            event.preventDefault();
                            void completeSale();
                          } else if (event.key === 'F3') {
                            event.preventDefault();
                            void holdInvoice();
                          } else if (event.key === 'F4') {
                            event.preventDefault();
                            clearCart();
                          }
                        }}
                      >
                        <section className="ui-card pharmacy-catalog" inert={selling}>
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
                          {filtered.length ? (
                            <div className="pharmacy-sale-results">
                              {filtered
                                .slice(currentProductPage * 8, (currentProductPage + 1) * 8)
                                .map((p) => (
                                  <SaleProduct
                                    key={p.id}
                                    product={p}
                                    available={stock(p)}
                                    onAdd={() => {
                                      add(p);
                                      searchRef.current?.focus({ preventScroll: true });
                                    }}
                                  />
                                ))}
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
                        <aside className="ui-card special-cart" aria-busy={selling && !saleCompleted}>
                          <div className="special-toolbar">
                            <h2>
                              <ReceiptText size={19} /> الفاتورة الحالية
                            </h2>
                            <span className="pharmacy-line-count">{number(cart.length)} أصناف</span>
                          </div>
                          <div className="pharmacy-customer-line" inert={selling}>
                            <label className="field">
                              <UserRound size={18} aria-hidden />
                              <select
                                aria-label="عميل الفاتورة"
                                value={selectedContact}
                                required={needsCustomer && cart.length > 0}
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
                          <div className="pharmacy-cart-items" inert={selling && cart.length > 0}>
                            {cart.length ? (
                              cart.map((l) => {
                                const p = byId.get(l.id)!,
                                  unit = selectedUnit(p, l.unit);
                                return (
                                  <div className="special-cart-line" key={l.id}>
                                    <ProductIcon form={p.form} />
                                    <div className="pharmacy-product-name">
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
                                            {u.label}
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
                                              x.id === l.id
                                                ? { ...x, quantity: x.quantity - 1 }
                                                : x,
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
                                    </div>
                                    <strong className="pharmacy-line-total">
                                      {money(unit.price * l.quantity)}
                                    </strong>
                                    <button
                                      className="icon-button"
                                      type="button"
                                      aria-label={'حذف ' + p.name}
                                      onClick={() => {
                                        if (cart.length === 1) resetSaleAmounts();
                                        setCart((old) => old.filter((x) => x.id !== l.id));
                                      }}
                                    >
                                      <Trash2 size={16} />
                                    </button>
                                  </div>
                                );
                              })
                            ) : saleCompleted ? (
                              <div className="pharmacy-sale-completed" role="status">
                                <svg width="116" height="84" viewBox="0 0 116 84" aria-hidden="true">
                                  <circle className="sale-halo" cx="58" cy="42" r="36" />
                                  <circle className="sale-disc" cx="58" cy="42" r="29" />
                                  <path className="sale-tick" pathLength="1" d="M45 42l9 9 18-19" />
                                  <g className="sale-sparks" fill="currentColor">
                                    <path d="M14 17q0 6 6 6-6 0-6 6 0-6-6-6 6 0 6-6M103 51q0 5 5 5-5 0-5 5 0-5-5-5 5 0 5-5" />
                                    <circle cx="16" cy="61" r="2" />
                                    <circle cx="98" cy="18" r="2.5" />
                                  </g>
                                </svg>
                                <strong>تم البيع</strong>
                              </div>
                            ) : (
                              <Empty>ابحث عن دواء وأضفه للفاتورة.</Empty>
                            )}
                          </div>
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
                                  disabled={selling}
                                  onClick={() => {
                                    setCheckoutMethod(method);
                                    setSalePaid(undefined);
                                  }}
                                >
                                  <Icon size={16} /> {label}
                                </button>
                              ))}
                            </div>
                            {!!cart.length && (
                              <div className="pharmacy-payment-amounts">
                                {canDiscount && (
                                  <label className="field">
                                    <span>خصم الفاتورة (د.ع)</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={total}
                                      step={1}
                                      disabled={selling}
                                      value={saleDiscount}
                                      onChange={(event) => {
                                        setSaleDiscount(Number(event.target.value));
                                        setSalePaid(undefined);
                                      }}
                                    />
                                  </label>
                                )}
                                <label className="field">
                                  <span>المبلغ المقبوض (د.ع)</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={saleDue}
                                    step={1}
                                    disabled={selling}
                                    value={paid}
                                    onChange={(event) => setSalePaid(Number(event.target.value))}
                                  />
                                </label>
                              </div>
                            )}
                            <div className="special-total">
                              <span>الإجمالي</span>
                              <strong>{money(saleDue)}</strong>
                            </div>
                            {cart.length > 0 && needsCustomer && !selectedContact && (
                              <p className="special-help pharmacy-payment-hint">اختار عميل الفاتورة لإتمام البيع الآجل.</p>
                            )}
                            {cart.length > 0 && paymentInvalid && (
                              <p className="special-help pharmacy-payment-hint">راجع مبلغ الخصم والمقبوض قبل البيع.</p>
                            )}
                            <button
                              type="button"
                              className="ui-button pharmacy-complete-sale"
                              disabled={!ready || !cart.length || holding || selling || cartUnavailable || paymentInvalid || (needsCustomer && !selectedContact)}
                              onClick={() => void completeSale()}
                            >
                              <CheckCheck size={19} /> {selling && cart.length > 0 ? 'جارٍ إتمام البيع…' : 'إتمام البيع'} <kbd aria-hidden="true">F2</kbd>
                            </button>
                            <button
                              type="button"
                              className="ui-button secondary"
                              disabled={!cart.length || holding || selling}
                              onClick={() => void holdInvoice()}
                            >
                              <Pause size={17} /> {holding ? 'جارٍ الحفظ…' : 'تعليق الفاتورة'}{' '}
                              <kbd aria-hidden="true">F3</kbd>
                            </button>
                            <button
                              className="ui-button secondary"
                              type="button"
                              disabled={!cart.length || holding || selling}
                              onClick={clearCart}
                            >
                              <Trash2 size={16} /> تفريغ الفاتورة <kbd aria-hidden="true">F4</kbd>
                            </button>
                          </div>
                          <p className="special-help">
                            <Info size={15} aria-hidden /> البيع الآجل يتطلب اختيار عميل. المنتهي
                            غير متاح للبيع.
                          </p>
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
                  <div className="pharmacy-split pharmacy-record-layout pharmacy-invoice-view">
                    <section className="ui-card control-stack">
                      <div className="special-toolbar">
                        <h2>الفواتير</h2>
                        <AccountSwitch
                          label="قوائم فواتير البيع"
                          choices={[
                            { id: 'sales', label: 'فواتير البيع المسجّلة', icon: ReceiptText },
                            { id: 'held', label: 'المعلّقة', icon: Pause, count: heldSales.length },
                          ]}
                          value={invoiceFilter === 'held' ? 'held' : 'sales'}
                          onChange={(id) => changeList(id === 'held' ? 'held' : 'all')}
                        />
                      </div>
                      <div className="pharmacy-filter-bar">
                        <SearchBox
                          label="ابحث برقم الفاتورة أو اسم العميل"
                          value={invoiceSearch}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && scanInvoice(e.currentTarget.value))
                              e.preventDefault();
                          }}
                          onChange={(value) =>
                            changeList(invoiceFilter, invoiceFrom, invoiceTo, value)
                          }
                        />
                        <RecordFilters
                          value={{
                            from: invoiceFrom,
                            to: invoiceTo,
                            status: invoiceFilter === 'held' ? undefined : invoiceFilter,
                          }}
                          onFilter={({ from, to, status }) => {
                            changeList(
                              invoiceFilter === 'held'
                                ? 'held'
                                : status === 'credit' || status === 'complete'
                                  ? status
                                  : 'all',
                              from,
                              to,
                              invoiceSearch,
                            );
                          }}
                        />
                      </div>
                      {invoiceFilter === 'held' && (
                        <div className="special-held-list">
                          {!matchingHeld.length && (
                            <Empty>لا توجد فواتير معلّقة ضمن الفلاتر.</Empty>
                          )}
                          {matchingHeld.map((h) => (
                            <article
                              key={h.id}
                              className="ui-card"
                              data-selected={selectedHeld?.id === h.id}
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
                          {documentList(visibleSales, (invoice) => {
                            setSelectedSaleId(invoice.id);
                            setSelectedHeldId(null);
                          })}
                          <PharmacyPagination
                            page={currentInvoicePage}
                            pageSize={10}
                            total={matchingSales.length}
                            onChange={(page) => {
                              setInvoicePage(page);
                              setSelectedSaleId('');
                            }}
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
          {inventoryTab === 'products' && can('pharmacy.manage') && (
            <div className="pharmacy-head-actions">
              <button
                type="button"
                className="ui-button secondary"
                aria-expanded={showPurchaseList}
                onClick={() => setShowPurchaseList((v) => !v)}
              >
                <ClipboardList size={16} /> قائمة شراء النواقص
              </button>
              <button type="button" className="ui-button" onClick={() => setModal('product')}>
                <Plus size={18} />
                إضافة للمخزون
              </button>
            </div>
          )}
          {inventoryTab !== 'products' && can('pharmacy.manage') && (
            <div className="pharmacy-head-actions" ref={setInventoryActions} />
          )}
          <InventoryActionTarget.Provider value={inventoryActions}>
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
                      <InventoryProducts
                        products={products}
                        initialFilter={filter}
                        stock={stock}
                        canManage={can('pharmacy.manage')}
                        onMovement={(productId, batchId) => {
                          setMovementProduct(productId);
                          setMovementBatch(batchId || '');
                          setInventoryTab('movements');
                        }}
                        editor={(id, select) => (
                          <PharmacyOperations
                            data={data}
                            view="inventory"
                            base={base}
                            refresh={refresh}
                            can={can}
                            onPending={onPending}
                            selectedProductId={id}
                            onSelectProduct={select}
                          />
                        )}
                      />
                    </>
                  ),
                },
                ...(can('pharmacy.manage')
                  ? [
                      {
                        id: 'count',
                        label: 'الجرد',
                        icon: <ClipboardList size={17} />,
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
                        icon: <ArrowLeftRight size={17} />,
                        content: (
                          <PharmacyMovements
                            base={base}
                            data={data}
                            initialBatch={movementBatch}
                            initialProduct={movementProduct}
                          />
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </InventoryActionTarget.Provider>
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
            can={can}
            financeOpen={showFinanceOperations}
            onFinanceToggle={() => setShowFinanceOperations((open) => !open)}
            onNavigate={(target, supplierId, period) => {
              switch (target) {
                case 'saleReturns':
                  if (!can('pharmacy.manage') || !can('pharmacy.sell')) return;
                  setReturnInvoice('');
                  setSaleTab('returns');
                  go('sales', period);
                  break;
                case 'purchaseReturns':
                  if (!can('pharmacy.manage')) return;
                  setTab('returns');
                  go('purchases', period);
                  break;
                case 'sales':
                  if (!can('pharmacy.sell')) return;
                  changeList('all', period?.from, period?.to);
                  setSaleTab('invoices');
                  go('sales');
                  break;
                case 'suppliers':
                case 'purchases':
                  if (!can('pharmacy.manage')) return;
                  setTab(target === 'suppliers' ? 'suppliers' : 'invoices');
                  go('purchases', supplierId ? { supplier: supplierId } : period);
                  break;
                case 'debts':
                  go('customers', { customerView: 'debts' });
                  break;
                case 'movements':
                  if (!can('pharmacy.manage')) return;
                  setMovementBatch('');
                  setMovementProduct('');
                  setInventoryTab('movements');
                  go('inventory', period);
                  break;
                default:
                  if (canViewInventory) openInventory(target === 'inventory' ? 'all' : target);
              }
            }}
          />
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
      {autoPrintInvoice && (
        <AutomaticSalePrint
          invoice={autoPrintInvoice}
          pharmacyName={data.organization.name}
          logo={data.pharmacyBranding?.logo}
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
