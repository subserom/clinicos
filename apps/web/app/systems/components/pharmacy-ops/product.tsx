'use client';
import { api } from '../shared';
import ProductImageEditor from './product-image';
import { useState } from 'react';
import type { SpecialistProduct } from '../../../../../../packages/contracts/src/specialist';
import type { OpsProps } from './context';
export default function ProductEditor({
  a,
  id = '',
  onSelect,
}: {
  a: OpsProps;
  id?: string;
  onSelect?: (id: string) => void;
}) {
  const p = a.data.products.find((v) => v.id === id);
  return (
    <section className="ui-card">
      <h3>تعديل الصنف والوحدات والأرشفة</h3>
      <label className="field">
        الصنف المراد تعديله
        <select
          aria-label="الصنف المراد تعديله"
          value={id}
          onChange={(e) => onSelect?.(e.target.value)}
        >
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
  const [looking, setLooking] = useState(false);
  const [showWebSearch, setShowWebSearch] = useState(false);
  const [lookupMessage, setLookupMessage] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const [image, setImage] = useState<string>();
  const labels = ['علبة', 'شريط', 'حبة', 'عبوة'];
  return (
    <form
      className="ui-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (imageBusy) return;
        void a.run('products/' + p.id, { ...v, imageUrl: image }, 'PATCH', false);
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
      <button type="button" className="ui-button secondary" disabled={looking || imageBusy || v.name !== p.name || v.scientificName !== p.scientificName || v.strength !== p.strength}
        onClick={async () => {
          setLooking(true);
          setShowWebSearch(false);
          setLookupMessage('');
          try {
            const result = await api('/api/specialist/PharmaOS/' + a.data.branch.id + '/products/' + p.id + '/find-image', {});
            if (result.url) setImage(result.url);
            setShowWebSearch(!result.url);
            setLookupMessage(result.url ? 'لقينا صورة مطابقة. احفظ تعديل الصنف لاعتمادها.' :
              result.status === 'unmatched' ? 'ما لقينا صورة عبوة مطابقة بالمصادر المتاحة. تگدر ترفع صورة أو تضيف رابطها.' :
              'تعذّر إكمال البحث ببعض المصادر. جرّب مرة ثانية أو ارفع صورة العبوة.');
          } catch (error) { setLookupMessage((error as Error).message); }
          finally { setLooking(false); }
        }}>{looking ? 'جارٍ البحث…' : 'بحث عن صورة بالاسم التجاري والعلمي'}</button>
      {lookupMessage && <p role="status">{lookupMessage}</p>}
      {showWebSearch && <a href={'https://www.google.com/search?' + new URLSearchParams({
        tbm: 'isch', q: [p.name, p.scientificName, p.strength, p.category === 'cosmetic' ? 'cosmetic packaging' : p.category === 'supplement' ? 'supplement packaging' : 'product packaging'].filter(Boolean).join(' '),
      })} target="_blank" rel="noopener noreferrer">بحث عن صورة العبوة على الويب</a>}
      <fieldset disabled={looking}>
      <ProductImageEditor busy={imageBusy} setBusy={setImageBusy} image={image ?? p.imageUrl ?? ''} change={setImage} />
      </fieldset>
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
      <button className="ui-button" disabled={imageBusy || looking}>حفظ تعديل الصنف</button>
    </form>
  );
}
