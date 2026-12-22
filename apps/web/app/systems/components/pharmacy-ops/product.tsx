'use client';
import { useState } from 'react';
import type { SpecialistProduct } from '../../../../../../packages/contracts/src/specialist';
import type { OpsProps } from './context';
export default function ProductEditor({
  a,
  selectedId,
  onSelect,
}: {
  a: OpsProps;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
}) {
  const [localId, setLocalId] = useState(''),
    id = selectedId === undefined ? localId : selectedId || '',
    select = (next: string) => {
      if (onSelect) onSelect(next || null);
      else setLocalId(next);
    },
    p = a.data.products.find((v) => v.id === id);
  return (
    <section className="ui-card pharmacy-product-editor">
      <header className="pharmacy-inventory-panel-heading">
        <div>
          <span>تفاصيل الصنف</span>
          <h3>{p?.name || 'اختر صنفاً من الجدول'}</h3>
        </div>
        {p && <span className={'special-badge ' + (p.active === false ? 'warn' : 'success')}>
          {p.active === false ? 'مؤرشف' : 'صنف فعّال'}
        </span>}
      </header>
      <label className="pharmacy-product-selector">
        الانتقال إلى صنف
        <select aria-label="الصنف المراد تعديله" value={id} onChange={(e) => select(e.target.value)}>
          <option value="">اختر صنفاً</option>
          {a.data.products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} — {p.barcode}
              {p.active === false ? ' — مؤرشف' : ''}
            </option>
          ))}
        </select>
      </label>
      {p && <ProductForm key={p.id + ':' + p.version} p={p} a={a} />}
      {!p && <p className="special-help">اضغط على أي صف من جدول الأدوية لعرض بياناته وتعديل وحدات البيع والأسعار.</p>}
    </section>
  );
}
function ProductForm({ p, a }: { p: SpecialistProduct; a: OpsProps }) {
  const [v, set] = useState({
    name: p.name,
    scientificName: p.scientificName,
    strength: p.strength,
    barcode: p.barcode,
    unit: p.unit,
    price: p.price,
    lowThreshold: p.lowThreshold,
    units: p.units || [],
    active: p.active !== false,
    version: p.version || 0,
  });
  const labels = ['علبة', 'شريط', 'حبة', 'عبوة'];
  return (
    <form
      className="ui-form pharmacy-product-form"
      onSubmit={(e) => {
        e.preventDefault();
        void a.run('products/' + p.id, v, 'PATCH', false);
      }}
    >
      <label>
        تعديل الاسم التجاري
        <input
          dir="auto"
          aria-label="تعديل الاسم التجاري"
          value={v.name}
          minLength={2}
          maxLength={160}
          required
          onChange={(e) => set({ ...v, name: e.target.value })}
        />
      </label>
      <label>
        تعديل الاسم العلمي
        <input
          dir="auto"
          value={v.scientificName}
          maxLength={160}
          onChange={(e) => set({ ...v, scientificName: e.target.value })}
        />
      </label>
      <label>
        تعديل التركيز والشكل
        <input
          dir="auto"
          value={v.strength}
          maxLength={60}
          onChange={(e) => set({ ...v, strength: e.target.value })}
        />
      </label>
      <label>
        تعديل الباركود
        <input
          dir="auto"
          value={v.barcode}
          maxLength={80}
          required
          onChange={(e) => set({ ...v, barcode: e.target.value })}
        />
      </label>
      <label>
        تعديل سعر الوحدة الأساسية
        <input
          aria-label="تعديل سعر الوحدة الأساسية"
          type="number"
          min={0}
          max={1000000000}
          required
          value={v.price}
          onChange={(e) => set({ ...v, price: Number(e.target.value) })}
        />
      </label>
      <label>
        تعديل حد تنبيه المخزون
        <input
          type="number"
          min={0}
          max={1000000}
          required
          value={v.lowThreshold}
          onChange={(e) => set({ ...v, lowThreshold: Number(e.target.value) })}
        />
      </label>
      <p className="full">
        وحدة المخزون الأساسية ثابتة: {p.unit}. اختر أصغر وحدة عند إضافة صنف جديد؛ أضف الوحدات الأكبر
        ومعاملها وسعرها صراحة. الأرشفة توقف البيع والشراء وتحتفظ بالسجلات والرصيد.
      </p>
      <label>
        <input
          type="checkbox"
          checked={v.active}
          onChange={(e) => set({ ...v, active: e.target.checked })}
        />
        الصنف مفعّل للبيع والشراء
      </label>
      <div className="full">
        {v.units.map((u, i) => (
          <fieldset key={i}>
            <legend>وحدة إضافية {i + 1}</legend>
            <label>
              اسم وحدة إضافية {i + 1}
              <select
                aria-label={'اسم وحدة إضافية ' + (i + 1)}
                value={u.label}
                onChange={(e) =>
                  set({
                    ...v,
                    units: v.units.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                  })
                }
              >
                {labels
                  .filter((l) => l !== p.unit)
                  .map((l) => (
                    <option key={l}>{l}</option>
                  ))}
              </select>
            </label>
            <label>
              معامل تحويل الوحدة {i + 1}
              <input
                aria-label={'معامل تحويل الوحدة ' + (i + 1)}
                type="number"
                min={2}
                max={1000}
                required
                value={u.factor}
                onChange={(e) =>
                  set({
                    ...v,
                    units: v.units.map((x, j) =>
                      j === i ? { ...x, factor: Number(e.target.value) } : x,
                    ),
                  })
                }
              />
            </label>
            <label>
              سعر الوحدة الإضافية {i + 1}
              <input
                aria-label={'سعر الوحدة الإضافية ' + (i + 1)}
                type="number"
                min={0}
                max={1000000000}
                required
                value={u.price}
                onChange={(e) =>
                  set({
                    ...v,
                    units: v.units.map((x, j) =>
                      j === i ? { ...x, price: Number(e.target.value) } : x,
                    ),
                  })
                }
              />
            </label>
            <button
              type="button"
              className="ui-button secondary"
              onClick={() => set({ ...v, units: v.units.filter((_, j) => j !== i) })}
            >
              حذف وحدة إضافية {i + 1}
            </button>
          </fieldset>
        ))}
      </div>
      <button
        type="button"
        className="ui-button secondary"
        disabled={v.units.length >= 3}
        onClick={() => {
          const label = labels.find((l) => l !== p.unit && !v.units.some((u) => u.label === l));
          if (label)
            set({
              ...v,
              units: [...v.units, { label, factor: 2, price: Math.min(1000000000, v.price * 2) }],
            });
        }}
      >
        إضافة وحدة بيع
      </button>
      <button className="ui-button">حفظ تعديل الصنف</button>
    </form>
  );
}

