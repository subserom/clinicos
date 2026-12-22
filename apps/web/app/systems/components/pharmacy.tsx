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
  BarChart3,
  Boxes,
  HandCoins,
  TrendingUp,
  WalletCards,
  Download,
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
    [purchaseTab, setPurchaseTab] = useState<'invoices' | 'suppliers' | 'returns' | 'accounts'>('invoices'),
    [purchaseSearch, setPurchaseSearch] = useState(''),
    [purchaseStatus, setPurchaseStatus] = useState<'all' | 'paid' | 'due'>('all'),
    [selectedPurchaseInvoiceId, setSelectedPurchaseInvoiceId] = useState<string | null>(null),
    [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null),
    [customerTab, setCustomerTab] = useState<'customers' | 'debts'>('customers'),
    [customerSearch, setCustomerSearch] = useState(''),
    [customerBalance, setCustomerBalance] = useState<'all' | 'due' | 'settled'>('all'),
    [debtStatus, setDebtStatus] = useState<'all' | 'partial' | 'unpaid'>('all'),
    [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null),
    [selectedDebtInvoiceId, setSelectedDebtInvoiceId] = useState<string | null>(null),
    [reportTab, setReportTab] = useState<
      'sales' | 'profits' | 'inventory' | 'purchases' | 'debts'
    >('sales'),
    [reportDraftFrom, setReportDraftFrom] = useState(addDays(baghdadDay(), -30)),
    [reportDraftTo, setReportDraftTo] = useState(baghdadDay()),
    [reportDraftMethod, setReportDraftMethod] = useState('all'),
    [reportFilter, setReportFilter] = useState({
      from: addDays(baghdadDay(), -30),
      to: baghdadDay(),
      method: 'all',
    }),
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
  const filteredPurchases = purchases.filter((invoice) => {
      const query = purchaseSearch.trim().toLowerCase(),
        supplier = (suppliers.find((item) => item.id === invoice.contactId)?.name || '').toLowerCase(),
        balance = invoiceBalance(invoice);
      return (
        (!query || invoice.reference.toLowerCase().includes(query) || supplier.includes(query)) &&
        (purchaseStatus === 'all' ||
          (purchaseStatus === 'paid' && balance <= 0) ||
          (purchaseStatus === 'due' && balance > 0))
      );
    }),
    selectedPurchaseInvoice =
      filteredPurchases.find((invoice) => invoice.id === selectedPurchaseInvoiceId) ||
      filteredPurchases[0] ||
      null,
    selectedSupplier =
      suppliers.find((supplier) => supplier.id === selectedSupplierId) || suppliers[0] || null,
    selectedSupplierPurchases = selectedSupplier
      ? purchases.filter((invoice) => invoice.contactId === selectedSupplier.id)
      : [];
  const selectedCustomer =
      customers.find((customer) => customer.id === selectedCustomerId) || customers[0] || null,
    selectedCustomerSales = selectedCustomer
      ? sales.filter((invoice) => invoice.contactId === selectedCustomer.id)
      : [],
    filteredCustomers = customers.filter((customer) => {
      const rows = sales.filter((invoice) => invoice.contactId === customer.id),
        balance = rows.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0),
        query = customerSearch.trim().toLowerCase();
      return (
        (!query || (customer.name + ' ' + customer.phone).toLowerCase().includes(query)) &&
        (customerBalance === 'all' ||
          (customerBalance === 'due' && balance > 0) ||
          (customerBalance === 'settled' && balance <= 0))
      );
    }),
    debtInvoices = sales.filter((invoice) => {
      const balance = invoiceBalance(invoice),
        paid = invoicePaid(invoice),
        query = customerSearch.trim().toLowerCase(),
        customer = (customers.find((item) => item.id === invoice.contactId)?.name || '').toLowerCase();
      return (
        balance > 0 &&
        (!query || invoice.reference.toLowerCase().includes(query) || customer.includes(query)) &&
        (debtStatus === 'all' ||
          (debtStatus === 'partial' && paid > 0) ||
          (debtStatus === 'unpaid' && paid <= 0))
      );
    }),
    selectedDebtInvoice =
      debtInvoices.find((invoice) => invoice.id === selectedDebtInvoiceId) || debtInvoices[0] || null,
    debtCustomer = selectedDebtInvoice
      ? customers.find((customer) => customer.id === selectedDebtInvoice.contactId) || null
      : null,
    debtCustomerSales = debtCustomer
      ? sales.filter((invoice) => invoice.contactId === debtCustomer.id)
      : [];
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
  const reportSales = sales.filter(
      (invoice) => invoice.day >= reportFilter.from && invoice.day <= reportFilter.to,
    ),
    reportPurchases = purchases.filter(
      (invoice) => invoice.day >= reportFilter.from && invoice.day <= reportFilter.to,
    ),
    reportDebtInvoices = reportSales.filter((invoice) => invoiceBalance(invoice) > 0),
    reportSalesTotal = reportSales.reduce((sum, invoice) => sum + invoice.total, 0),
    reportReturnsTotal = reportSales.reduce(
      (sum, invoice) => sum + (invoice.returnedTotal || 0),
      0,
    ),
    reportNetSales = reportSales.reduce((sum, invoice) => sum + invoiceNet(invoice), 0),
    reportPaid = reportSales.reduce((sum, invoice) => sum + invoicePaid(invoice), 0),
    reportDebt = reportSales.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0),
    reportPurchaseTotal = reportPurchases.reduce((sum, invoice) => sum + invoiceNet(invoice), 0),
    reportSupplierDue = reportPurchases.reduce(
      (sum, invoice) => sum + invoiceBalance(invoice),
      0,
    ),
    reportDailyRows = Array.from(new Set(reportSales.map((invoice) => invoice.day)))
      .sort((a, b) => b.localeCompare(a))
      .map((day) => {
        const rows = reportSales.filter((invoice) => invoice.day === day),
          gross = rows.reduce((sum, invoice) => sum + invoice.total, 0),
          returned = rows.reduce((sum, invoice) => sum + (invoice.returnedTotal || 0), 0);
        return { day, count: rows.length, gross, returned, net: gross - returned };
      }),
    reportPurchaseDailyRows = Array.from(new Set(reportPurchases.map((invoice) => invoice.day)))
      .sort((a, b) => b.localeCompare(a))
      .map((day) => {
        const rows = reportPurchases.filter((invoice) => invoice.day === day);
        return {
          day,
          count: rows.length,
          total: rows.reduce((sum, invoice) => sum + invoiceNet(invoice), 0),
          paid: rows.reduce((sum, invoice) => sum + invoicePaid(invoice), 0),
          due: rows.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0),
        };
      }),
    reportTopProducts = Array.from(
      reportSales
        .flatMap((invoice) => invoice.lines)
        .reduce((map, line) => {
          const current = map.get(line.name) || { name: line.name, quantity: 0, revenue: 0 };
          current.quantity += line.quantity;
          current.revenue += line.quantity * line.price;
          map.set(line.name, current);
          return map;
        }, new Map<string, { name: string; quantity: number; revenue: number }>())
        .values(),
    )
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5),
    reportMaxDay = Math.max(1, ...reportDailyRows.map((row) => row.net)),
    reportStockValue = products.reduce(
      (sum, product) =>
        sum +
        product.batches.reduce(
          (batchSum, batch) => batchSum + batch.quantity * (batch.unitCost || 0),
          0,
        ),
      0,
    ),
    reportExpired = products.filter((product) =>
      product.batches.some((batch) => batch.quantity > 0 && batch.expiresOn < today),
    ).length,
    reportExpiring = products.filter((product) =>
      product.batches.some(
        (batch) => batch.quantity > 0 && batch.expiresOn >= today && batch.expiresOn <= near,
      ),
    ).length,
    reportLowStock = products.filter((product) => stock(product) <= product.lowThreshold).length,
    overviewDays = Array.from({ length: 7 }, (_, index) => addDays(today, index - 6)),
    overviewDayRows = overviewDays.map((day) => ({
      day,
      sales: sales
        .filter((invoice) => invoice.day === day)
        .reduce((sum, invoice) => sum + invoiceNet(invoice), 0),
      purchases: purchases
        .filter((invoice) => invoice.day === day)
        .reduce((sum, invoice) => sum + invoiceNet(invoice), 0),
    })),
    overviewChartMax = Math.max(
      1,
      ...overviewDayRows.flatMap((row) => [row.sales, row.purchases]),
    ),
    overviewSalesPoints = overviewDayRows
      .map(
        (row, index) =>
          `${40 + index * 100},${210 - (row.sales / overviewChartMax) * 165}`,
      )
      .join(' '),
    overviewPurchasePoints = overviewDayRows
      .map(
        (row, index) =>
          `${40 + index * 100},${210 - (row.purchases / overviewChartMax) * 165}`,
      )
      .join(' '),
    overviewSalesToday = sales
      .filter((invoice) => invoice.day === today)
      .reduce((sum, invoice) => sum + invoiceNet(invoice), 0),
    overviewReceivedToday = sales
      .flatMap((invoice) => invoice.receipts)
      .filter((payment) => payment.day === today)
      .reduce((sum, payment) => sum + payment.amount, 0),
    overviewCustomerDebt = sales.reduce(
      (sum, invoice) => sum + invoiceBalance(invoice),
      0,
    ),
    overviewSupplierDue = purchases.reduce(
      (sum, invoice) => sum + invoiceBalance(invoice),
      0,
    ),
    overviewDueSupplierInvoices = purchases.filter((invoice) => invoiceBalance(invoice) > 0).length,
    overviewTopProducts = Array.from(
      sales
        .flatMap((invoice) => invoice.lines)
        .reduce((map, line) => {
          const current = map.get(line.name) || { name: line.name, quantity: 0, revenue: 0 };
          current.quantity += line.quantity;
          current.revenue += line.quantity * line.price;
          map.set(line.name, current);
          return map;
        }, new Map<string, { name: string; quantity: number; revenue: number }>())
        .values(),
    )
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 4),
    overviewTopQuantity = Math.max(1, ...overviewTopProducts.map((product) => product.quantity)),
    overviewIncoming = data.incoming || [];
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
        <div className="pharmacy-overview-workspace">
          <header className="pharmacy-overview-heading">
            <div>
              <h2>نظرة عامة</h2>
              <p>ملخص عمل الصيدلية اليوم</p>
            </div>
            {can('pharmacy.sell') && (
              <button className="ui-button pharmacy-overview-primary" onClick={() => go('sales')}>
                <ShoppingCart size={19} /> فتح الكاشير
              </button>
            )}
          </header>

          <div className="pharmacy-overview-kpis">
            <section className="ui-card sales"><span><CircleDollarSign size={22} /> مبيعات اليوم</span><strong>{money(overviewSalesToday)}</strong></section>
            <section className="ui-card received"><span><WalletCards size={22} /> المقبوض اليوم</span><strong>{money(overviewReceivedToday)}</strong></section>
            <section className="ui-card net"><span><BarChart3 size={22} /> صافي مبيعات اليوم</span><strong>{money(overviewSalesToday)}</strong></section>
            <section className="ui-card debt"><span><UserPlus size={22} /> ديون العملاء</span><strong>{money(overviewCustomerDebt)}</strong></section>
            <section className="ui-card suppliers"><span><Truck size={22} /> مستحقات الموردين</span><strong>{money(overviewSupplierDue)}</strong></section>
            <section className="ui-card alerts"><span><AlertTriangle size={22} /> تنبيهات المخزون</span><strong>{number(reportLowStock + reportExpiring + reportExpired)}</strong></section>
          </div>

          <div className="pharmacy-overview-main-grid">
            <section className="ui-card pharmacy-overview-chart-card">
              <div className="pharmacy-overview-card-title">
                <h3><BarChart3 size={21} /> المبيعات والمشتريات آخر ٧ أيام</h3>
                <div className="pharmacy-chart-legend"><span><i className="sale" /> المبيعات</span><span><i className="purchase" /> المشتريات</span></div>
              </div>
              <div className="pharmacy-overview-chart">
                <svg viewBox="0 0 680 230" preserveAspectRatio="none" role="img" aria-label="مقارنة المبيعات والمشتريات خلال آخر سبعة أيام">
                  <defs>
                    <linearGradient id="overview-sales-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--green)" stopOpacity=".24"/><stop offset="1" stopColor="var(--green)" stopOpacity="0"/></linearGradient>
                  </defs>
                  <g className="grid-lines"><line x1="40" x2="640" y1="45" y2="45"/><line x1="40" x2="640" y1="100" y2="100"/><line x1="40" x2="640" y1="155" y2="155"/><line x1="40" x2="640" y1="210" y2="210"/></g>
                  <polygon points={`40,210 ${overviewSalesPoints} 640,210`} fill="url(#overview-sales-fill)" />
                  <polyline className="sales-line" points={overviewSalesPoints} />
                  <polyline className="purchases-line" points={overviewPurchasePoints} />
                  {overviewDayRows.map((row, index) => <g key={row.day}><circle className="sales-dot" cx={40 + index * 100} cy={210 - (row.sales / overviewChartMax) * 165} r="5"/><circle className="purchases-dot" cx={40 + index * 100} cy={210 - (row.purchases / overviewChartMax) * 165} r="4"/></g>)}
                </svg>
                <div className="pharmacy-overview-chart-labels">{overviewDayRows.map((row) => <span key={row.day}>{date(row.day)}</span>)}</div>
              </div>
            </section>

            <section className="ui-card pharmacy-overview-alerts">
              <div className="pharmacy-overview-card-title"><h3><AlertTriangle size={21} /> تنبيهات الصيدلية</h3></div>
              <button type="button" onClick={() => go('inventory')}><span className="danger">{number(reportLowStock)}</span><b>أصناف مخزون منخفض</b><small>عرض المخزون</small></button>
              <button type="button" onClick={() => go('inventory')}><span className="purple">{number(reportExpiring + reportExpired)}</span><b>تشغيلات منتهية أو قريبة</b><small>خلال ٩٠ يوماً</small></button>
              <button type="button" onClick={() => go('purchases')}><span className="warning">{number(overviewDueSupplierInvoices)}</span><b>فواتير مورد مستحقة</b><small>{money(overviewSupplierDue)}</small></button>
            </section>
          </div>

          <div className="pharmacy-overview-lower-grid">
            <section className="ui-card pharmacy-overview-quick">
              <div className="pharmacy-overview-card-title"><h3><ScanLine size={21} /> الاختصارات السريعة</h3></div>
              <div>
                <button type="button" disabled={!can('pharmacy.sell')} onClick={() => go('sales')}><ShoppingCart size={24} /><span>فتح الكاشير</span></button>
                <button type="button" disabled={!can('pharmacy.manage')} onClick={() => setModal('product')}><Plus size={24} /><span>إضافة دواء</span></button>
                <button type="button" disabled={!can('pharmacy.manage')} onClick={() => setModal('purchase')}><Truck size={24} /><span>فاتورة شراء</span></button>
                <button type="button" disabled={!can('pharmacy.manage')} onClick={() => go('inventory')}><Package size={24} /><span>جرد المخزون</span></button>
                <button type="button" disabled={!can('pharmacy.sell')} onClick={() => setModal('customer')}><UserPlus size={24} /><span>إضافة عميل</span></button>
                <button type="button" disabled={!can('finance.manage')} onClick={() => go('reports')}><BarChart3 size={24} /><span>التقارير</span></button>
              </div>
            </section>

            <section className="ui-card pharmacy-overview-recent">
              <div className="pharmacy-overview-card-title"><h3><ReceiptText size={21} /> آخر عمليات البيع</h3><button type="button" onClick={() => { setSaleTab('invoices'); go('sales'); }}>عرض الكل</button></div>
              {sales.length ? <div className="special-table-wrap"><table className="ui-table"><thead><tr><th>الفاتورة</th><th>العميل</th><th>المبلغ</th><th>الحالة</th></tr></thead><tbody>{sales.slice(0, 4).map((invoice) => {
                const balance = invoiceBalance(invoice);
                return <tr key={invoice.id}><td dir="ltr"><b>{invoice.reference}</b></td><td>{contactName(invoice.contactId)}</td><td>{money(invoiceNet(invoice))}</td><td><span className={'special-badge ' + (balance > 0 ? 'warn' : 'success')}>{balance > 0 ? 'آجل' : 'مدفوع'}</span></td></tr>;
              })}</tbody></table></div> : <Empty>لا توجد عمليات بيع مسجلة بعد.</Empty>}
            </section>

            <section className="ui-card pharmacy-overview-moving">
              <div className="pharmacy-overview-card-title"><h3><Package size={21} /> الأصناف الأكثر حركة</h3></div>
              {overviewTopProducts.length ? overviewTopProducts.map((product, index) => <article key={product.name}><span>{number(index + 1)}</span><div><b>{product.name}</b><small>{number(product.quantity)} وحدة</small><i><em style={{ width: (product.quantity / overviewTopQuantity) * 100 + '%' }} /></i></div></article>) : <Empty>تظهر الأصناف هنا بعد تسجيل عمليات البيع.</Empty>}
            </section>
          </div>

          <section className="ui-card pharmacy-overview-incoming">
            <div><RotateCcw size={23} /><span><b>التحويلات الواردة من العيادات</b><small>{overviewIncoming.length ? number(overviewIncoming.length) + ' وصفات أو طلبات بانتظار المتابعة' : 'لا توجد تحويلات واردة متاحة'}</small></span></div>
            <button className="ui-button secondary" type="button" onClick={() => void refresh()}>تحديث التحويلات</button>
          </section>
        </div>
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
        <div className="pharmacy-purchases-workspace">
          <div className="tabs pharmacy-purchase-tabs" role="tablist" aria-label="أقسام المشتريات والموردين">
            {([
              ['invoices', 'فواتير الشراء', <FileText size={18} key="purchase-invoices" />],
              ['suppliers', 'الموردون', <Truck size={18} key="purchase-suppliers" />],
              ['returns', 'مرتجعات الشراء', <RotateCcw size={18} key="purchase-returns" />],
              ['accounts', 'حسابات الموردين', <CircleDollarSign size={18} key="purchase-accounts" />],
            ] as const).map(([id, label, icon]) => (
              <button key={id} type="button" role="tab" aria-selected={purchaseTab === id}
                onClick={() => {
                  setPurchaseTab(id);
                  setPurchaseSearch('');
                  setPurchaseStatus('all');
                }}>
                {icon}{label}
              </button>
            ))}
          </div>

          {purchaseTab === 'invoices' && (
            <>
              <Stats items={[
                { label: 'إجمالي المشتريات', value: money(purchases.reduce((sum, invoice) => sum + invoiceNet(invoice), 0)) },
                { label: 'عدد الفواتير', value: purchases.length },
                { label: 'المدفوع', value: money(purchases.reduce((sum, invoice) => sum + invoicePaid(invoice), 0)) },
                { label: 'المستحق', value: money(purchases.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0)), warning: true },
              ]} />
              <section className="ui-card pharmacy-purchase-toolbar">
                <SearchBox value={purchaseSearch} onChange={setPurchaseSearch}
                  label="ابحث برقم الفاتورة أو اسم المورد" />
                <label>حالة الدفع
                  <select value={purchaseStatus} onChange={(event) => setPurchaseStatus(event.target.value as typeof purchaseStatus)}>
                    <option value="all">كل الحالات</option>
                    <option value="paid">مدفوع</option>
                    <option value="due">عليه مستحق</option>
                  </select>
                </label>
                {can('pharmacy.manage') && <div className="actions">
                  <button className="ui-button secondary" onClick={() => setModal('supplier')}><UserPlus size={18} /> إضافة مورد</button>
                  <button className="ui-button" disabled={!products.length || !suppliers.length}
                    onClick={() => setModal('purchase')}><Plus size={18} /> فاتورة شراء جديدة</button>
                </div>}
              </section>
              <div className="pharmacy-purchase-layout">
                <section className="ui-card pharmacy-purchase-list">
                  {filteredPurchases.length ? <div className="special-table-wrap">
                    <table className="ui-table pharmacy-purchase-table">
                      <thead><tr><th>رقم الفاتورة</th><th>المورد</th><th>التاريخ</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th><th>الحالة</th></tr></thead>
                      <tbody>{filteredPurchases.map((invoice) => {
                        const balance = invoiceBalance(invoice);
                        return <tr key={invoice.id} className={selectedPurchaseInvoice?.id === invoice.id ? 'selected' : ''}
                          tabIndex={0} onClick={() => setSelectedPurchaseInvoiceId(invoice.id)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') setSelectedPurchaseInvoiceId(invoice.id);
                          }}>
                          <td><b dir="ltr">{invoice.reference}</b></td>
                          <td>{contactName(invoice.contactId)}</td>
                          <td>{date(invoice.day)}</td>
                          <td>{money(invoiceNet(invoice))}</td>
                          <td>{money(invoicePaid(invoice))}</td>
                          <td>{money(balance)}</td>
                          <td><span className={'special-badge ' + (balance > 0 ? 'warn' : '')}>{balance > 0 ? 'مدفوع جزئياً' : 'مدفوع'}</span></td>
                        </tr>;
                      })}</tbody>
                    </table>
                  </div> : <Empty>لا توجد فواتير تطابق البحث أو التصفية.</Empty>}
                </section>
                <aside className="ui-card pharmacy-purchase-detail">
                  <div className="pharmacy-inventory-panel-heading"><div><span>تفاصيل فاتورة الشراء</span><h3 dir="ltr">{selectedPurchaseInvoice?.reference || '—'}</h3></div><ReceiptText size={24} /></div>
                  {selectedPurchaseInvoice ? <>
                    <div className="pharmacy-detail-meta">
                      <span>المورد <b>{contactName(selectedPurchaseInvoice.contactId)}</b></span>
                      <span>التاريخ <b>{date(selectedPurchaseInvoice.day)}</b></span>
                      <span>عدد الأصناف <b>{number(selectedPurchaseInvoice.lines.length)}</b></span>
                      <span>حالة الدفع <b>{invoiceBalance(selectedPurchaseInvoice) > 0 ? 'مدفوع جزئياً' : 'مدفوع'}</b></span>
                    </div>
                    <div className="pharmacy-detail-lines">{selectedPurchaseInvoice.lines.map((line, index) => <div key={index}>
                      <b>{line.name}</b><span>{number(line.quantity)} × {money(line.price)}</span><strong>{money(line.quantity * line.price)}</strong>
                    </div>)}</div>
                    <div className="pharmacy-detail-totals">
                      <span>الإجمالي <b>{money(invoiceNet(selectedPurchaseInvoice))}</b></span>
                      <span>المدفوع <b>{money(invoicePaid(selectedPurchaseInvoice))}</b></span>
                      <span className={invoiceBalance(selectedPurchaseInvoice) > 0 ? 'due' : ''}>المتبقي <b>{money(invoiceBalance(selectedPurchaseInvoice))}</b></span>
                    </div>
                    <div className="pharmacy-detail-actions">
                      <button className="ui-button" onClick={() => setPreviewInvoice(selectedPurchaseInvoice)}><Printer size={17} /> عرض الفاتورة</button>
                      {invoiceBalance(selectedPurchaseInvoice) > 0 && <button className="ui-button secondary" onClick={() => openReceipt(selectedPurchaseInvoice)}><CircleDollarSign size={17} /> تسجيل دفعة</button>}
                      <button className="ui-button secondary" onClick={() => { setReturnInvoiceId(selectedPurchaseInvoice.id); setPurchaseTab('returns'); }}><RotateCcw size={17} /> فتح مرتجع</button>
                    </div>
                  </> : <Empty>اختر فاتورة لعرض تفاصيلها.</Empty>}
                </aside>
              </div>
            </>
          )}

          {purchaseTab === 'suppliers' && (
            <>
              <Stats items={[
                { label: 'إجمالي الموردين', value: suppliers.length },
                { label: 'موردون لديهم فواتير', value: suppliers.filter((supplier) => purchases.some((invoice) => invoice.contactId === supplier.id)).length },
                { label: 'إجمالي المستحقات', value: money(purchases.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0)), warning: true },
                { label: 'إجمالي المدفوع', value: money(purchases.reduce((sum, invoice) => sum + invoicePaid(invoice), 0)) },
              ]} />
              <section className="ui-card pharmacy-purchase-toolbar">
                <SearchBox value={purchaseSearch} onChange={setPurchaseSearch} label="ابحث باسم المورد أو رقم الهاتف" />
                {can('pharmacy.manage') && <button className="ui-button" onClick={() => setModal('supplier')}><Plus size={18} /> إضافة مورد</button>}
              </section>
              <div className="pharmacy-purchase-layout">
                <section className="ui-card pharmacy-purchase-list">
                  {suppliers.length ? <div className="special-table-wrap"><table className="ui-table pharmacy-purchase-table">
                    <thead><tr><th>المورد</th><th>الهاتف</th><th>عدد الفواتير</th><th>إجمالي المشتريات</th><th>المدفوع</th><th>المستحق</th></tr></thead>
                    <tbody>{suppliers.filter((supplier) => (supplier.name + ' ' + supplier.phone).toLowerCase().includes(purchaseSearch.toLowerCase())).map((supplier) => {
                      const rows = purchases.filter((invoice) => invoice.contactId === supplier.id);
                      return <tr key={supplier.id} className={selectedSupplier?.id === supplier.id ? 'selected' : ''}
                        tabIndex={0} onClick={() => setSelectedSupplierId(supplier.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') setSelectedSupplierId(supplier.id);
                        }}>
                        <td><b>{supplier.name}</b></td><td dir="ltr">{supplier.phone || '—'}</td><td>{number(rows.length)}</td>
                        <td>{money(rows.reduce((sum, invoice) => sum + invoiceNet(invoice), 0))}</td>
                        <td>{money(rows.reduce((sum, invoice) => sum + invoicePaid(invoice), 0))}</td>
                        <td><b className={rows.some((invoice) => invoiceBalance(invoice) > 0) ? 'movement-negative' : 'movement-positive'}>{money(rows.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0))}</b></td>
                      </tr>;
                    })}</tbody>
                  </table></div> : <Empty>أضف أول مورد حتى يظهر هنا.</Empty>}
                </section>
                <aside className="ui-card pharmacy-supplier-detail">
                  <div className="pharmacy-inventory-panel-heading"><div><span>بطاقة المورد</span><h3>{selectedSupplier?.name || 'اختر مورداً'}</h3></div><Truck size={24} /></div>
                  {selectedSupplier ? <>
                    <div className="pharmacy-detail-meta"><span>الهاتف <b dir="ltr">{selectedSupplier.phone || 'غير مسجل'}</b></span><span>عدد الفواتير <b>{number(selectedSupplierPurchases.length)}</b></span><span>إجمالي المشتريات <b>{money(selectedSupplierPurchases.reduce((sum, invoice) => sum + invoiceNet(invoice), 0))}</b></span><span>الرصيد المستحق <b>{money(selectedSupplierPurchases.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0))}</b></span></div>
                    <h3>آخر فواتير الشراء</h3>
                    <div className="pharmacy-supplier-invoices">{selectedSupplierPurchases.slice(0, 4).map((invoice) => <button key={invoice.id} type="button" onClick={() => { setSelectedPurchaseInvoiceId(invoice.id); setPurchaseTab('invoices'); }}><b dir="ltr">{invoice.reference}</b><span>{date(invoice.day)}</span><strong>{money(invoiceBalance(invoice))}</strong></button>)}</div>
                    <div className="pharmacy-detail-actions"><button className="ui-button" disabled={!products.length} onClick={() => setModal('purchase')}><Plus size={17} /> فاتورة شراء جديدة</button><button className="ui-button secondary" onClick={() => setPurchaseTab('accounts')}><FileText size={17} /> كشف الحساب</button></div>
                  </> : <Empty>اختر مورداً لعرض تفاصيله.</Empty>}
                </aside>
              </div>
            </>
          )}

          {purchaseTab === 'returns' && can('pharmacy.manage') && (
            <PharmacyOperations data={data} view={view} base={base} refresh={refresh} can={can}
              onPending={onPending} purchasePane="returns" returnInvoiceId={returnInvoiceId} />
          )}

          {purchaseTab === 'accounts' && (
            <>
              <Stats items={[
                { label: 'إجمالي المستحق', value: money(purchases.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0)), warning: true },
                { label: 'إجمالي المشتريات', value: money(purchases.reduce((sum, invoice) => sum + invoice.total, 0)) },
                { label: 'إجمالي المرتجعات', value: money(purchases.reduce((sum, invoice) => sum + (invoice.returnedTotal || 0), 0)) },
                { label: 'إجمالي الدفعات', value: money(purchases.reduce((sum, invoice) => sum + invoicePaid(invoice), 0)) },
              ]} />
              <section className="ui-card pharmacy-purchase-toolbar"><SearchBox value={purchaseSearch} onChange={setPurchaseSearch} label="ابحث عن مورد بالاسم أو الهاتف" /></section>
              <div className="pharmacy-purchase-layout">
                <section className="ui-card pharmacy-purchase-list"><div className="special-table-wrap"><table className="ui-table pharmacy-purchase-table">
                  <thead><tr><th>المورد</th><th>المشتريات</th><th>المرتجعات</th><th>الدفعات</th><th>الرصيد الحالي</th><th>الحالة</th></tr></thead>
                  <tbody>{suppliers.filter((supplier) => (supplier.name + ' ' + supplier.phone).toLowerCase().includes(purchaseSearch.toLowerCase())).map((supplier) => {
                    const rows = purchases.filter((invoice) => invoice.contactId === supplier.id), balance = rows.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0);
                    return <tr key={supplier.id} className={selectedSupplier?.id === supplier.id ? 'selected' : ''} onClick={() => setSelectedSupplierId(supplier.id)}>
                      <td><b>{supplier.name}</b><small dir="ltr">{supplier.phone || '—'}</small></td>
                      <td>{money(rows.reduce((sum, invoice) => sum + invoice.total, 0))}</td><td>{money(rows.reduce((sum, invoice) => sum + (invoice.returnedTotal || 0), 0))}</td><td>{money(rows.reduce((sum, invoice) => sum + invoicePaid(invoice), 0))}</td><td><b className={balance > 0 ? 'movement-negative' : 'movement-positive'}>{money(balance)}</b></td><td><span className={'special-badge ' + (balance > 0 ? 'warn' : '')}>{balance > 0 ? 'عليه مستحق' : 'مسدد'}</span></td>
                    </tr>;
                  })}</tbody>
                </table></div></section>
                <aside className="ui-card pharmacy-supplier-detail">
                  <div className="pharmacy-inventory-panel-heading"><div><span>كشف حساب المورد</span><h3>{selectedSupplier?.name || 'اختر مورداً'}</h3></div><CircleDollarSign size={24} /></div>
                  {selectedSupplier ? <>
                    <div className="pharmacy-supplier-statement">{selectedSupplierPurchases.map((invoice) => <article key={invoice.id}><span>{date(invoice.day)}</span><b dir="ltr">{invoice.reference}</b><span>فاتورة شراء</span><strong>{money(invoiceNet(invoice))}</strong><small>دفعات {money(invoicePaid(invoice))} · متبقي {money(invoiceBalance(invoice))}</small></article>)}</div>
                    {selectedSupplierPurchases.some((invoice) => invoiceBalance(invoice) > 0) && <button className="ui-button" onClick={() => openReceipt(selectedSupplierPurchases.find((invoice) => invoiceBalance(invoice) > 0)!)}><Plus size={17} /> تسجيل دفعة</button>}
                  </> : <Empty>اختر مورداً لعرض كشف حسابه.</Empty>}
                </aside>
              </div>
            </>
          )}
        </div>
      )}
      {view === 'customers' && (
        <div className="pharmacy-customers-workspace">
          <div className="tabs pharmacy-customer-tabs" role="tablist" aria-label="العملاء والديون">
            <button type="button" role="tab" aria-selected={customerTab === 'customers'}
              onClick={() => { setCustomerTab('customers'); setCustomerSearch(''); }}>
              <UserPlus size={18} /> العملاء
            </button>
            <button type="button" role="tab" aria-selected={customerTab === 'debts'}
              onClick={() => { setCustomerTab('debts'); setCustomerSearch(''); }}>
              <CircleDollarSign size={18} /> الديون والتسديدات
            </button>
          </div>

          {customerTab === 'customers' && (
            <>
              <Stats items={[
                { label: 'إجمالي العملاء', value: customers.length },
                { label: 'عملاء لديهم ديون', value: customers.filter((customer) => sales.filter((invoice) => invoice.contactId === customer.id).reduce((sum, invoice) => sum + invoiceBalance(invoice), 0) > 0).length, warning: true },
                { label: 'إجمالي الديون', value: money(sales.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0)), warning: true },
                { label: 'إجمالي التسديدات', value: money(sales.reduce((sum, invoice) => sum + invoicePaid(invoice), 0)) },
              ]} />
              <section className="ui-card pharmacy-customer-toolbar">
                <SearchBox value={customerSearch} onChange={setCustomerSearch} label="ابحث باسم العميل أو رقم الهاتف" />
                <label>حالة الرصيد
                  <select value={customerBalance} onChange={(event) => setCustomerBalance(event.target.value as typeof customerBalance)}>
                    <option value="all">كل الحالات</option><option value="due">عليه دين</option><option value="settled">مسدد</option>
                  </select>
                </label>
                {can('pharmacy.sell') && <button className="ui-button" onClick={() => setModal('customer')}><Plus size={18} /> إضافة عميل</button>}
              </section>
              <div className="pharmacy-customer-layout">
                <section className="ui-card pharmacy-customer-list">
                  {filteredCustomers.length ? <div className="special-table-wrap"><table className="ui-table pharmacy-customer-table">
                    <thead><tr><th>العميل</th><th>الهاتف</th><th>عدد الفواتير</th><th>إجمالي المشتريات</th><th>المدفوع</th><th>المتبقي</th><th>آخر تعامل</th><th>الحالة</th></tr></thead>
                    <tbody>{filteredCustomers.map((customer) => {
                      const rows = sales.filter((invoice) => invoice.contactId === customer.id),
                        balance = rows.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0),
                        last = [...rows].sort((a, b) => b.day.localeCompare(a.day))[0];
                      return <tr key={customer.id} className={selectedCustomer?.id === customer.id ? 'selected' : ''}
                        tabIndex={0} onClick={() => setSelectedCustomerId(customer.id)}
                        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setSelectedCustomerId(customer.id); }}>
                        <td><b>{customer.name}</b></td><td dir="ltr">{customer.phone || '—'}</td><td>{number(rows.length)}</td>
                        <td>{money(rows.reduce((sum, invoice) => sum + invoiceNet(invoice), 0))}</td>
                        <td>{money(rows.reduce((sum, invoice) => sum + invoicePaid(invoice), 0))}</td>
                        <td><b className={balance > 0 ? 'movement-negative' : 'movement-positive'}>{money(balance)}</b></td>
                        <td>{last ? date(last.day) : 'لا يوجد'}</td><td><span className={'special-badge ' + (balance > 0 ? 'warn' : '')}>{balance > 0 ? 'عليه دين' : 'مسدد'}</span></td>
                      </tr>;
                    })}</tbody>
                  </table></div> : <Empty>لا يوجد عملاء يطابقون البحث أو التصفية.</Empty>}
                </section>
                <aside className="ui-card pharmacy-customer-detail">
                  <div className="pharmacy-inventory-panel-heading"><div><span>بطاقة العميل</span><h3>{selectedCustomer?.name || 'اختر عميلاً'}</h3></div><UserPlus size={24} /></div>
                  {selectedCustomer ? <>
                    <div className="pharmacy-detail-meta">
                      <span>الهاتف <b dir="ltr">{selectedCustomer.phone || 'غير مسجل'}</b></span><span>عدد الفواتير <b>{number(selectedCustomerSales.length)}</b></span>
                      <span>إجمالي المشتريات <b>{money(selectedCustomerSales.reduce((sum, invoice) => sum + invoiceNet(invoice), 0))}</b></span>
                      <span>إجمالي المدفوع <b>{money(selectedCustomerSales.reduce((sum, invoice) => sum + invoicePaid(invoice), 0))}</b></span>
                      <span className="full">الرصيد المتبقي <b className="movement-negative">{money(selectedCustomerSales.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0))}</b></span>
                    </div>
                    <h3>آخر فواتير العميل</h3>
                    <div className="pharmacy-customer-invoices">{selectedCustomerSales.slice(0, 4).map((invoice) => <button key={invoice.id} type="button" onClick={() => setPreviewInvoice(invoice)}><b dir="ltr">{invoice.reference}</b><span>{date(invoice.day)}</span><strong>{money(invoiceBalance(invoice))}</strong></button>)}</div>
                    <div className="pharmacy-detail-actions">
                      <button className="ui-button" onClick={() => { setSelectedContact(selectedCustomer.id); go('sales'); }}><ShoppingCart size={17} /> فتح فاتورة بيع</button>
                      {selectedCustomerSales.some((invoice) => invoiceBalance(invoice) > 0) && <button className="ui-button secondary" onClick={() => openReceipt(selectedCustomerSales.find((invoice) => invoiceBalance(invoice) > 0)!)}><CircleDollarSign size={17} /> تسجيل دفعة</button>}
                      <button className="ui-button secondary" onClick={() => setCustomerTab('debts')}><FileText size={17} /> كشف الحساب</button>
                    </div>
                  </> : <Empty>اختر عميلاً لعرض تفاصيل حسابه.</Empty>}
                </aside>
              </div>
            </>
          )}

          {customerTab === 'debts' && (
            <>
              <Stats items={[
                { label: 'إجمالي الديون', value: money(sales.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0)), warning: true },
                { label: 'إجمالي التسديدات', value: money(sales.reduce((sum, invoice) => sum + invoicePaid(invoice), 0)) },
                { label: 'تسديدات اليوم', value: money(sales.flatMap((invoice) => invoice.receipts).filter((payment) => payment.day === today).reduce((sum, payment) => sum + payment.amount, 0)) },
                { label: 'فواتير غير مسددة', value: sales.filter((invoice) => invoiceBalance(invoice) > 0).length, warning: true },
              ]} />
              <section className="ui-card pharmacy-customer-toolbar">
                <SearchBox value={customerSearch} onChange={setCustomerSearch} label="ابحث باسم العميل أو رقم الفاتورة" />
                <label>حالة الدين
                  <select value={debtStatus} onChange={(event) => setDebtStatus(event.target.value as typeof debtStatus)}>
                    <option value="all">كل الديون</option><option value="partial">مدفوع جزئياً</option><option value="unpaid">غير مسدد</option>
                  </select>
                </label>
                <ExportButton rows={debtInvoices} />
              </section>
              <div className="pharmacy-customer-layout">
                <section className="ui-card pharmacy-customer-list">
                  {debtInvoices.length ? <div className="special-table-wrap"><table className="ui-table pharmacy-customer-table">
                    <thead><tr><th>رقم الفاتورة</th><th>العميل</th><th>التاريخ</th><th>إجمالي الفاتورة</th><th>المدفوع</th><th>المتبقي</th><th>آخر دفعة</th><th>الحالة</th></tr></thead>
                    <tbody>{debtInvoices.map((invoice) => {
                      const payments = [...invoice.receipts].sort((a, b) => b.day.localeCompare(a.day)), paid = invoicePaid(invoice);
                      return <tr key={invoice.id} className={selectedDebtInvoice?.id === invoice.id ? 'selected' : ''}
                        tabIndex={0} onClick={() => { setSelectedDebtInvoiceId(invoice.id); setSelectedCustomerId(invoice.contactId); }}>
                        <td><b dir="ltr">{invoice.reference}</b></td><td>{contactName(invoice.contactId)}</td><td>{date(invoice.day)}</td>
                        <td>{money(invoiceNet(invoice))}</td><td>{money(paid)}</td><td><b className="movement-negative">{money(invoiceBalance(invoice))}</b></td>
                        <td>{payments[0] ? date(payments[0].day) : 'لا توجد دفعة'}</td><td><span className={'special-badge ' + (paid > 0 ? 'warn' : 'danger')}>{paid > 0 ? 'جزئي' : 'غير مسدد'}</span></td>
                      </tr>;
                    })}</tbody>
                  </table></div> : <Empty>لا توجد ديون تطابق البحث أو التصفية.</Empty>}
                </section>
                <aside className="ui-card pharmacy-debt-statement">
                  <div className="pharmacy-inventory-panel-heading"><div><span>كشف حساب العميل</span><h3>{debtCustomer?.name || 'اختر فاتورة'}</h3></div><CircleDollarSign size={24} /></div>
                  {debtCustomer && selectedDebtInvoice ? <>
                    <div className="pharmacy-debt-balance"><span>الرصيد المتبقي</span><strong>{money(debtCustomerSales.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0))}</strong></div>
                    <div className="pharmacy-customer-statement">{debtCustomerSales.map((invoice) => <article key={invoice.id}><span>{date(invoice.day)}</span><b dir="ltr">{invoice.reference}</b><strong>{money(invoiceNet(invoice))}</strong><small>مدفوع {money(invoicePaid(invoice))} · متبقي {money(invoiceBalance(invoice))}</small></article>)}</div>
                    <div className="pharmacy-detail-actions"><button className="ui-button" onClick={() => openReceipt(selectedDebtInvoice)}><Plus size={17} /> تسجيل دفعة</button><button className="ui-button secondary" onClick={() => setPreviewInvoice(selectedDebtInvoice)}><Printer size={17} /> عرض الفاتورة</button></div>
                  </> : <Empty>اختر فاتورة لعرض كشف الحساب.</Empty>}
                  <p className="special-help">يعرض الكشف الفواتير والدفعات المحفوظة فعلياً، بدون إنشاء تواريخ استحقاق غير مسجلة.</p>
                </aside>
              </div>
            </>
          )}
        </div>
      )}
      {view === 'reports' && (
        <div className="pharmacy-reports-workspace">
          {!can('finance.manage') ? (
            <Empty>الحسابات والتقارير متاحة للحسابات المخوّلة فقط.</Empty>
          ) : (
            <>
              <header className="pharmacy-report-heading">
                <div>
                  <span>التحليلات المالية والتشغيلية</span>
                  <h2>التقارير</h2>
                </div>
                <div className="actions">
                  <button className="ui-button secondary" type="button" onClick={() => window.print()}>
                    <Printer size={18} /> طباعة
                  </button>
                  {reportTab === 'inventory' ? (
                    <button className="ui-button secondary" type="button" disabled title="تصدير المخزون غير متاح في الواجهة الحالية">
                      <Download size={18} /> تصدير CSV
                    </button>
                  ) : (
                    <ExportButton
                      rows={
                        reportTab === 'purchases'
                          ? reportPurchases
                          : reportTab === 'debts'
                            ? reportDebtInvoices
                            : reportSales
                      }
                    />
                  )}
                </div>
              </header>

              <form
                className="ui-card pharmacy-report-filter"
                onSubmit={(event) => {
                  event.preventDefault();
                  setReportFilter({
                    from: reportDraftFrom,
                    to: reportDraftTo,
                    method: reportDraftMethod,
                  });
                }}
              >
                <label>
                  من
                  <input type="date" required value={reportDraftFrom} onChange={(event) => setReportDraftFrom(event.target.value)} />
                </label>
                <label>
                  إلى
                  <input type="date" required value={reportDraftTo} onChange={(event) => setReportDraftTo(event.target.value)} />
                </label>
                <label>
                  الفرع
                  <select value={data.branch.id} disabled aria-label="الفرع الحالي">
                    <option value={data.branch.id}>{data.branch.name}</option>
                  </select>
                </label>
                <label>
                  طريقة التحصيل
                  <select value={reportDraftMethod} onChange={(event) => setReportDraftMethod(event.target.value)}>
                    <option value="all">كل الطرق</option>
                    <option value="cash">نقداً</option>
                    <option value="card">بطاقة</option>
                    <option value="transfer">تحويل</option>
                    <option value="unrecorded">غير مسجلة</option>
                  </select>
                </label>
                <button className="ui-button" disabled={reportDraftFrom > reportDraftTo}>
                  تطبيق
                </button>
              </form>

              <div className="pharmacy-report-tabs" role="tablist" aria-label="أنواع التقارير">
                <button type="button" role="tab" aria-selected={reportTab === 'sales'} onClick={() => setReportTab('sales')}>
                  <ReceiptText size={18} /> المبيعات
                </button>
                <button type="button" role="tab" aria-selected={reportTab === 'profits'} onClick={() => setReportTab('profits')}>
                  <TrendingUp size={18} /> الأرباح
                </button>
                <button type="button" role="tab" aria-selected={reportTab === 'inventory'} onClick={() => setReportTab('inventory')}>
                  <Boxes size={18} /> المخزون
                </button>
                <button type="button" role="tab" aria-selected={reportTab === 'purchases'} onClick={() => setReportTab('purchases')}>
                  <ShoppingCart size={18} /> المشتريات
                </button>
                <button type="button" role="tab" aria-selected={reportTab === 'debts'} onClick={() => setReportTab('debts')}>
                  <WalletCards size={18} /> الديون
                </button>
              </div>

              {reportTab === 'sales' && (
                <div className="pharmacy-report-pane">
                  <div className="pharmacy-report-stats">
                    <Stats items={[
                      { label: 'إجمالي المبيعات', value: money(reportSalesTotal) },
                      { label: 'المرتجعات', value: money(reportReturnsTotal), warning: reportReturnsTotal > 0 },
                      { label: 'صافي المبيعات', value: money(reportNetSales) },
                      { label: 'عدد الفواتير', value: reportSales.length },
                    ]} />
                  </div>
                  {reportSales.length ? (
                    <>
                      <div className="pharmacy-report-visuals">
                        <section className="ui-card pharmacy-sales-chart">
                          <div className="pharmacy-report-card-title"><h3><BarChart3 size={20} /> المبيعات حسب اليوم</h3><span>{date(reportFilter.from)} — {date(reportFilter.to)}</span></div>
                          <div className="pharmacy-report-bars" aria-label="مخطط المبيعات اليومية">
                            {reportDailyRows.slice(0, 14).reverse().map((row) => (
                              <article key={row.day} title={date(row.day) + ' · ' + money(row.net)}>
                                <b style={{ height: Math.max(8, (row.net / reportMaxDay) * 100) + '%' }} />
                                <span>{date(row.day)}</span>
                              </article>
                            ))}
                          </div>
                        </section>
                        <section className="ui-card pharmacy-collection-card">
                          <div className="pharmacy-report-card-title"><h3><CreditCard size={20} /> التحصيل</h3></div>
                          <div
                            className="pharmacy-collection-donut"
                            style={{ background: `conic-gradient(var(--green) 0 ${reportNetSales ? Math.min(100, Math.max(0, (reportPaid / reportNetSales) * 100)) : 0}%, color-mix(in srgb, var(--danger) 72%, white) 0 100%)` }}
                          >
                            <span><small>المبيعات</small><strong>{money(reportNetSales)}</strong></span>
                          </div>
                          <div className="pharmacy-collection-legend">
                            <span><i className="paid" /> المحصل <b>{money(reportPaid)}</b></span>
                            <span><i className="due" /> المتبقي <b>{money(reportDebt)}</b></span>
                          </div>
                        </section>
                      </div>
                      <div className="pharmacy-report-bottom-grid">
                        <section className="ui-card pharmacy-report-table-card">
                          <div className="pharmacy-report-card-title"><h3><CalendarClock size={20} /> ملخص المبيعات اليومي</h3></div>
                          <div className="special-table-wrap"><table className="ui-table"><thead><tr><th>التاريخ</th><th>عدد الفواتير</th><th>الإجمالي</th><th>المرتجعات</th><th>الصافي</th></tr></thead>
                            <tbody>{reportDailyRows.map((row) => <tr key={row.day}><td>{date(row.day)}</td><td>{number(row.count)}</td><td>{money(row.gross)}</td><td>{money(row.returned)}</td><td><b>{money(row.net)}</b></td></tr>)}</tbody>
                          </table></div>
                        </section>
                        <section className="ui-card pharmacy-top-products">
                          <div className="pharmacy-report-card-title"><h3><Package size={20} /> الأصناف الأكثر مبيعاً</h3></div>
                          {reportTopProducts.map((product, index) => <article key={product.name}><span>{number(index + 1)}</span><div><b>{product.name}</b><small>{number(product.quantity)} وحدة</small></div><strong>{money(product.revenue)}</strong></article>)}
                        </section>
                      </div>
                    </>
                  ) : <Empty>لا توجد مبيعات ضمن الفترة المحددة.</Empty>}
                </div>
              )}

              {reportTab === 'profits' && (
                <div className="pharmacy-report-pane">
                  <section className="ui-card pharmacy-report-intro">
                    <TrendingUp size={26} />
                    <div><h3>الأرباح والتدفق النقدي</h3><p>يعرض الحساب الفعلي لصافي المبيعات والكلفة والمصروفات والتدفق ضمن الفترة المحددة، اعتماداً على السجلات الموثقة فقط.</p></div>
                  </section>
                </div>
              )}

              {reportTab === 'inventory' && (
                <div className="pharmacy-report-pane">
                  <div className="pharmacy-report-stats"><Stats items={[
                    { label: 'قيمة المخزون الحالية', value: money(reportStockValue) },
                    { label: 'إجمالي الأصناف', value: products.length },
                    { label: 'مخزون منخفض', value: reportLowStock, warning: reportLowStock > 0 },
                    { label: 'منتهي أو قريب الانتهاء', value: reportExpired + reportExpiring, warning: reportExpired + reportExpiring > 0 },
                  ]} /></div>
                  <section className="ui-card pharmacy-report-table-card">
                    <div className="pharmacy-report-card-title"><h3><Boxes size={20} /> حالة المخزون الحالية</h3><span>هذا التقرير لقطة حالية ولا يتغير بفترة الفواتير</span></div>
                    {products.length ? <div className="special-table-wrap"><table className="ui-table"><thead><tr><th>الصنف</th><th>المتاح</th><th>حد التنبيه</th><th>قيمة الكلفة</th><th>الحالة</th></tr></thead><tbody>
                      {products.map((product) => {
                        const available = stock(product), value = product.batches.reduce((sum, batch) => sum + batch.quantity * (batch.unitCost || 0), 0), expired = product.batches.some((batch) => batch.quantity > 0 && batch.expiresOn < today), expiring = product.batches.some((batch) => batch.quantity > 0 && batch.expiresOn >= today && batch.expiresOn <= near);
                        return <tr key={product.id}><td><b>{product.name}</b><small>{product.scientificName} · {product.strength}</small></td><td>{number(available)} {product.unit}</td><td>{number(product.lowThreshold)}</td><td>{money(value)}</td><td><span className={'special-badge ' + (expired ? 'danger' : available <= product.lowThreshold || expiring ? 'warn' : 'success')}>{expired ? 'منتهي' : available <= product.lowThreshold ? 'منخفض' : expiring ? 'صلاحية قريبة' : 'جيد'}</span></td></tr>;
                      })}
                    </tbody></table></div> : <Empty>لا توجد أصناف مخزنية بعد.</Empty>}
                  </section>
                </div>
              )}

              {reportTab === 'purchases' && (
                <div className="pharmacy-report-pane">
                  <div className="pharmacy-report-stats"><Stats items={[
                    { label: 'إجمالي المشتريات', value: money(reportPurchaseTotal) },
                    { label: 'المدفوع للموردين', value: money(reportPurchases.reduce((sum, invoice) => sum + invoicePaid(invoice), 0)) },
                    { label: 'المستحق للموردين', value: money(reportSupplierDue), warning: reportSupplierDue > 0 },
                    { label: 'عدد الفواتير', value: reportPurchases.length },
                  ]} /></div>
                  <section className="ui-card pharmacy-report-table-card">
                    <div className="pharmacy-report-card-title"><h3><Truck size={20} /> ملخص المشتريات حسب اليوم</h3><span>{date(reportFilter.from)} — {date(reportFilter.to)}</span></div>
                    {reportPurchaseDailyRows.length ? <div className="special-table-wrap"><table className="ui-table"><thead><tr><th>التاريخ</th><th>عدد الفواتير</th><th>الإجمالي</th><th>المدفوع</th><th>المستحق</th></tr></thead><tbody>{reportPurchaseDailyRows.map((row) => <tr key={row.day}><td>{date(row.day)}</td><td>{number(row.count)}</td><td>{money(row.total)}</td><td>{money(row.paid)}</td><td><b className={row.due > 0 ? 'movement-negative' : ''}>{money(row.due)}</b></td></tr>)}</tbody></table></div> : <Empty>لا توجد مشتريات ضمن الفترة المحددة.</Empty>}
                  </section>
                </div>
              )}

              {reportTab === 'debts' && (
                <div className="pharmacy-report-pane">
                  <div className="pharmacy-report-stats"><Stats items={[
                    { label: 'إجمالي الديون', value: money(reportDebt) },
                    { label: 'فواتير عليها رصيد', value: reportDebtInvoices.length },
                    { label: 'عملاء مدينون', value: new Set(reportDebtInvoices.map((invoice) => invoice.contactId).filter(Boolean)).size },
                    { label: 'المحصل من فواتير الفترة', value: money(reportPaid) },
                  ]} /></div>
                  <section className="ui-card pharmacy-report-table-card">
                    <div className="pharmacy-report-card-title"><h3><HandCoins size={20} /> ديون العملاء</h3><span>حسب تاريخ الفاتورة ضمن الفترة المحددة</span></div>
                    {reportDebtInvoices.length ? <div className="special-table-wrap"><table className="ui-table"><thead><tr><th>الفاتورة</th><th>العميل</th><th>التاريخ</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th></tr></thead><tbody>{reportDebtInvoices.map((invoice) => <tr key={invoice.id}><td dir="ltr"><b>{invoice.reference}</b></td><td>{contactName(invoice.contactId)}</td><td>{date(invoice.day)}</td><td>{money(invoiceNet(invoice))}</td><td>{money(invoicePaid(invoice))}</td><td><b className="movement-negative">{money(invoiceBalance(invoice))}</b></td></tr>)}</tbody></table></div> : <Empty>لا توجد ديون ضمن الفترة المحددة.</Empty>}
                  </section>
                </div>
              )}
            </>
          )}
        </div>
      )}
      {((view === 'reports' && (reportTab === 'sales' || reportTab === 'profits')) ||
        (view === 'sales' && (saleTab === 'returns' || (saleTab === 'pos' && showShifts)))) && (
        <PharmacyOperations
          data={data}
          view={view}
          base={base}
          refresh={refresh}
          can={can}
          onPending={onPending}
          salePane={saleTab === 'returns' ? 'returns' : 'shifts'}
          returnInvoiceId={returnInvoiceId}
          reportPane={reportTab}
          reportFilter={reportFilter}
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


