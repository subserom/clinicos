import { useState } from 'react';
import { Droplets, Milk, Pill, PillBottle, Plus, Syringe } from 'lucide-react';
import type { SpecialistProduct } from '../../../../../../packages/contracts/src/specialist';
import { money, number } from '../shared';

export function ProductIcon({ form = '' }: { form?: string }) {
  const Icon = /حقن|إبر|امبول|أمبول|inject/i.test(form)
    ? Syringe
    : /قطرة|قطرات|drop/i.test(form)
      ? Droplets
      : /شراب|syrup/i.test(form)
        ? Milk
        : /عبوة|مسحوق|bottle/i.test(form)
          ? PillBottle
          : Pill;
  return (
    <span className="pharmacy-product-icon">
      <Icon size={21} aria-hidden />
    </span>
  );
}

export function SaleProduct({
  product: p,
  available,
  onAdd,
}: {
  product: SpecialistProduct;
  available: number;
  onAdd: () => void;
}) {
  const [failed, setFailed] = useState<string>();
  const generic = [p.scientificName, p.strength].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      className="pharmacy-product"
      aria-label={'إضافة ' + p.name}
      disabled={available <= 0}
      onClick={onAdd}
    >
      {p.imageUrl && p.imageUrl !== failed ? (
        <span className="pharmacy-product-icon">
          <img src={p.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer"
            style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: 'inherit' }}
            onError={() => setFailed(p.imageUrl || '')} />
        </span>
      ) : <ProductIcon form={p.form} />}
      <span className="pharmacy-product-name">
        <b dir="auto">{p.name}</b>
        {generic && <small dir="auto">{generic}</small>}
      </span>
      <span className="pharmacy-stock" data-low={available <= p.lowThreshold}>
        {number(available)} {p.unit}
      </span>
      <span className="pharmacy-product-meta">
        <strong>{money(p.price)}</strong>
      </span>
      <span className="pharmacy-product-add">
        <Plus size={19} aria-hidden />
      </span>
    </button>
  );
}
