'use client';
import { useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, FileText, RefreshCcw, Search } from 'lucide-react';
import type { OpsProps } from './context';
import { Empty, number, date } from '../shared';

const movementDateTime = (value: string) =>
  new Intl.DateTimeFormat('ar-IQ', {
    timeZone: 'Asia/Baghdad',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));

export default function StockCount({ a }: { a: OpsProps }) {
  const batches = a.data.products.flatMap((product) =>
      product.batches.map((batch) => ({ ...batch, product })),
    ),
    [id, setId] = useState(''),
    [expected, setExpected] = useState(0),
    [counted, setCounted] = useState(0),
    [reason, setReason] = useState(''),
    batch = batches.find((item) => item.id === id),
    difference = counted - expected,
    recentAdjustments = a.ops.movements.filter((movement) => movement.quantity !== 0).slice(0, 8);

  return (
    <div className="pharmacy-stocktake-workspace">
      <div className="pharmacy-stocktake-header">
        <div>
          <span>جلسة جرد آمنة</span>
          <h2>جرد وتسوية المخزون</h2>
          <p>اختر تشغيلة، أدخل الكمية الفعلية وسبب الفرق، ثم اعتمد التسوية.</p>
        </div>
        <button type="button" className="ui-button secondary" onClick={() => void a.reload()}>
          <RefreshCcw size={18} /> تحديث بيانات المخزون
        </button>
      </div>

      <div className="special-stats pharmacy-stocktake-stats">
        <section className="ui-card"><span>إجمالي التشغيلات</span><strong>{number(batches.length)}</strong></section>
        <section className="ui-card"><span>التشغيلة المحددة</span><strong>{batch ? batch.batch : '—'}</strong></section>
        <section className={'ui-card ' + (difference ? 'special-warning' : '')}><span>الفرق الحالي</span><strong>{number(difference)}</strong></section>
        <section className="ui-card"><span>الحالة</span><strong>{batch ? 'جاهز للمراجعة' : 'بانتظار الاختيار'}</strong></section>
      </div>

      <div className="pharmacy-stocktake-layout">
        <section className="ui-card pharmacy-stocktake-form-card">
          <div className="pharmacy-inventory-panel-heading">
            <div><span>إدخال الجرد</span><h3>مطابقة الرصيد الفعلي</h3></div>
            <FileText size={24} />
          </div>
          <p className="special-help">
            إذا تغيّر الرصيد بعد بدء الجرد يرفض الخادم التسوية حتى تراجع أحدث كمية، لذلك لا يمكن اعتماد رصيد قديم بالخطأ.
          </p>
          <form
            className="ui-form pharmacy-stocktake-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (await a.run('counts', { reason, lines: [{ batchId: id, expected, counted }] })) {
                setId('');
                setExpected(0);
                setCounted(0);
                setReason('');
              }
            }}
          >
            <label className="full">
              التشغيلة المراد جردها
              <select
                aria-label="تشغيلة الجرد"
                value={id}
                required
                onChange={(event) => {
                  const selected = batches.find((item) => item.id === event.target.value);
                  setId(event.target.value);
                  setExpected(selected?.quantity || 0);
                  setCounted(selected?.quantity || 0);
                }}
              >
                <option value="">اختر التشغيلة</option>
                {batches.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.product.name} — {item.batch} — {item.quantity} {item.product.unit}
                  </option>
                ))}
              </select>
            </label>
            <label>
              رصيد النظام
              <input value={expected} readOnly aria-label="رصيد النظام" />
            </label>
            <label>
              الكمية الفعلية
              <input
                aria-label="الكمية الفعلية بالجرد"
                type="number"
                min={0}
                max={1000000000}
                value={counted}
                required
                onChange={(event) => setCounted(Number(event.target.value))}
              />
            </label>
            <label className="full">
              سبب الفرق أو ملاحظة الجرد
              <input
                dir="auto"
                aria-label="سبب تسوية المخزون"
                value={reason}
                required
                minLength={3}
                maxLength={500}
                placeholder="مثال: تلف، فقدان، خطأ إدخال أو مطابقة دورية"
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            {batch && (
              <div className="pharmacy-count-summary full">
                <span>الصنف <b>{batch.product.name}</b></span>
                <span>التشغيلة <b dir="ltr">{batch.batch}</b></span>
                <span>الرصيد الحالي <b>{number(batch.quantity)} {batch.product.unit}</b></span>
                <span className={difference ? 'difference' : ''}>الفرق <b>{difference > 0 ? '+' : ''}{number(difference)}</b></span>
              </div>
            )}
            <button
              type="button"
              className="ui-button secondary"
              disabled={!batch}
              onClick={() => {
                setExpected(batch?.quantity || 0);
                setCounted(batch?.quantity || 0);
              }}
            >
              اعتماد أحدث رصيد للمراجعة
            </button>
            <button className="ui-button" disabled={!batch || reason.trim().length < 3}>
              إكمال واعتماد الجرد
            </button>
          </form>
        </section>

        <aside className="ui-card pharmacy-stocktake-history">
          <div className="pharmacy-inventory-panel-heading">
            <div><span>السجل الموثق</span><h3>آخر تسويات المخزون</h3></div>
          </div>
          {recentAdjustments.length ? (
            <div className="pharmacy-movement-mini-list">
              {recentAdjustments.map((movement) => {
                const item = batches.find((entry) => entry.id === movement.batchId);
                return (
                  <article key={movement.id}>
                    <div>
                      <b>{item?.product.name || 'صنف محفوظ'}</b>
                      <span>{item?.batch || movement.batchId}</span>
                    </div>
                    <strong className={movement.quantity >= 0 ? 'in' : 'out'}>
                      {movement.quantity > 0 ? '+' : ''}{number(movement.quantity)}
                    </strong>
                    <small>{date(movement.createdAt)} · {movement.reason}</small>
                  </article>
                );
              })}
            </div>
          ) : <Empty>لا توجد تسويات موثقة بعد.</Empty>}
        </aside>
      </div>
    </div>
  );
}

export function InventoryMovements({ a }: { a: OpsProps }) {
  const [search, setSearch] = useState(''),
    [kind, setKind] = useState<'all' | 'in' | 'out'>('all'),
    [selectedId, setSelectedId] = useState<string | null>(null),
    batches = a.data.products.flatMap((product) =>
      product.batches.map((batch) => ({ ...batch, product })),
    ),
    filtered = a.ops.movements.filter((movement) => {
      const batch = batches.find((entry) => entry.id === movement.batchId),
        query = search.trim().toLowerCase(),
        matchesSearch = !query ||
          ((batch?.product.name || '') + ' ' + (batch?.product.barcode || '') + ' ' + (batch?.batch || '') + ' ' + movement.reason)
            .toLowerCase().includes(query),
        matchesKind = kind === 'all' || (kind === 'in' ? movement.quantity > 0 : movement.quantity < 0);
      return matchesSearch && matchesKind;
    }),
    selected = filtered.find((movement) => movement.id === selectedId) || filtered[0] || null,
    selectedBatch = selected ? batches.find((entry) => entry.id === selected.batchId) : null,
    incoming = a.ops.movements.filter((movement) => movement.quantity > 0).reduce((sum, movement) => sum + movement.quantity, 0),
    outgoing = Math.abs(a.ops.movements.filter((movement) => movement.quantity < 0).reduce((sum, movement) => sum + movement.quantity, 0));

  return (
    <div className="pharmacy-movements-workspace">
      <div className="special-stats pharmacy-movement-stats">
        <section className="ui-card"><span>إجمالي الحركات</span><strong>{number(a.ops.movements.length)}</strong></section>
        <section className="ui-card movement-in"><span>وارد موثق</span><strong><ArrowDownToLine size={20} /> {number(incoming)}</strong></section>
        <section className="ui-card movement-out"><span>صادر موثق</span><strong><ArrowUpFromLine size={20} /> {number(outgoing)}</strong></section>
        <section className="ui-card"><span>النتيجة الصافية</span><strong>{number(incoming - outgoing)}</strong></section>
      </div>

      <section className="ui-card pharmacy-movement-filters">
        <label className="special-search">
          <Search size={20} />
          <input dir="auto" value={search} placeholder="ابحث عن دواء أو باركود أو تشغيلة أو سبب الحركة"
            onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label>
          نوع الحركة
          <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
            <option value="all">كل الحركات</option>
            <option value="in">وارد</option>
            <option value="out">صادر</option>
          </select>
        </label>
        <button type="button" className="ui-button secondary" onClick={() => void a.reload()}>
          <RefreshCcw size={18} /> تحديث السجل
        </button>
      </section>

      <div className="pharmacy-movement-layout">
        <section className="ui-card pharmacy-movement-table-card">
          {filtered.length ? (
            <div className="special-table-wrap">
              <table className="ui-table pharmacy-movement-table">
                <thead><tr><th>الوقت والتاريخ</th><th>الصنف</th><th>نوع الحركة</th><th>الكمية</th><th>الرصيد بعدها</th><th>السبب</th></tr></thead>
                <tbody>
                  {filtered.map((movement) => {
                    const batch = batches.find((entry) => entry.id === movement.batchId);
                    return (
                      <tr key={movement.id} className={selected?.id === movement.id ? 'selected' : ''}
                        tabIndex={0} onClick={() => setSelectedId(movement.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') setSelectedId(movement.id);
                        }}>
                        <td>{movementDateTime(movement.createdAt)}</td>
                        <td><b>{batch?.product.name || 'صنف محفوظ'}</b><small dir="ltr">{batch?.batch || movement.batchId}</small></td>
                        <td><span className={'special-badge ' + (movement.quantity >= 0 ? 'success' : 'warn')}>
                          {movement.quantity >= 0 ? <ArrowDownToLine size={14} /> : <ArrowUpFromLine size={14} />}
                          {movement.quantity >= 0 ? 'وارد' : 'صادر'}
                        </span></td>
                        <td><b className={movement.quantity >= 0 ? 'movement-positive' : 'movement-negative'}>
                          {movement.quantity > 0 ? '+' : ''}{number(movement.quantity)}
                        </b></td>
                        <td>{number(movement.balanceAfter)}</td>
                        <td>{movement.reason}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <Empty>لا توجد حركات تطابق البحث أو التصفية.</Empty>}
        </section>

        <aside className="ui-card pharmacy-movement-detail">
          <div className="pharmacy-inventory-panel-heading"><div><span>تفاصيل الحركة</span><h3>{selected ? 'حركة موثقة' : 'اختر حركة'}</h3></div></div>
          {selected ? (
            <div className="pharmacy-detail-meta">
              <span>الصنف <b>{selectedBatch?.product.name || 'صنف محفوظ'}</b></span>
              <span>التشغيلة <b dir="ltr">{selectedBatch?.batch || selected.batchId}</b></span>
              <span>الكمية <b className={selected.quantity >= 0 ? 'movement-positive' : 'movement-negative'}>{selected.quantity > 0 ? '+' : ''}{number(selected.quantity)}</b></span>
              <span>الرصيد بعد الحركة <b>{number(selected.balanceAfter)}</b></span>
              <span>التاريخ والوقت <b>{movementDateTime(selected.createdAt)}</b></span>
              <span className="full">سبب الحركة <b>{selected.reason}</b></span>
            </div>
          ) : <Empty>اختر حركة من الجدول لعرض تفاصيلها.</Empty>}
          <p className="special-help">يعرض السجل البيانات الموثقة فعلياً فقط، ولا ينشئ مراجع أو مستخدمين غير محفوظين في قاعدة البيانات.</p>
        </aside>
      </div>
    </div>
  );
}
