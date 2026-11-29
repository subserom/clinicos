'use client';
import { useState } from 'react';
import { type Visit, type Draft, type Stock, Field, num } from './shared';
export default function VisitMaterials({
  visit,
  materials,
  stock,
  onChange,
}: {
  visit: Visit;
  materials: Draft['materials'];
  stock?: Stock[];
  onChange: (v: Draft['materials']) => void;
}) {
  const [item, setItem] = useState(''),
    [quantity, setQuantity] = useState(1);
  return (
    <>
      <h3>المواد المستهلكة داخل العيادة</h3>
      <p>يُخصم المخزون عند إكمال الزيارة فقط. أدوية الوصفة الخارجية لا تدخل ضمن الاستهلاك.</p>
      <div className="clinic-filters">
        <label className="field">
          <span>المادة</span>
          <select value={item} onChange={(e) => setItem(e.target.value)}>
            <option value="">اختر مادة من المخزون</option>
            {stock?.map((s) => (
              <option value={s.id} key={s.id}>
                {s.name} · متوفر {num(s.quantity)}
              </option>
            ))}
          </select>
        </label>
        <Field
          label="الكمية المستهلكة"
          type="number"
          value={quantity}
          min={1}
          max={1000000}
          onChange={(e) => setQuantity(Number(e.target.value))}
        />
        <button
          type="button"
          className="button secondary"
          disabled={!item || quantity < 1 || !Number.isInteger(quantity)}
          onClick={() => {
            onChange([...materials.filter((m) => m.itemId !== item), { itemId: item, quantity }]);
            setItem('');
          }}
        >
          إضافة المادة
        </button>
      </div>
      {materials.map((m) => (
        <div key={m.itemId} className="clinic-list-row">
          <span>
            {stock?.find((s) => s.id === m.itemId)?.name ||
              visit.materials.find((v) => v.itemId === m.itemId)?.item?.name}{' '}
            · {num(m.quantity)}
          </span>
          {!visit.completedAt && (
            <button
              type="button"
              className="text-button"
              onClick={() => onChange(materials.filter((v) => v.itemId !== m.itemId))}
            >
              إزالة
            </button>
          )}
        </div>
      ))}
    </>
  );
}
