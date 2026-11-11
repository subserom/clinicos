'use client';
import { useState } from 'react';
import { Plus, Minus, Trash2, ShoppingCart, AlertTriangle, Package, Truck } from 'lucide-react';
import type {
  SpecialistData,
  SpecialistProduct,
  SpecialistInvoice,
} from '../../../../../packages/contracts/src/specialist';
import { baghdadDay, addDays } from '../../../../../packages/config/src/clinic-time';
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
export default function Pharmacy({ data, view, base, refresh, can, go }: Props) {
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState('all'),
    [tab, setTab] = useState('invoices'),
    [modal, setModal] = useState(''),
    [receipt, setReceipt] = useState<SpecialistInvoice | null>(null),
    [selectedContact, setSelectedContact] = useState(''),
    [cart, setCart] = useState<{ id: string; quantity: number }[]>([]);
  const contacts = data.contacts,
    products = data.products,
    customers = contacts.filter((c) => c.kind === 'customer'),
    suppliers = contacts.filter((c) => c.kind === 'supplier');
  const purchases = data.invoices.filter((i) => i.kind === 'purchase'),
    sales = data.invoices.filter((i) => i.kind === 'sale');
  const today = baghdadDay(),
    near = addDays(today, 90),
    total = cart.reduce(
      (v, l) => v + (products.find((p) => p.id === l.id)?.price || 0) * l.quantity,
      0,
    );
  const filtered = products.filter(
    (p) =>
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
            l.id === p.id ? { ...l, quantity: Math.min(stock(p), l.quantity + 1) } : l,
          )
        : [...old, { id: p.id, quantity: 1 }],
    );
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
                value: money(sales.filter((i) => i.day === today).reduce((v, i) => v + i.total, 0)),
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
                      .reduce((v, i) => v + i.total, 0),
                    max = Math.max(
                      1,
                      ...sales.map((i) =>
                        sales.filter((s) => s.day === i.day).reduce((v, s) => v + s.total, 0),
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
        <>
          {!can('pharmacy.sell') ? (
            <Empty>ما عندك صلاحية البيع. تواصل مع مسؤول الحساب.</Empty>
          ) : (
            <div className="special-pos">
              <section className="ui-card">
                <SearchBox
                  value={search}
                  onChange={setSearch}
                  label="امسح الباركود أو ابحث عن دواء"
                />
                <p className="special-help">
                  الكمية بوحدة الصنف المحددة؛ تُصرف التشغيلات الصالحة الأقرب انتهاءً أولاً.
                </p>
                {filtered.length ? (
                  <div className="special-table-wrap">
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
                    لا يوجد أصناف مطابقة. أضف الأصناف ووارد المخزون من قسم المشتريات أولاً.
                  </Empty>
                )}
              </section>
              <aside className="ui-card special-cart">
                <h2>الفاتورة الحالية</h2>
                <label>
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
                {cart.length ? (
                  cart.map((l) => {
                    const p = products.find((p) => p.id === l.id)!;
                    return (
                      <div className="special-cart-line" key={l.id}>
                        <div>
                          <b>{p.name}</b>
                          <small>
                            {p.unit} · {money(p.price)}
                          </small>
                        </div>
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
                            disabled={l.quantity >= stock(p)}
                            onClick={() => add(p)}
                          >
                            <Plus size={16} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={'حذف ' + p.name}
                            onClick={() => setCart((old) => old.filter((x) => x.id !== l.id))}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <Empty>ابحث عن دواء وأضفه للفاتورة.</Empty>
                )}
                <div className="special-total">
                  <span>الإجمالي</span>
                  <strong>{money(total)}</strong>
                </div>
                <button
                  className="ui-button"
                  disabled={!cart.length}
                  onClick={() => setModal('sale')}
                >
                  إتمام البيع
                </button>
                <p className="special-help">
                  البيع الآجل يتطلب اختيار عميل. المنتهي غير متاح للبيع.
                </p>
              </aside>
            </div>
          )}
        </>
      )}
      {view === 'inventory' && (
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
                value={search}
                onChange={setSearch}
                label="ابحث عن صنف بالاسم أو الباركود"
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
                    {filtered.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <b>{p.name}</b>
                          <small>
                            {p.scientificName} {p.strength}
                          </small>
                          <small dir="ltr">{p.barcode}</small>
                        </td>
                        <td>
                          <span
                            className={
                              'special-badge ' + (stock(p) <= p.lowThreshold ? 'warn' : '')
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
                                  className={b.expiresOn < today ? 'special-expired' : ''}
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
            <p className="special-help">
              لكل صنف وحدة بيع ثابتة. سجّل الوارد بوحدة الصنف نفسها؛ تحويل العلب والشرائط والحبات لم
              يُفعّل بعد.
            </p>
          </section>
        </>
      )}
      {view === 'purchases' && (
        <>
          <div className="special-toolbar">
            <div className="tabs">
              <button aria-selected={tab === 'invoices'} onClick={() => setTab('invoices')}>
                فواتير الشراء
              </button>
              <button aria-selected={tab === 'suppliers'} onClick={() => setTab('suppliers')}>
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
                value: money(purchases.reduce((v, i) => v + i.total, 0)),
              },
              {
                label: 'مستحقات الموردين',
                value: money(
                  purchases.reduce(
                    (v, i) => v + i.total - i.receipts.reduce((s, r) => s + r.amount, 0),
                    0,
                  ),
                ),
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
                        .reduce(
                          (v, i) => v + i.total - i.receipts.reduce((s, r) => s + r.amount, 0),
                          0,
                        ),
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
                value: money(
                  sales.reduce(
                    (v, i) => v + i.total - i.receipts.reduce((s, r) => s + r.amount, 0),
                    0,
                  ),
                ),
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
                        .reduce(
                          (v, i) => v + i.total - i.receipts.reduce((s, r) => s + r.amount, 0),
                          0,
                        ),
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
                    value: money(sales.reduce((v, i) => v + i.total, 0)),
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
                    value: money(
                      sales.reduce(
                        (v, i) => v + i.total - i.receipts.reduce((s, r) => s + r.amount, 0),
                        0,
                      ),
                    ),
                  },
                  {
                    label: 'مستحقات الموردين',
                    value: money(
                      purchases.reduce(
                        (v, i) => v + i.total - i.receipts.reduce((s, r) => s + r.amount, 0),
                        0,
                      ),
                    ),
                  },
                ]}
              />
              <section className="ui-card">
                <h2>سجل الفواتير والدفعات</h2>
                {documentList(data.invoices)}
              </section>
              <p className="special-notice">
                هذا كشف للمبيعات والتحصيل والمشتريات. تقرير صافي الربح والمصروفات وإغلاق الوردية
                يُضاف في مرحلة لاحقة.
              </p>
            </>
          )}
        </>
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
          products={products}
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
          ]}
          onClose={close}
          onSave={async (d, requestKey) => {
            await api(base + '/sales', {
              contactId: selectedContact || null,
              requestKey,
              paid: Number(d.paid),
              lines: cart.map((l) => ({ productId: l.id, quantity: l.quantity })),
            });
            setCart([]);
            await done();
            go('overview');
          }}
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
  const [lines, setLines] = useState([0]);
  return (
    <EntryDialog
      title="فاتورة شراء جديدة"
      notice="الكميات بوحدة البيع المحددة للصنف؛ كل سطر يمثّل تشغيلة بتاريخ صلاحية واضح."
      fields={[
        {
          name: 'contactId',
          label: 'المورد',
          value: suppliers[0]?.id,
          options: suppliers.map((c) => ({ value: c.id, label: c.name })),
        },
        { name: 'day', label: 'تاريخ الشراء', type: 'date', value: baghdadDay() },
        { name: 'paid', label: 'المدفوع (د.ع)', type: 'number', value: 0 },
      ]}
      onClose={onClose}
      onSave={async (d, requestKey) => {
        await api(base + '/purchases', {
          contactId: d.contactId,
          day: d.day,
          paid: Number(d.paid),
          requestKey,
          lines: lines.map((i) => ({
            productId: d['product' + i],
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
              <select name={'product' + i} required>
                {products.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name} — {p.unit}
                  </option>
                ))}
              </select>
            </label>
            <label>
              رقم التشغيلة
              <input name={'batch' + i} minLength={2} maxLength={160} required />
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
